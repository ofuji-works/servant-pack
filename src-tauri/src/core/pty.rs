use std::path::{Path, PathBuf};

use tauri::Emitter;

use crate::core::{app_dir, session_dir};

#[derive(derive_new::new)]
pub struct PtySession {
    master: Box<dyn portable_pty::MasterPty + Send>,
    writer: Box<dyn std::io::Write + Send>,
    child: Box<dyn portable_pty::Child + Send + Sync>,
    dir: PathBuf,
    // Where Claude Code works, if the user chose a directory.
    work_dir: Option<PathBuf>,
}

/// Terminal output together with the session it belongs to.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PtyData<'a> {
    session_id: &'a str,
    data: String,
}

impl PtySession {
    pub fn work_dir(&self) -> Option<&Path> {
        self.work_dir.as_deref()
    }

    /// Ends the shell loop. The kernel then hangs up on the Claude Code running
    /// in the foreground, because the shell led the terminal session.
    pub fn close(mut self) {
        // Stopping can take a moment, and the child must be reaped.
        std::thread::spawn(move || {
            let _ = self.child.kill();
            let _ = self.child.wait();
            self.clean_up();
        });
    }

    /// Drops the directory of a session that made nothing.
    pub fn clean_up(&self) {
        if let Err(e) = session_dir::remove_if_empty(&self.dir) {
            eprintln!("failed to remove {}: {e}", self.dir.display());
        }
    }
}

#[derive(derive_new::new)]
pub struct Pty<'a> {
    session: &'a mut PtySession,
}

impl Pty<'_> {
    pub fn open(
        app: tauri::AppHandle,
        session_id: &str,
        work_dir: Option<PathBuf>,
        mcp_config: Option<PathBuf>,
        cols: u16,
        rows: u16,
    ) -> anyhow::Result<PtySession> {
        let pty_size = portable_pty::PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        };
        let pair = portable_pty::native_pty_system()
            .openpty(pty_size)
            .map_err(|e| anyhow::anyhow!("pty:open error: {}", e.to_string()))?;
        let app_dir = app_dir::path(&app)
            .map_err(|e| anyhow::anyhow!("pty:open error: failed to resolve home: {}", e))?;
        if let Some(work_dir) = work_dir.as_deref().filter(|dir| !dir.is_dir()) {
            anyhow::bail!("the work directory {} does not exist", work_dir.display());
        }
        let dir = session_dir::path(&app_dir, session_id)
            .and_then(|dir| std::fs::create_dir_all(&dir).map(|()| dir))
            .map_err(|e| anyhow::anyhow!("pty:open error: failed to create directory: {}", e))?;

        let mut cmd = portable_pty::CommandBuilder::new("bash");
        cmd.cwd(work_dir.as_ref().unwrap_or(&app_dir));
        cmd.arg("-c");
        cmd.arg(
            "while true; do printf '\\033c'; \
             claude --append-system-prompt \"$SERVANT_PACK_INSTRUCTIONS\" \
             ${SERVANT_PACK_ADD_DIR:+--add-dir \"$SERVANT_PACK_ADD_DIR\"} \
             ${SERVANT_PACK_MCP_CONFIG:+--mcp-config \"$SERVANT_PACK_MCP_CONFIG\"} \
             ${SERVANT_PACK_CLAUDE_SETTINGS:+--settings \"$SERVANT_PACK_CLAUDE_SETTINGS\"}; \
             sleep 1; done",
        );
        // The UI tells from the title whether Claude Code is ready and idle.
        cmd.env_remove("CLAUDE_CODE_DISABLE_TERMINAL_TITLE");
        let project_files = if work_dir.is_some() {
            // Gives access to the skills of the app from somewhere else.
            cmd.env("SERVANT_PACK_ADD_DIR", &app_dir);
            "Files that belong to the project in the working directory are the exception: create \
             and edit those in place. "
        } else {
            ""
        };
        cmd.env(
            "SERVANT_PACK_INSTRUCTIONS",
            format!(
                "This session has its own output directory: {}. Create every new file for the \
                 user in it, also when the user gives only a file name or a skill names another \
                 directory. {project_files}The app shows the user the HTML files from the output \
                 directory. Save elsewhere only if the user explicitly asks for another place. \
                 Tell subagents the same.",
                dir.display()
            ),
        );
        if let Some(mcp_config) = mcp_config {
            cmd.env("SERVANT_PACK_MCP_CONFIG", mcp_config);
        }
        // Without the events the terminal still works, so do not fail here.
        match crate::core::claude_events::settings_for(&app, session_id, &dir) {
            Ok(settings) => cmd.env("SERVANT_PACK_CLAUDE_SETTINGS", settings),
            Err(e) => eprintln!("claude events disabled: {e}"),
        }

        let child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| anyhow::anyhow!("pty:open error: {}", e.to_string()))?;

        drop(pair.slave);

        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| anyhow::anyhow!("pty:open error: {}", e.to_string()))?;
        let session_id = session_id.to_string();
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            let mut leftover: Vec<u8> = Vec::new();
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        leftover.extend_from_slice(&buf[..n]);
                        let (chunk, drain_to) = match std::str::from_utf8(&leftover) {
                            Ok(s) => (s.to_string(), leftover.len()),
                            Err(e) => {
                                // コードが完全なutf-8ではない
                                let valid = e.valid_up_to();
                                let s = unsafe {
                                    // already checked utf8 validation
                                    std::str::from_utf8_unchecked(&leftover[..valid]).to_string()
                                };
                                match e.error_len() {
                                    // utf8ではないコード
                                    Some(bad) => (s + "\u{FFFD}", valid + bad),
                                    // まだ判定が不能なコードを含む
                                    None => (s, valid),
                                }
                            }
                        };

                        let payload = PtyData {
                            session_id: &session_id,
                            data: chunk,
                        };
                        if !payload.data.is_empty() && app.emit("pty:data", payload).is_err() {
                            break;
                        }
                        leftover.drain(..drain_to);
                    }
                    Err(_) => break,
                }
            }
            let _ = app.emit("pty:exit", session_id);
        });

        let writer = pair
            .master
            .take_writer()
            .map_err(|e| anyhow::anyhow!("pty:open error: {}", e.to_string()))?;

        Ok(PtySession::new(pair.master, writer, child, dir, work_dir))
    }

    pub fn write(&mut self, data: &str) -> anyhow::Result<()> {
        self.session
            .writer
            .write_all(data.as_bytes())
            .map_err(|e| anyhow::anyhow!("pty:write error: {}", e.to_string()))
    }

    pub fn resize(&self, cols: u16, rows: u16) -> anyhow::Result<()> {
        self.session
            .master
            .resize(portable_pty::PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| anyhow::anyhow!("pty:resize error: {}", e.to_string()))
    }
}
