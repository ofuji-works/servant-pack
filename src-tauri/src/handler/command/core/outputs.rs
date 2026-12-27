use tauri::Manager;

use crate::core::outputs::HtmlOutput;

// Async so that reading files does not block the UI thread.
#[tauri::command]
pub async fn read_html_outputs(
    app: tauri::AppHandle,
    since_ms: u64,
) -> Result<Vec<HtmlOutput>, String> {
    let home = app.path().home_dir().map_err(|err| err.to_string())?;
    Ok(crate::core::outputs::read_html_outputs(
        &home.join(".servantpack"),
        since_ms,
    ))
}
