use crate::core::notification::ListenerState;

/// Turns the notifications of the desktop into todos while the app runs.
#[cfg(target_os = "linux")]
pub fn start(app: tauri::AppHandle) {
    use tauri::{Emitter, Manager};

    use crate::core::database::DatabaseState;
    use crate::core::notification::{self, Listener, Status};
    use crate::core::todo;

    let update = |app: &tauri::AppHandle, change: &dyn Fn(&mut Listener)| {
        if let Ok(mut listener) = app.state::<ListenerState>().0.lock() {
            change(&mut listener);
        }
    };
    std::thread::spawn(move || {
        let result = notification::listen(
            || update(&app, &|listener| listener.status = Status::Listening),
            |notification| {
                update(&app, &|listener| listener.saw(&notification.app));
                let added = app
                    .state::<DatabaseState>()
                    .0
                    .lock()
                    .map_err(|e| anyhow::anyhow!("{e}"))
                    .and_then(|connection| {
                        let now = chrono::Utc::now().timestamp_millis();
                        todo::collect(&connection, &notification, now)
                    });
                match added {
                    Ok(true) => {
                        let _ = app.emit("todos:changed", ());
                    }
                    Ok(false) => {}
                    Err(e) => eprintln!("failed to keep a notification: {e}"),
                }
            },
        );
        eprintln!("stopped listening for notifications: {result:?}");
        update(&app, &|listener| listener.status = Status::Failed);
    });
}

#[cfg(not(target_os = "linux"))]
pub fn start(_app: tauri::AppHandle) {}
