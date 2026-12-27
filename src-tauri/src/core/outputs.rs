//! Reads the HTML files that a Claude Code session has made.
//!
//! They are looked up in its directory rather than taken from tool events,
//! because a run may also create them with shell commands.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_DEPTH: usize = 6;
const MAX_FILES: usize = 20;
const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HtmlOutput {
    path: PathBuf,
    // Relative to the directory of the session.
    name: String,
    modified_ms: u64,
    content: String,
}

/// Returns the most recently changed HTML files under `root`, newest first.
pub fn read_html_outputs(root: &Path) -> Vec<HtmlOutput> {
    let mut found = Vec::new();
    collect(root, MAX_DEPTH, &mut found);
    found.sort_by(|a, b| b.cmp(a));

    found
        .into_iter()
        .take(MAX_FILES)
        .filter_map(|(modified, path)| {
            let content = std::fs::read(&path).ok()?;
            Some(HtmlOutput {
                name: path.strip_prefix(root).ok()?.to_string_lossy().into_owned(),
                modified_ms: modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64,
                content: String::from_utf8_lossy(&content).into_owned(),
                path,
            })
        })
        .collect()
}

fn collect(dir: &Path, depth: usize, found: &mut Vec<(SystemTime, PathBuf)>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        if name.to_string_lossy().starts_with('.') || name == "node_modules" {
            continue;
        }
        // Does not follow symlinks, so the search stays inside `root`.
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let path = entry.path();
        if metadata.is_dir() {
            if depth > 0 {
                collect(&path, depth - 1, found);
            }
        } else if metadata.is_file() && is_html(&path) && metadata.len() <= MAX_FILE_BYTES {
            if let Ok(modified) = metadata.modified() {
                found.push((modified, path));
            }
        }
    }
}

fn is_html(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("html") || ext.eq_ignore_ascii_case("htm"))
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[test]
    fn finds_visible_html_newest_first() {
        let root =
            std::env::temp_dir().join(format!("servant-pack-outputs-{}", std::process::id()));
        std::fs::create_dir_all(root.join("output")).unwrap();
        std::fs::create_dir_all(root.join(".claude")).unwrap();
        for (name, seconds) in [
            ("first.html", 1_000),
            ("output/second.HTML", 1_001),
            ("notes.md", 1_001),
            (".claude/hidden.html", 1_001),
        ] {
            std::fs::write(root.join(name), name).unwrap();
            std::fs::File::options()
                .write(true)
                .open(root.join(name))
                .unwrap()
                .set_modified(UNIX_EPOCH + Duration::from_secs(seconds))
                .unwrap();
        }

        let outputs = read_html_outputs(&root);
        std::fs::remove_dir_all(&root).unwrap();

        let names: Vec<_> = outputs.iter().map(|o| o.name.as_str()).collect();
        assert_eq!(names, ["output/second.HTML", "first.html"]);
        assert_eq!(outputs[1].content, "first.html");
        assert_eq!(outputs[1].modified_ms, 1_000_000);
    }
}
