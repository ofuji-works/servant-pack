//! Reads and changes the files that the user browses in the app.
//!
//! The work directory can be anywhere, so the UI has no direct access to it.
//! Paths are relative to a root and must stay inside of it.

use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};

use crate::core::database;

const MAX_FILE_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    name: String,
    is_directory: bool,
}

/// A directory with everything that may be browsed in it.
pub struct Root {
    dir: PathBuf,
    // The app must keep its database, which is in its own directory.
    has_database: bool,
}

impl Root {
    pub fn new(dir: PathBuf, app_dir: &Path) -> Self {
        let has_database = dir == app_dir;
        Self { dir, has_database }
    }

    /// Lists a directory, which is the root itself for "".
    pub fn list(&self, directory: &str) -> io::Result<Vec<Entry>> {
        let path = self.existing(directory)?;
        let is_root = directory.is_empty();
        let mut entries = Vec::new();
        for entry in std::fs::read_dir(path)? {
            let entry = entry?;
            // A name that is no text could not be passed back.
            let Ok(name) = entry.file_name().into_string() else {
                continue;
            };
            if self.is_hidden(&name, is_root) {
                continue;
            }
            entries.push(Entry {
                name,
                // Follows links.
                is_directory: entry.path().is_dir(),
            });
        }
        Ok(entries)
    }

    pub fn read(&self, path: &str) -> io::Result<Vec<u8>> {
        let path = self.existing(path)?;
        let metadata = std::fs::metadata(&path)?;
        if !metadata.is_file() {
            return Err(invalid("not a file"));
        }
        if metadata.len() > MAX_FILE_BYTES {
            return Err(io::Error::from(io::ErrorKind::FileTooLarge));
        }
        std::fs::read(path)
    }

    /// Replaces the text of a file that exists.
    pub fn write(&self, path: &str, content: &str) -> io::Result<()> {
        std::fs::File::options()
            .write(true)
            .truncate(true)
            .open(self.existing(path)?)?
            .write_all(content.as_bytes())
    }

    /// Creates an empty file or a directory.
    pub fn create(&self, path: &str, is_directory: bool) -> io::Result<()> {
        let path = self.entry(path)?;
        if is_directory {
            std::fs::create_dir(path)
        } else {
            std::fs::File::create_new(path).map(drop)
        }
    }

    pub fn rename(&self, from: &str, to: &str) -> io::Result<()> {
        let (from, to) = (self.entry(from)?, self.entry(to)?);
        // Renaming would replace it without asking.
        if to.symlink_metadata().is_ok() {
            return Err(io::Error::from(io::ErrorKind::AlreadyExists));
        }
        std::fs::rename(from, to)
    }

    /// Deletes a file, or a directory with everything in it. Of a link only the
    /// link itself goes.
    pub fn remove(&self, path: &str) -> io::Result<()> {
        let path = self.entry(path)?;
        if path.symlink_metadata()?.is_dir() {
            std::fs::remove_dir_all(path)
        } else {
            std::fs::remove_file(path)
        }
    }

    /// Where something that exists is, with all links followed.
    pub fn existing(&self, path: &str) -> io::Result<PathBuf> {
        let root = self.dir.canonicalize()?;
        let path = root.join(self.relative(path)?).canonicalize()?;
        // A link may lead out of the root.
        if path.starts_with(&root) {
            Ok(path)
        } else {
            Err(invalid("outside of the directory"))
        }
    }

    /// Where an entry is or will be, without following it if it is a link.
    fn entry(&self, path: &str) -> io::Result<PathBuf> {
        let name = Path::new(path)
            .file_name()
            .ok_or_else(|| invalid("not an entry"))?;
        self.relative(path)?;
        let parent = path.rsplit_once('/').map_or("", |(parent, _)| parent);
        Ok(self.existing(parent)?.join(name))
    }

    fn relative(&self, path: &str) -> io::Result<PathBuf> {
        let mut relative = PathBuf::new();
        for (index, component) in Path::new(path).components().enumerate() {
            match component {
                Component::Normal(name) if !self.is_hidden(&name.to_string_lossy(), index == 0) => {
                    relative.push(name);
                }
                _ => return Err(invalid("invalid path")),
            }
        }
        Ok(relative)
    }

    fn is_hidden(&self, name: &str, in_root: bool) -> bool {
        name.starts_with('.')
            // Also what SQLite puts next to it. Some systems ignore the case.
            || (in_root
                && self.has_database
                && name.to_lowercase().starts_with(database::FILE_NAME))
    }
}

fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A directory with a root and something next to it, removed at the end.
    struct Fixture(PathBuf);

    impl Fixture {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir()
                .join(format!("servant-pack-files-{name}-{}", std::process::id()));
            std::fs::create_dir_all(dir.join("root/sub")).unwrap();
            std::fs::create_dir_all(dir.join("outside")).unwrap();
            std::fs::write(dir.join("root/sub/page.html"), "page").unwrap();
            std::fs::write(dir.join("root/.env"), "secret").unwrap();
            std::fs::write(dir.join("root/servantpack.db"), "data").unwrap();
            std::fs::write(dir.join("outside/file.txt"), "outside").unwrap();
            Self(dir)
        }

        fn root(&self, is_app_dir: bool) -> Root {
            let dir = self.0.join("root");
            let app_dir = if is_app_dir {
                dir.clone()
            } else {
                self.0.clone()
            };
            Root::new(dir, &app_dir)
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn names(root: &Root, directory: &str) -> Vec<String> {
        let mut names: Vec<_> = root
            .list(directory)
            .unwrap()
            .into_iter()
            .map(|e| e.name)
            .collect();
        names.sort();
        names
    }

    #[test]
    fn keeps_hidden_files_and_the_database_out_of_reach() {
        let fixture = Fixture::new("hidden");
        let app = fixture.root(true);
        assert_eq!(names(&app, ""), ["sub"]);
        assert!(app.read("servantpack.db").is_err());
        assert!(app.remove("servantpack.db").is_err());
        assert!(app.rename("sub", "servantpack.db-wal").is_err());
        assert!(app.read(".env").is_err());

        // Elsewhere it is a file like any other.
        let other = fixture.root(false);
        assert_eq!(names(&other, ""), ["servantpack.db", "sub"]);
    }

    #[test]
    fn changes_files() {
        let fixture = Fixture::new("change");
        let root = fixture.root(false);

        root.create("sub/new", true).unwrap();
        root.create("sub/new/a.md", false).unwrap();
        root.write("sub/new/a.md", "text").unwrap();
        assert_eq!(root.read("sub/new/a.md").unwrap(), b"text");
        root.rename("sub/new/a.md", "sub/new/b.md").unwrap();
        assert_eq!(names(&root, "sub/new"), ["b.md"]);
        root.remove("sub/new").unwrap();
        assert_eq!(names(&root, "sub"), ["page.html"]);
    }

    #[test]
    fn replaces_nothing_by_accident() {
        let fixture = Fixture::new("replace");
        let root = fixture.root(false);
        let exists = io::ErrorKind::AlreadyExists;

        let page = "sub/page.html";
        assert_eq!(root.create(page, false).unwrap_err().kind(), exists);
        assert_eq!(root.create("sub", true).unwrap_err().kind(), exists);
        root.create("other", false).unwrap();
        assert_eq!(root.rename("other", page).unwrap_err().kind(), exists);
        assert_eq!(root.read(page).unwrap(), b"page");
        assert!(root.write("missing", "").is_err());
    }

    #[test]
    fn stays_inside_the_root() {
        let fixture = Fixture::new("inside");
        let root = fixture.root(false);
        for path in ["..", "../outside/file.txt", "sub/../../outside", "/etc"] {
            assert!(root.list(path).is_err(), "{path}");
            assert!(root.read(path).is_err(), "{path}");
            assert!(root.remove(path).is_err(), "{path}");
            assert!(root.rename("sub", path).is_err(), "{path}");
        }
        assert!(root.remove("").is_err());
        assert!(fixture.0.join("outside/file.txt").exists());
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_links_out_of_the_root() {
        let fixture = Fixture::new("links");
        let root = fixture.root(false);
        std::os::unix::fs::symlink(fixture.0.join("outside"), fixture.0.join("root/link")).unwrap();

        assert!(root.list("link").is_err());
        assert!(root.read("link/file.txt").is_err());
        assert!(root.write("link/file.txt", "changed").is_err());
        assert!(root.remove("link/file.txt").is_err());
        assert!(root.create("link/new", false).is_err());

        root.remove("link").unwrap();
        assert!(fixture.0.join("outside/file.txt").exists());
    }
}
