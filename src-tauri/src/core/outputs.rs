//! Finds the HTML files that a Claude Code run produced.
//!
//! Files are found by modification time rather than from tool events, because
//! a run may also create them with shell commands.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const MAX_DEPTH: usize = 6;
const MAX_FILES: usize = 10;
const MAX_FILE_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HtmlOutput {
    path: PathBuf,
    name: String,
    modified_ms: u64,
    content: String,
}

/// Returns the HTML files under `root` changed at or after `since_ms`, newest
/// first.
pub fn read_html_outputs(root: &Path, since_ms: u64) -> Vec<HtmlOutput> {
    let since = UNIX_EPOCH + Duration::from_millis(since_ms);
    let mut found = Vec::new();
    collect(root, since, MAX_DEPTH, &mut found);
    found.sort_by(|a, b| b.cmp(a));

    found
        .into_iter()
        .take(MAX_FILES)
        .filter_map(|(modified, path)| {
            let content = std::fs::read(&path).ok()?;
            Some(HtmlOutput {
                name: path.file_name()?.to_string_lossy().into_owned(),
                modified_ms: modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64,
                content: String::from_utf8_lossy(&content).into_owned(),
                path,
            })
        })
        .collect()
}

fn collect(dir: &Path, since: SystemTime, depth: usize, found: &mut Vec<(SystemTime, PathBuf)>) {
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
                collect(&path, since, depth - 1, found);
            }
        } else if metadata.is_file() && is_html(&path) && metadata.len() <= MAX_FILE_BYTES {
            match metadata.modified() {
                Ok(modified) if modified >= since => found.push((modified, path)),
                _ => {}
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
    use super::*;

    #[test]
    fn finds_only_html_changed_since_the_run_started() {
        let root =
            std::env::temp_dir().join(format!("servant-pack-outputs-{}", std::process::id()));
        std::fs::create_dir_all(root.join("output")).unwrap();
        std::fs::create_dir_all(root.join(".claude")).unwrap();
        let start = UNIX_EPOCH + Duration::from_secs(1_000);
        for (name, seconds) in [
            ("old.html", 999),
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

        let since_ms = start.duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        let outputs = read_html_outputs(&root, since_ms);
        std::fs::remove_dir_all(&root).unwrap();

        let names: Vec<_> = outputs.iter().map(|o| o.name.as_str()).collect();
        assert_eq!(names, ["second.HTML", "first.html"]);
        assert_eq!(outputs[1].content, "first.html");
        assert_eq!(outputs[1].modified_ms, 1_000_000);
    }
}
