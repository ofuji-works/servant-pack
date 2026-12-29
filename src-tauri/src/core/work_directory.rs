//! The directory that the user wants Claude Code to work in.
//!
//! Without a choice it is the app's own directory.

use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension};

const KEY: &str = "work_directory";

/// Returns the chosen directory, which may have been removed since.
pub fn chosen(connection: &Connection) -> anyhow::Result<Option<PathBuf>> {
    let path: Option<String> = connection
        .query_row("SELECT value FROM settings WHERE key = ?1", [KEY], |row| {
            row.get(0)
        })
        .optional()?;
    Ok(path.map(PathBuf::from))
}

/// Remembers the directory, or goes back to the app's own one with `None`.
pub fn choose(connection: &Connection, app_dir: &Path, path: Option<&str>) -> anyhow::Result<()> {
    match path {
        Some(path) if Path::new(path) != app_dir => {
            anyhow::ensure!(
                Path::new(path).is_absolute() && Path::new(path).is_dir(),
                "{path} is not a directory"
            );
            connection.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                [KEY, path],
            )?;
        }
        _ => {
            connection.execute("DELETE FROM settings WHERE key = ?1", [KEY])?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::database::open_in_memory;

    #[test]
    fn remembers_the_last_choice() {
        let connection = open_in_memory();
        let app_dir = Path::new("/app");
        let first = std::env::temp_dir();
        let second = std::env::current_dir().unwrap();
        assert_eq!(chosen(&connection).unwrap(), None);

        for dir in [&first, &second] {
            choose(&connection, app_dir, dir.to_str()).unwrap();
            assert_eq!(chosen(&connection).unwrap().as_ref(), Some(dir));
        }

        choose(&connection, app_dir, None).unwrap();
        assert_eq!(chosen(&connection).unwrap(), None);
    }

    #[test]
    fn the_directory_of_the_app_is_no_choice() {
        let connection = open_in_memory();
        choose(&connection, Path::new("/app"), Some("/app")).unwrap();
        assert_eq!(chosen(&connection).unwrap(), None);
    }

    #[test]
    fn rejects_what_is_not_a_directory() {
        let connection = open_in_memory();
        for path in ["/does/not/exist", "src", ""] {
            assert!(choose(&connection, Path::new("/app"), Some(path)).is_err());
        }
        assert_eq!(chosen(&connection).unwrap(), None);
    }
}
