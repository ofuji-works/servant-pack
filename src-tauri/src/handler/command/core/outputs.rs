use crate::core::app_dir;
use crate::core::outputs::HtmlOutput;
use crate::core::session_dir;

// Async so that reading files does not block the UI thread.
#[tauri::command]
pub async fn read_html_outputs(
    app: tauri::AppHandle,
    session_id: String,
) -> Result<Vec<HtmlOutput>, String> {
    let app_dir = app_dir::path(&app).map_err(|err| err.to_string())?;
    let dir = session_dir::path(&app_dir, &session_id).map_err(|err| err.to_string())?;
    Ok(crate::core::outputs::read_html_outputs(&dir))
}
