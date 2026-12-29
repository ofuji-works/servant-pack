use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::core::app_dir;
use crate::core::database::DatabaseState;
use crate::core::mcp;
use crate::core::pty::{Pty, PtySession};
use crate::core::work_directory;

// Each session runs its own Claude Code. The UI has the same limit.
const MAX_SESSIONS: usize = 5;

/// The open sessions by the ID that the UI gave them.
#[derive(Default)]
pub struct PtyState(Mutex<HashMap<String, PtySession>>);

impl PtyState {
    /// The IDs of the open sessions.
    pub fn ids(&self) -> anyhow::Result<Vec<String>> {
        let sessions = self.0.lock().map_err(|e| anyhow::anyhow!("{e}"))?;
        Ok(sessions.keys().cloned().collect())
    }

    /// Called when the app quits, which ends the sessions by itself.
    pub fn clean_up(&self) {
        if let Ok(sessions) = self.0.lock() {
            sessions.values().for_each(PtySession::clean_up);
        }
    }
}

/// Returns the directory that the session works in, if the user chose one.
#[tauri::command]
pub fn pty_open(
    app: tauri::AppHandle,
    state: tauri::State<'_, PtyState>,
    database: tauri::State<'_, DatabaseState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<Option<PathBuf>, String> {
    // The ID becomes part of a URL.
    if session_id.is_empty() || !session_id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("invalid session id".to_string());
    }
    let mut sessions = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(session) = sessions.get(&session_id) {
        return Ok(session.work_dir().map(Path::to_path_buf));
    }
    if sessions.len() >= MAX_SESSIONS {
        return Err(format!("cannot open more than {MAX_SESSIONS} sessions"));
    }

    let app_dir = app_dir::path(&app).map_err(|e| e.to_string())?;
    let (work_dir, mcp_config) = {
        let connection = database.0.lock().map_err(|e| e.to_string())?;
        let work_dir = work_directory::chosen(&connection).map_err(|e| e.to_string())?;
        // Claude Code is useful without the servers, too.
        let mcp_config = mcp::write_file(&connection, &app_dir)
            .inspect_err(|e| eprintln!("MCP servers disabled: {e}"))
            .ok();
        (work_dir, mcp_config)
    };
    let session = Pty::open(app, &session_id, work_dir.clone(), mcp_config, cols, rows)
        .map_err(|e| e.to_string())?;
    sessions.insert(session_id, session);

    Ok(work_dir)
}

#[tauri::command]
pub fn pty_write(
    state: tauri::State<'_, PtyState>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(session) = sessions.get_mut(&session_id) {
        let mut pty = Pty::new(session);
        pty.write(&data).map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[tauri::command]
pub fn pty_resize(
    state: tauri::State<'_, PtyState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let mut sessions = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(session) = sessions.get_mut(&session_id) {
        let pty = Pty::new(session);
        pty.resize(cols, rows).map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[tauri::command]
pub fn pty_close(state: tauri::State<'_, PtyState>, session_id: String) -> Result<(), String> {
    let session = state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .remove(&session_id);
    if let Some(session) = session {
        session.close();
    }

    Ok(())
}
