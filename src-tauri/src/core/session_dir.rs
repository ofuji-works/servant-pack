//! The directory that keeps what a Claude Code session makes.
//!
//! Claude Code itself runs in the work directory, because it would ask for trust
//! in every new one.

use std::io;
use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate, TimeZone};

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

/// Removes the directories of sessions that began before `today` and have no
/// file in them, unless they are `open`. Returns how many there were.
///
/// A session with files stays as it is, because an empty directory in it may
/// be there for a reason.
pub fn remove_empty_before(app_dir: &Path, today: NaiveDate, open: &[String]) -> io::Result<usize> {
    let entries = match std::fs::read_dir(all(app_dir)) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(0),
        entries => entries?,
    };
    let mut removed = 0;
    for entry in entries {
        let entry = entry?;
        let Ok(id) = entry.file_name().into_string() else {
            continue;
        };
        let is_old = started_on(&id).is_some_and(|date| date < today);
        if !is_old || open.contains(&id) || !entry.file_type()?.is_dir() {
            continue;
        }
        // One that cannot be removed must not keep the others.
        match remove_without_files(&entry.path()) {
            Ok(true) => removed += 1,
            Ok(false) => {}
            Err(e) => eprintln!("failed to remove {}: {e}", entry.path().display()),
        }
    }
    Ok(removed)
}

/// The local date on which a session began, which its ID tells in milliseconds.
/// `None` for a directory that somebody else made.
fn started_on(id: &str) -> Option<NaiveDate> {
    if id.len() != 13 || !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let time = Local.timestamp_millis_opt(id.parse().ok()?).single()?;
    Some(time.date_naive())
}

/// Removes a directory if there are only directories in it.
fn remove_without_files(dir: &Path) -> io::Result<bool> {
    let mut directories = vec![dir.to_path_buf()];
    let mut next = 0;
    while next < directories.len() {
        for entry in std::fs::read_dir(&directories[next])? {
            let entry = entry?;
            // A link counts as a file.
            if !entry.file_type()?.is_dir() {
                return Ok(false);
            }
            directories.push(entry.path());
        }
        next += 1;
    }
    // The inner ones come later. This fails if a file has just been added.
    for directory in directories.iter().rev() {
        std::fs::remove_dir(directory)?;
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use chrono::{Days, NaiveTime};

    use super::*;

    /// The ID of a session that began on that day.
    fn id_on(date: NaiveDate, time: NaiveTime) -> String {
        Local
            .from_local_datetime(&date.and_time(time))
            .earliest()
            .unwrap()
            .timestamp_millis()
            .to_string()
    }

    #[test]
    fn removes_old_sessions_without_files() {
        let app =
            std::env::temp_dir().join(format!("servant-pack-session-old-{}", std::process::id()));
        let today = NaiveDate::from_ymd_opt(2026, 12, 30).unwrap();
        let yesterday = today - Days::new(1);
        let noon = NaiveTime::from_hms_opt(12, 0, 0).unwrap();
        let last_second = NaiveTime::from_hms_opt(23, 59, 59).unwrap();

        let empty = id_on(yesterday, last_second);
        let nested = id_on(today - Days::new(30), noon);
        let used = id_on(yesterday, noon);
        let open = id_on(today - Days::new(2), noon);
        let current = id_on(today, NaiveTime::MIN);
        for dir in [
            empty.clone(),
            format!("{nested}/a/b"),
            format!("{used}/empty"),
            open.clone(),
            current.clone(),
            "notes".to_string(),
        ] {
            std::fs::create_dir_all(all(&app).join(dir)).unwrap();
        }
        std::fs::write(all(&app).join(&used).join("page.html"), "").unwrap();

        let removed = remove_empty_before(&app, today, std::slice::from_ref(&open)).unwrap();
        let exists = |name: &str| all(&app).join(name).exists();
        let left = [&used, &open, &current].map(|id| exists(id));
        let (kept_empty, kept_notes) = (exists(&format!("{used}/empty")), exists("notes"));
        let gone = [&empty, &nested].map(|id| !exists(id));
        std::fs::remove_dir_all(&app).unwrap();

        assert_eq!(removed, 2);
        assert_eq!(gone, [true; 2]);
        assert_eq!(left, [true; 3]);
        assert!(kept_empty && kept_notes);
    }

    #[test]
    fn has_nothing_to_remove_without_sessions() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 30).unwrap();
        assert_eq!(
            remove_empty_before(Path::new("/does/not/exist"), today, &[]).unwrap(),
            0
        );
    }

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
