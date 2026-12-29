use tauri::Manager;

use crate::core::daily;
use crate::core::hook::CoreHook;
use crate::handler::command::core::pty::PtyState;
use crate::handler::hook::notification;

pub fn setup_handler(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let core_hook = CoreHook::new(app);
    core_hook.setup()?;
    daily::start(app.handle().clone(), |app| app.state::<PtyState>().ids());
    notification::start(app.handle().clone());

    Ok(())
}
