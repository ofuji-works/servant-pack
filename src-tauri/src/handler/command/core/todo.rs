use rusqlite::Connection;

use crate::core::database::DatabaseState;
use crate::core::notification::{Listener, ListenerState};
use crate::core::todo::{self, Rule, Todo};

type Database<'a> = tauri::State<'a, DatabaseState>;

fn with<T>(
    database: &DatabaseState,
    run: impl FnOnce(&Connection) -> anyhow::Result<T>,
) -> Result<T, String> {
    let connection = database.0.lock().map_err(|e| e.to_string())?;
    run(&connection).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn notification_listener(state: tauri::State<'_, ListenerState>) -> Result<Listener, String> {
    Ok(state.0.lock().map_err(|e| e.to_string())?.clone())
}

#[tauri::command]
pub fn notification_rule_list(database: Database<'_>) -> Result<Vec<Rule>, String> {
    with(&database, todo::rules)
}

#[tauri::command]
pub fn notification_rule_create(
    database: Database<'_>,
    app: String,
    words: Vec<String>,
) -> Result<(), String> {
    with(&database, |c| todo::create_rule(c, &app, &words))
}

#[tauri::command]
pub fn notification_rule_update(database: Database<'_>, rule: Rule) -> Result<(), String> {
    with(&database, |c| todo::update_rule(c, &rule))
}

#[tauri::command]
pub fn notification_rule_delete(database: Database<'_>, id: String) -> Result<(), String> {
    with(&database, |c| todo::delete_rule(c, &id))
}

#[tauri::command]
pub fn todo_list(database: Database<'_>) -> Result<Vec<Todo>, String> {
    with(&database, todo::list)
}

#[tauri::command]
pub fn todo_set_done(database: Database<'_>, id: String, done: bool) -> Result<(), String> {
    let done_at = done.then(|| chrono::Utc::now().timestamp_millis());
    with(&database, |c| todo::set_done(c, &id, done_at))
}

#[tauri::command]
pub fn todo_delete(database: Database<'_>, id: String) -> Result<(), String> {
    with(&database, |c| todo::delete(c, &id))
}
