//! What the app does once a day by itself.

use std::time::Duration;

use chrono::{Local, NaiveDate};
use tauri::AppHandle;

use crate::core::{app_dir, session_dir};

// Sleeping until midnight would be late by the time that the computer slept.
const CHECK_INTERVAL: Duration = Duration::from_secs(10 * 60);

/// Runs the daily work now, and again whenever a new day has begun.
/// `open_sessions` returns the IDs of the sessions that are in use.
pub fn start<F>(app: AppHandle, open_sessions: F)
where
    F: Fn(&AppHandle) -> anyhow::Result<Vec<String>> + Send + 'static,
{
    std::thread::spawn(move || {
        let mut done = None;
        loop {
            let today = Local::now().date_naive();
            if done != Some(today) {
                let result =
                    open_sessions(&app).and_then(|open| remove_empty_sessions(&app, today, &open));
                if let Err(e) = result {
                    eprintln!("failed to remove empty session directories: {e}");
                }
                done = Some(today);
            }
            std::thread::sleep(CHECK_INTERVAL);
        }
    });
}

fn remove_empty_sessions(app: &AppHandle, today: NaiveDate, open: &[String]) -> anyhow::Result<()> {
    let removed = session_dir::remove_empty_before(&app_dir::path(app)?, today, open)?;
    if removed > 0 {
        eprintln!("removed {removed} empty session directories");
    }
    Ok(())
}
