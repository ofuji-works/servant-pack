//! The MCP servers that the user added in the settings.
//!
//! Claude Code gets them as a file, on top of the servers that it knows itself.
//! They are not in the `.mcp.json` of the app, because Claude Code reads that
//! only while it works in the directory of the app, and asks for approval.

use std::collections::BTreeMap;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use rusqlite::{Connection, ErrorCode, Row};
use uuid::Uuid;

const FILE_NAME: &str = ".mcp-servers.json";

/// Claude Code silently ignores servers with these names.
const RESERVED_NAMES: [&str; 3] = ["workspace", "claude-in-chrome", "computer-use"];

/// How to reach a server, in the format of Claude Code.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum McpConfig {
    /// A program that Claude Code starts.
    Stdio {
        command: String,
        #[serde(default)]
        args: Vec<String>,
        #[serde(default)]
        env: BTreeMap<String, String>,
    },
    Http {
        url: String,
        #[serde(default)]
        headers: BTreeMap<String, String>,
    },
    Sse {
        url: String,
        #[serde(default)]
        headers: BTreeMap<String, String>,
    },
}

#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct McpServer {
    /// A UUID v7, so that sorting by it also sorts by creation.
    pub id: String,
    /// Becomes a part of the names of the tools.
    pub name: String,
    pub enabled: bool,
    pub config: McpConfig,
}

pub fn create(connection: &Connection, name: &str, config: &McpConfig) -> anyhow::Result<()> {
    validate(name, config)?;
    connection
        .execute(
            "INSERT INTO mcp_servers (id, name, config) VALUES (?1, ?2, jsonb(?3))",
            (
                Uuid::now_v7().to_string(),
                name,
                serde_json::to_string(config)?,
            ),
        )
        .map_err(name_taken)?;
    Ok(())
}

pub fn update(connection: &Connection, server: &McpServer) -> anyhow::Result<()> {
    validate(&server.name, &server.config)?;
    let changed = connection
        .execute(
            "UPDATE mcp_servers SET name = ?2, enabled = ?3, config = jsonb(?4) WHERE id = ?1",
            (
                &server.id,
                &server.name,
                server.enabled,
                serde_json::to_string(&server.config)?,
            ),
        )
        .map_err(name_taken)?;
    anyhow::ensure!(changed == 1, "server {} does not exist", server.id);
    Ok(())
}

/// Deletes the server. One that is already gone is not an error.
pub fn delete(connection: &Connection, id: &str) -> anyhow::Result<()> {
    connection.execute("DELETE FROM mcp_servers WHERE id = ?1", [id])?;
    Ok(())
}

/// Returns all servers, oldest first.
pub fn list(connection: &Connection) -> anyhow::Result<Vec<McpServer>> {
    let mut statement = connection
        .prepare("SELECT id, name, enabled, json(config) FROM mcp_servers ORDER BY id")?;
    let servers = statement
        .query_and_then([], from_row)?
        .collect::<anyhow::Result<_>>()?;
    Ok(servers)
}

fn from_row(row: &Row) -> anyhow::Result<McpServer> {
    Ok(McpServer {
        id: row.get(0)?,
        name: row.get(1)?,
        enabled: row.get(2)?,
        config: serde_json::from_str(&row.get::<_, String>(3)?)?,
    })
}

/// Writes the enabled servers to the file for Claude Code, and returns its path.
pub fn write_file(connection: &Connection, app_dir: &Path) -> anyhow::Result<PathBuf> {
    let servers: BTreeMap<_, _> = list(connection)?
        .into_iter()
        .filter(|server| server.enabled)
        .map(|server| (server.name, server.config))
        .collect();
    let json = serde_json::to_vec_pretty(&serde_json::json!({ "mcpServers": servers }))?;

    // Claude Code may be reading the old one just now, so replace it at once.
    let path = app_dir.join(FILE_NAME);
    let new_path = app_dir.join(format!("{FILE_NAME}.new"));
    match std::fs::remove_file(&new_path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.into()),
        _ => {}
    }
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    // It may hold access tokens.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(&new_path)?.write_all(&json)?;
    std::fs::rename(&new_path, &path)?;
    Ok(path)
}

fn validate(name: &str, config: &McpConfig) -> anyhow::Result<()> {
    let is_valid = !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    anyhow::ensure!(
        is_valid && !RESERVED_NAMES.contains(&name),
        "a server cannot have the name \"{name}\""
    );
    let is_valid = match config {
        McpConfig::Stdio { command, .. } => !command.trim().is_empty(),
        McpConfig::Http { url, .. } | McpConfig::Sse { url, .. } => {
            ["http://", "https://"].iter().any(|scheme| {
                url.strip_prefix(scheme)
                    .is_some_and(|rest| !rest.is_empty())
            })
        }
    };
    anyhow::ensure!(
        is_valid,
        "a server needs a command, or a URL that begins with http:// or https://"
    );
    Ok(())
}

/// The UI knows a name that is in use by the error "exists". Nothing else can
/// violate a constraint, because the ID is generated.
fn name_taken(e: rusqlite::Error) -> anyhow::Error {
    if e.sqlite_error_code() == Some(ErrorCode::ConstraintViolation) {
        return anyhow::anyhow!("exists");
    }
    e.into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::database::open_in_memory;

    fn stdio() -> McpConfig {
        McpConfig::Stdio {
            command: "npx".to_string(),
            args: vec!["-y".to_string(), "some server".to_string()],
            env: BTreeMap::from([("TOKEN".to_string(), "secret".to_string())]),
        }
    }

    fn http(url: &str) -> McpConfig {
        McpConfig::Http {
            url: url.to_string(),
            headers: BTreeMap::new(),
        }
    }

    #[test]
    fn stores_changes_and_deletes_servers() {
        let connection = open_in_memory();
        create(&connection, "files", &stdio()).unwrap();
        create(&connection, "docs", &http("https://example.com/mcp")).unwrap();
        let mut servers = list(&connection).unwrap();
        assert_eq!(servers.len(), 2);
        assert_eq!((servers[0].enabled, &servers[0].config), (true, &stdio()));

        servers[0].enabled = false;
        servers[0].name = "local_files".to_string();
        update(&connection, &servers[0]).unwrap();
        assert_eq!(list(&connection).unwrap(), servers);

        delete(&connection, &servers[0].id).unwrap();
        assert_eq!(list(&connection).unwrap(), servers[1..]);
        assert!(update(&connection, &servers[0]).is_err());
    }

    #[test]
    fn needs_a_unique_usable_name() {
        let connection = open_in_memory();
        for name in ["", "a b", "日本語", "a.b", "workspace"] {
            assert!(create(&connection, name, &stdio()).is_err(), "{name}");
        }
        create(&connection, "a", &stdio()).unwrap();
        create(&connection, "b", &stdio()).unwrap();
        let error = create(&connection, "a", &stdio()).unwrap_err();
        assert_eq!(error.to_string(), "exists");
        let mut second = list(&connection).unwrap().remove(1);
        second.name = "a".to_string();
        let error = update(&connection, &second).unwrap_err();
        assert_eq!(error.to_string(), "exists");
    }

    #[test]
    fn needs_something_to_connect_to() {
        let connection = open_in_memory();
        let no_command = McpConfig::Stdio {
            command: " ".to_string(),
            args: vec![],
            env: BTreeMap::new(),
        };
        for config in [no_command, http(""), http("https://"), http("file:///a")] {
            assert!(create(&connection, "a", &config).is_err(), "{config:?}");
        }
    }

    #[test]
    fn writes_only_enabled_servers_for_claude() {
        let connection = open_in_memory();
        let dir = std::env::temp_dir().join(format!("servant-pack-mcp-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        create(&connection, "on", &stdio()).unwrap();
        create(&connection, "off", &stdio()).unwrap();
        let mut off = list(&connection).unwrap().remove(1);
        off.enabled = false;
        update(&connection, &off).unwrap();

        // The second time replaces the file of the first.
        write_file(&connection, &dir).unwrap();
        let path = write_file(&connection, &dir).unwrap();
        let json: serde_json::Value =
            serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
        #[cfg(unix)]
        let mode = {
            use std::os::unix::fs::PermissionsExt;
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777
        };
        std::fs::remove_dir_all(&dir).unwrap();

        assert_eq!(
            json,
            serde_json::json!({ "mcpServers": { "on": {
                "type": "stdio",
                "command": "npx",
                "args": ["-y", "some server"],
                "env": { "TOKEN": "secret" }
            } } })
        );
        #[cfg(unix)]
        assert_eq!(mode, 0o600);
    }
}
