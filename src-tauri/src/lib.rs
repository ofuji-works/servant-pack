pub mod core;
pub mod handler;

use tauri::Manager;

use crate::core::notification::ListenerState;
use crate::handler::command::core::claude_events::claude_answer;
use crate::handler::command::core::files::{
    file_create, file_list, file_open, file_read, file_remove, file_rename, file_write,
};
use crate::handler::command::core::mcp::{mcp_create, mcp_delete, mcp_list, mcp_update};
use crate::handler::command::core::outputs::read_html_outputs;
use crate::handler::command::core::pty::{pty_close, pty_open, pty_resize, pty_write, PtyState};
use crate::handler::command::core::todo::{
    notification_listener, notification_rule_create, notification_rule_delete,
    notification_rule_list, notification_rule_update, todo_delete, todo_list, todo_set_done,
};
use crate::handler::command::core::work_directory::{
    app_directory_get, work_directory_get, work_directory_set,
};
use crate::handler::command::core::workflow::{
    workflow_create, workflow_delete, workflow_list, workflow_update,
};
use crate::handler::command::core::zip::extract_zip;
use crate::handler::hook::core::setup_handler;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .setup(setup_handler)
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyState::default())
        .manage(ListenerState::default())
        .invoke_handler(tauri::generate_handler![
            pty_open,
            pty_write,
            pty_resize,
            pty_close,
            claude_answer,
            extract_zip,
            read_html_outputs,
            file_list,
            file_read,
            file_write,
            file_create,
            file_rename,
            file_remove,
            file_open,
            workflow_list,
            workflow_create,
            workflow_update,
            workflow_delete,
            notification_listener,
            notification_rule_list,
            notification_rule_create,
            notification_rule_update,
            notification_rule_delete,
            todo_list,
            todo_set_done,
            todo_delete,
            mcp_list,
            mcp_create,
            mcp_update,
            mcp_delete,
            app_directory_get,
            work_directory_get,
            work_directory_set
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<PtyState>().clean_up();
            }
        });
}
