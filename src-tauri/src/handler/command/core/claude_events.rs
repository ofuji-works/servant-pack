use serde_json::Value;

use crate::core::claude_events;

/// Answers what Claude Code asked the user. Without a decision the terminal
/// keeps asking. Returns false if the question is not open any more.
#[tauri::command]
pub fn claude_answer(request_id: u64, decision: Option<Value>) -> bool {
    claude_events::answer(request_id, decision)
}
