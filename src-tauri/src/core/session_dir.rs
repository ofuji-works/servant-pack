//! The directory that keeps what a Claude Code session makes.
//!
//! Claude Code itself runs in the work directory, because it would ask for trust
//! in every new one.

use std::io;
use std::path::{Path, PathBuf};

const SESSIONS: &str = "sessions";

/// Returns the directory that has those of all sessions.
pub fn all(app_dir: &Path) -> PathBuf {
    app_dir.join(SESSIONS)
}

/// Returns the directory of a session, which may not exist yet.
pub fn path(app_dir: &Path, session_id: &str) -> io::Result<PathBuf> {
    // The ID comes from the UI and becomes part of the path.
    if session_id.is_empty() || !session_id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "invalid session id",
        ));
    }
    Ok(all(app_dir).join(session_id))
}

/// Removes the directory of a session that left nothing behind.
pub fn remove_if_empty(dir: &Path) -> io::Result<()> {
    match std::fs::remove_dir(dir) {
        Err(e)
            if !matches!(
                e.kind(),
                io::ErrorKind::DirectoryNotEmpty | io::ErrorKind::NotFound
            ) =>
        {
            Err(e)
        }
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_only_empty_directories() {
        let app =
            std::env::temp_dir().join(format!("servant-pack-session-dir-{}", std::process::id()));
        let empty = path(&app, "1").unwrap();
        let used = path(&app, "2").unwrap();
        std::fs::create_dir_all(&empty).unwrap();
        std::fs::create_dir_all(&used).unwrap();
        std::fs::write(used.join("page.html"), "").unwrap();

        remove_if_empty(&empty).unwrap();
        remove_if_empty(&empty).unwrap();
        remove_if_empty(&used).unwrap();

        assert!(!empty.exists());
        assert!(used.join("page.html").exists());
        std::fs::remove_dir_all(&app).unwrap();
    }

    #[test]
    fn rejects_ids_that_leave_the_sessions_directory() {
        for id in ["", "..", "a/b", "."] {
            assert!(path(Path::new("/app"), id).is_err());
        }
    }
}
