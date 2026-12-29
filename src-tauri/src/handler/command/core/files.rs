use std::io::{Error, ErrorKind};

use tauri::ipc::Response;
use tauri_plugin_opener::OpenerExt;

use crate::core::app_dir;
use crate::core::database::DatabaseState;
use crate::core::files::{Entry, Root};
use crate::core::session_dir;
use crate::core::work_directory;

/// What the user browses.
#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RootName {
    /// Where new sessions work.
    Work,
    /// What the sessions have made, which is always in the app's directory.
    Sessions,
}

// Passed to another app, so nothing that could be run.
const OPENABLE: [&str; 11] = [
    "html", "htm", "pdf", "png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg",
];

fn root(
    app: &tauri::AppHandle,
    state: &tauri::State<'_, DatabaseState>,
    name: RootName,
) -> Result<Root, String> {
    let app_dir = app_dir::path(app).map_err(|e| e.to_string())?;
    let dir = match name {
        RootName::Work => {
            let connection = state.0.lock().map_err(|e| e.to_string())?;
            work_directory::chosen(&connection)
                .map_err(|e| e.to_string())?
                .unwrap_or_else(|| app_dir.clone())
        }
        RootName::Sessions => session_dir::all(&app_dir),
    };
    Ok(Root::new(dir, &app_dir))
}

/// The UI tells these cases apart.
fn describe(error: Error) -> String {
    match error.kind() {
        ErrorKind::AlreadyExists => "exists".to_string(),
        ErrorKind::FileTooLarge => "too_large".to_string(),
        _ => error.to_string(),
    }
}

// Async so that large files and directories do not block the UI thread.
#[tauri::command]
pub async fn file_list(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    directory: String,
) -> Result<Vec<Entry>, String> {
    root(&app, &state, root_name)?
        .list(&directory)
        .map_err(describe)
}

#[tauri::command]
pub async fn file_read(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    path: String,
) -> Result<Response, String> {
    root(&app, &state, root_name)?
        .read(&path)
        .map(Response::new)
        .map_err(describe)
}

#[tauri::command]
pub async fn file_write(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    path: String,
    content: String,
) -> Result<(), String> {
    root(&app, &state, root_name)?
        .write(&path, &content)
        .map_err(describe)
}

#[tauri::command]
pub async fn file_create(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    path: String,
    is_directory: bool,
) -> Result<(), String> {
    root(&app, &state, root_name)?
        .create(&path, is_directory)
        .map_err(describe)
}

#[tauri::command]
pub async fn file_rename(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    from: String,
    to: String,
) -> Result<(), String> {
    root(&app, &state, root_name)?
        .rename(&from, &to)
        .map_err(describe)
}

#[tauri::command]
pub async fn file_remove(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    path: String,
) -> Result<(), String> {
    root(&app, &state, root_name)?
        .remove(&path)
        .map_err(describe)
}

/// Opens a page, a picture or a PDF in the app that the system has for it.
#[tauri::command]
pub async fn file_open(
    app: tauri::AppHandle,
    state: tauri::State<'_, DatabaseState>,
    root_name: RootName,
    path: String,
) -> Result<(), String> {
    let path = root(&app, &state, root_name)?
        .existing(&path)
        .map_err(describe)?;
    let extension = path.extension().map(|e| e.to_ascii_lowercase());
    if !extension.is_some_and(|e| OPENABLE.iter().any(|o| e == *o)) {
        return Err("this kind of file is not opened".to_string());
    }
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}
