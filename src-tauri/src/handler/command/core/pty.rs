use std::collections::HashMap;
use std::sync::Mutex;

use crate::core::pty::{Pty, PtySession};

// Each session runs its own Claude Code. The UI has the same limit.
const MAX_SESSIONS: usize = 5;

/// The open sessions by the ID that the UI gave them.
#[derive(Default)]
pub struct PtyState(Mutex<HashMap<String, PtySession>>);

impl PtyState {
    /// Called when the app quits, which ends the sessions by itself.
    pub fn clean_up(&self) {
        if let Ok(sessions) = self.0.lock() {
            sessions.values().for_each(PtySession::clean_up);
        }
    }
}

#[tauri::command]
pub fn pty_open(
    app: tauri::AppHandle,
    state: tauri::State<'_, PtyState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    // The ID becomes part of a URL.
    if session_id.is_empty() || !session_id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("invalid session id".to_string());
    }
    let mut sessions = state.0.lock().map_err(|e| e.to_string())?;
    if sessions.contains_key(&session_id) {
        return Ok(());
    }
    if sessions.len() >= MAX_SESSIONS {
        return Err(format!("cannot open more than {MAX_SESSIONS} sessions"));
    }

    let session = Pty::open(app, &session_id, cols, rows).map_err(|e| e.to_string())?;
    sessions.insert(session_id, session);

    Ok(())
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
