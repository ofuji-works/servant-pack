//! The SQLite database of the app.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::{Connection, TransactionBehavior};

/// What it is called in the directory of the app.
pub const FILE_NAME: &str = "servantpack.db";

/// The open database, shared by the commands.
pub struct DatabaseState(pub Mutex<Connection>);

/// Every change to the schema, oldest first. `user_version` counts those that a
/// database already has, so only ever add to the end.
const MIGRATIONS: &[&str] = &[
    // `steps` holds SQLite's binary JSON; see `workflow::WorkflowStep`.
    "CREATE TABLE workflows (
        id          TEXT    NOT NULL PRIMARY KEY,
        name        VARCHAR NOT NULL,
        description VARCHAR NOT NULL DEFAULT '',
        steps       JSONB   NOT NULL DEFAULT (jsonb('[]'))
            CHECK (json_valid(steps, 8) AND json_type(steps) = 'array')
    )",
    "CREATE TABLE settings (
        key   TEXT NOT NULL PRIMARY KEY,
        value TEXT NOT NULL
    )",
    // `config` holds SQLite's binary JSON; see `mcp::McpConfig`.
    "CREATE TABLE mcp_servers (
        id      TEXT    NOT NULL PRIMARY KEY,
        name    TEXT    NOT NULL UNIQUE,
        enabled INTEGER NOT NULL DEFAULT 1,
        config  JSONB   NOT NULL
            CHECK (json_valid(config, 8) AND json_type(config) = 'object')
    )",
    // `words` holds SQLite's binary JSON. The todos do not refer to the rules,
    // because they stay when a rule goes.
    "CREATE TABLE notification_rules (
        id      TEXT    NOT NULL PRIMARY KEY,
        app     TEXT    NOT NULL,
        words   JSONB   NOT NULL
            CHECK (json_valid(words, 8) AND json_type(words) = 'array'),
        enabled INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE todos (
        id          TEXT    NOT NULL PRIMARY KEY,
        app         TEXT    NOT NULL,
        title       TEXT    NOT NULL,
        body        TEXT    NOT NULL,
        received_at INTEGER NOT NULL,
        done_at     INTEGER
    )",
];

/// Opens the database, creating or updating it as needed.
pub fn open(path: &Path) -> anyhow::Result<Connection> {
    let mut connection = Connection::open(path)?;
    // The settings of the MCP servers may hold access tokens.
    #[cfg(unix)]
    std::fs::set_permissions(path, std::os::unix::fs::PermissionsExt::from_mode(0o600))?;
    migrate(&mut connection)?;
    Ok(connection)
}

fn migrate(connection: &mut Connection) -> anyhow::Result<()> {
    // Takes the write lock first, since the app may be starting twice.
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let version: u32 = transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
    let version = version as usize;
    anyhow::ensure!(
        version <= MIGRATIONS.len(),
        "the database was made by a newer version of the app"
    );
    for migration in &MIGRATIONS[version..] {
        transaction.execute_batch(migration)?;
    }
    transaction.pragma_update(None, "user_version", MIGRATIONS.len() as u32)?;
    transaction.commit()?;
    Ok(())
}

#[cfg(test)]
pub fn open_in_memory() -> Connection {
    let mut connection = Connection::open_in_memory().unwrap();
    migrate(&mut connection).unwrap();
    connection
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_data_when_opened_again() {
        let path =
            std::env::temp_dir().join(format!("servant-pack-database-{}.db", std::process::id()));
        let connection = open(&path).unwrap();
        connection
            .execute("INSERT INTO workflows (id, name) VALUES ('1', 'a')", [])
            .unwrap();
        drop(connection);

        let count: i64 = open(&path)
            .unwrap()
            .query_row("SELECT count(*) FROM workflows", [], |row| row.get(0))
            .unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn rejects_steps_that_are_not_a_binary_json_array() {
        let connection = open_in_memory();
        for steps in ["'[]'", "jsonb('{}')", "'text'", "NULL"] {
            let sql = format!("INSERT INTO workflows (id, name, steps) VALUES ('1', 'a', {steps})");
            assert!(connection.execute(&sql, []).is_err(), "{steps}");
        }
    }
}
