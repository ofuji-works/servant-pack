use std::path::PathBuf;

use tauri::Manager;

use crate::core::database::DatabaseState;
use crate::core::work_directory;

#[derive(serde::Serialize)]
pub struct WorkDirectory {
    path: PathBuf,
    // False while it is the app's own directory.
    chosen: bool,
    // The user may have removed or renamed it.
    exists: bool,
}

#[tauri::command]
pub fn work_directory_get(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
) -> Result<WorkDirectory, String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    let chosen = work_directory::chosen(&connection).map_err(|e| e.to_string())?;
    let is_chosen = chosen.is_some();
    let path = match chosen {
        Some(path) => path,
        None => app_dir(&app)?,
    };
    Ok(WorkDirectory {
        exists: path.is_dir(),
        chosen: is_chosen,
        path,
    })
}

/// `None` goes back to the app's own directory.
#[tauri::command]
pub fn work_directory_set(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    path: Option<String>,
) -> Result<(), String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    work_directory::choose(&connection, &app_dir(&app)?, path.as_deref())
        .map_err(|e| e.to_string())
}

fn app_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    Ok(home.join(".servantpack"))
}
