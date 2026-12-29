use std::sync::Mutex;

use tauri::Manager;

use crate::core::app_dir;
use crate::core::database::{self, DatabaseState};

#[derive(derive_new::new)]
pub struct CoreHook<'a> {
    app: &'a mut tauri::App,
}

impl CoreHook<'_> {
    pub fn setup(&self) -> Result<(), String> {
        let app_path = app_dir::path(self.app).map_err(|e| e.to_string())?;
        app_dir::allow_access(self.app).map_err(|e| e.to_string())?;

        if app_path.exists() && !app_path.is_dir() {
            return Err(format!(
                "{} exists but is not a directory",
                app_path.display()
            ));
        }

        std::fs::create_dir_all(&app_path).map_err(|e| e.to_string())?;

        self.install_claude_template(&app_path)?;

        let connection = database::open(&app_path.join(database::FILE_NAME))
            .map_err(|e| format!("failed to open the database: {e}"))?;
        self.app.manage(DatabaseState(Mutex::new(connection)));

        #[cfg(target_os = "linux")]
        self.enable_ime_preedit()?;

        Ok(())
    }

    /// wry turns inline preedit off on Linux, which leaves text being composed
    /// invisible unless the input method draws it in a window of its own.
    #[cfg(target_os = "linux")]
    fn enable_ime_preedit(&self) -> Result<(), String> {
        use webkit2gtk::{InputMethodContextExt, WebViewExt};

        for window in self.app.webview_windows().values() {
            window
                .with_webview(|webview| {
                    if let Some(context) = webview.inner().input_method_context() {
                        context.set_enable_preedit(true);
                    }
                })
                .map_err(|e| e.to_string())?;
        }

        Ok(())
    }

    fn install_claude_template(&self, app_path: &std::path::Path) -> Result<(), String> {
        let mcp_path = app_path.join(".mcp.json");
        if !mcp_path.exists() {
            let mcp_src = self
                .app
                .path()
                .resolve("claude/.mcp.json", tauri::path::BaseDirectory::Resource)
                .map_err(|e| e.to_string())?;
            std::fs::copy(&mcp_src, &mcp_path).map_err(|e| e.to_string())?;
        }

        std::fs::create_dir_all(app_path.join(".claude").join("hooks"))
            .map_err(|e| e.to_string())?;

        let claude_path = app_path.join(".claude");
        let settings_path = claude_path.join("settings.json");
        if !settings_path.exists() {
            let settings_src = self
                .app
                .path()
                .resolve("claude/settings.json", tauri::path::BaseDirectory::Resource)
                .map_err(|e| e.to_string())?;
            copy_localized(&settings_src, &settings_path)?;
        }

        let hook_path = claude_path.join("hooks").join("scope-guard.sh");
        if !hook_path.exists() {
            let hook_src = self
                .app
                .path()
                .resolve(
                    "claude/hooks/scope-guard.sh",
                    tauri::path::BaseDirectory::Resource,
                )
                .map_err(|e| e.to_string())?;
            copy_localized(&hook_src, &hook_path)?;

            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let mut perm = std::fs::metadata(&hook_path)
                    .map_err(|e| e.to_string())?
                    .permissions();
                perm.set_mode(0o755);
                std::fs::set_permissions(&hook_path, perm).map_err(|e| e.to_string())?;
            }
        }

        Ok(())
    }
}

/// Copies a file that names the directory of the app.
fn copy_localized(from: &std::path::Path, to: &std::path::Path) -> Result<(), String> {
    let text = std::fs::read_to_string(from).map_err(|e| e.to_string())?;
    std::fs::write(to, app_dir::localize(&text)).map_err(|e| e.to_string())
}
