//! The directory that keeps everything the app stores, such as its database, its
//! skills and what the sessions make. Claude Code works there by default.

use std::path::PathBuf;

use tauri::Manager;

const RELEASE_NAME: &str = ".servantpack";

/// `tauri dev` has its own, so that trying things out leaves the data of the
/// installed app alone.
const NAME: &str = if tauri::is_dev() {
    ".servantpack-dev"
} else {
    RELEASE_NAME
};

const CAPABILITY: &str = include_str!("../../capabilities/default.json");

pub fn path<R: tauri::Runtime>(app: &impl Manager<R>) -> tauri::Result<PathBuf> {
    Ok(app.path().home_dir()?.join(NAME))
}

/// Makes a text written for the installed app name the directory in use.
pub fn localize(text: &str) -> String {
    text.replace(RELEASE_NAME, NAME)
}

/// Lets the UI reach the directory of `tauri dev`. The capability file covers
/// only the one of the installed app, which needs no access to the other.
pub fn allow_access<R: tauri::Runtime>(app: &impl Manager<R>) -> tauri::Result<()> {
    if NAME == RELEASE_NAME {
        return Ok(());
    }
    app.add_capability(localize(CAPABILITY).replace(
        "\"identifier\": \"default\"",
        "\"identifier\": \"development\"",
    ))
}
