use crate::core::database::DatabaseState;
use crate::core::workflow::{self, Workflow, WorkflowStep};

#[tauri::command]
pub fn workflow_list(state: tauri::State<'_, DatabaseState>) -> Result<Vec<Workflow>, String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    workflow::list(&connection).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn workflow_create(
    state: tauri::State<'_, DatabaseState>,
    name: String,
    description: String,
    steps: Vec<WorkflowStep>,
) -> Result<Workflow, String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    workflow::create(&connection, &name, &description, &steps).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn workflow_update(
    state: tauri::State<'_, DatabaseState>,
    workflow: Workflow,
) -> Result<(), String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    workflow::update(&connection, &workflow).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn workflow_delete(state: tauri::State<'_, DatabaseState>, id: String) -> Result<(), String> {
    let connection = state.0.lock().map_err(|e| e.to_string())?;
    workflow::delete(&connection, &id).map_err(|e| e.to_string())
}
