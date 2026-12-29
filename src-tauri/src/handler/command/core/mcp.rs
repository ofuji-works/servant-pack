use rusqlite::Connection;

use crate::core::app_dir;
use crate::core::database::DatabaseState;
use crate::core::mcp::{self, McpConfig, McpServer};

#[tauri::command]
pub fn mcp_list(state: tauri::State<'_, DatabaseState>) -> Result<Vec<McpServer>, String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    mcp::list(&connection).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn mcp_create(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    name: String,
    config: McpConfig,
) -> Result<(), String> {
    change(&app, &state, |connection| {
        mcp::create(connection, &name, &config)
    })
}

#[tauri::command]
pub fn mcp_update(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    server: McpServer,
) -> Result<(), String> {
    change(&app, &state, |connection| mcp::update(connection, &server))
}

#[tauri::command]
pub fn mcp_delete(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    id: String,
) -> Result<(), String> {
    change(&app, &state, |connection| mcp::delete(connection, &id))
}

/// Also updates the file, so that a deleted access token does not stay in it.
fn change(
    app: &tauri::AppHandle,
    state: &DatabaseState,
    apply: impl FnOnce(&Connection) -> anyhow::Result<()>,
) -> Result<(), String> {
    let app_dir = app_dir::path(app).map_err(|e| e.to_string())?;
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    apply(&connection).map_err(|e| e.to_string())?;
    mcp::write_file(&connection, &app_dir).map_err(|e| e.to_string())?;
    Ok(())
}
