//! The notifications of the desktop that the user wants to deal with, and the
//! rules that pick them out.

use rusqlite::{Connection, Row};
use uuid::Uuid;

use crate::core::notification::Notification;

/// Picks the notifications that meet all of its conditions.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct Rule {
    /// A UUID v7, so that sorting by it also sorts by creation.
    pub id: String,
    /// A part of the name of the app. Empty for any app.
    pub app: String,
    /// At least one of them has to be in the title or the body. Empty for any text.
    pub words: Vec<String>,
    pub enabled: bool,
}

impl Rule {
    fn matches(&self, notification: &Notification) -> bool {
        let contains = |text: &str, part: &str| text.to_lowercase().contains(&part.to_lowercase());
        self.enabled
            && contains(&notification.app, &self.app)
            && (self.words.is_empty()
                || self.words.iter().any(|word| {
                    contains(&notification.title, word) || contains(&notification.body, word)
                }))
    }
}

/// A notification that a rule picked.
#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Todo {
    pub id: String,
    pub app: String,
    pub title: String,
    pub body: String,
    /// In milliseconds since the epoch, like `done_at`.
    pub received_at: i64,
    pub done_at: Option<i64>,
}

pub fn create_rule(connection: &Connection, app: &str, words: &[String]) -> anyhow::Result<()> {
    let (app, words) = conditions(app, words)?;
    connection.execute(
        "INSERT INTO notification_rules (id, app, words) VALUES (?1, ?2, jsonb(?3))",
        (Uuid::now_v7().to_string(), app, words),
    )?;
    Ok(())
}

pub fn update_rule(connection: &Connection, rule: &Rule) -> anyhow::Result<()> {
    let (app, words) = conditions(&rule.app, &rule.words)?;
    let changed = connection.execute(
        "UPDATE notification_rules SET app = ?2, words = jsonb(?3), enabled = ?4 WHERE id = ?1",
        (&rule.id, app, words, rule.enabled),
    )?;
    anyhow::ensure!(changed == 1, "rule {} does not exist", rule.id);
    Ok(())
}

/// Deletes the rule, but not what it picked. One that is already gone is not an
/// error.
pub fn delete_rule(connection: &Connection, id: &str) -> anyhow::Result<()> {
    connection.execute("DELETE FROM notification_rules WHERE id = ?1", [id])?;
    Ok(())
}

/// Returns all rules, oldest first.
pub fn rules(connection: &Connection) -> anyhow::Result<Vec<Rule>> {
    let mut statement = connection
        .prepare("SELECT id, app, json(words), enabled FROM notification_rules ORDER BY id")?;
    let rules = statement
        .query_and_then([], |row| -> anyhow::Result<Rule> {
            Ok(Rule {
                id: row.get(0)?,
                app: row.get(1)?,
                words: serde_json::from_str(&row.get::<_, String>(2)?)?,
                enabled: row.get(3)?,
            })
        })?
        .collect::<anyhow::Result<_>>()?;
    Ok(rules)
}

/// Returns the conditions as they are stored. Without any, a rule would pick
/// everything.
fn conditions<'a>(app: &'a str, words: &[String]) -> anyhow::Result<(&'a str, String)> {
    let app = app.trim();
    let words: Vec<_> = words
        .iter()
        .map(|word| word.trim())
        .filter(|word| !word.is_empty())
        .collect();
    anyhow::ensure!(
        !app.is_empty() || !words.is_empty(),
        "a rule needs a condition"
    );
    Ok((app, serde_json::to_string(&words)?))
}

/// Keeps the notification if a rule picks it. Returns whether that made a new
/// one: apps repeat a notification that is still waiting.
pub fn collect(
    connection: &Connection,
    notification: &Notification,
    now: i64,
) -> anyhow::Result<bool> {
    if !rules(connection)?
        .iter()
        .any(|rule| rule.matches(notification))
    {
        return Ok(false);
    }
    let added = connection.execute(
        "INSERT INTO todos (id, app, title, body, received_at)
         SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (
             SELECT 1 FROM todos
             WHERE app = ?2 AND title = ?3 AND body = ?4 AND done_at IS NULL
         )",
        (
            Uuid::now_v7().to_string(),
            &notification.app,
            &notification.title,
            &notification.body,
            now,
        ),
    )?;
    Ok(added == 1)
}

/// `None` makes the todo open again.
pub fn set_done(connection: &Connection, id: &str, done_at: Option<i64>) -> anyhow::Result<()> {
    let changed =
        connection.execute("UPDATE todos SET done_at = ?2 WHERE id = ?1", (id, done_at))?;
    anyhow::ensure!(changed == 1, "todo {id} does not exist");
    Ok(())
}

/// Deletes the todo. One that is already gone is not an error.
pub fn delete(connection: &Connection, id: &str) -> anyhow::Result<()> {
    connection.execute("DELETE FROM todos WHERE id = ?1", [id])?;
    Ok(())
}

/// Returns all todos, newest first.
pub fn list(connection: &Connection) -> anyhow::Result<Vec<Todo>> {
    let mut statement = connection
        .prepare("SELECT id, app, title, body, received_at, done_at FROM todos ORDER BY id DESC")?;
    let todos = statement
        .query_map([], from_row)?
        .collect::<Result<_, _>>()?;
    Ok(todos)
}

fn from_row(row: &Row) -> rusqlite::Result<Todo> {
    Ok(Todo {
        id: row.get(0)?,
        app: row.get(1)?,
        title: row.get(2)?,
        body: row.get(3)?,
        received_at: row.get(4)?,
        done_at: row.get(5)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::database::open_in_memory;

    fn notification(app: &str, title: &str, body: &str) -> Notification {
        Notification {
            app: app.to_string(),
            title: title.to_string(),
            body: body.to_string(),
        }
    }

    fn words(words: &[&str]) -> Vec<String> {
        words.iter().map(|word| word.to_string()).collect()
    }

    #[test]
    fn picks_what_meets_all_conditions_of_a_rule() {
        let connection = open_in_memory();
        create_rule(&connection, " slack ", &words(&["レビュー", " urgent", ""])).unwrap();
        create_rule(&connection, "", &words(&["請求書"])).unwrap();
        create_rule(&connection, "Calendar", &[]).unwrap();

        for (app, title, body, picked) in [
            ("Slack", "田中", "レビューお願いします", true),
            ("Slack", "URGENT", "", true),
            ("Slack", "田中", "おつかれさまです", false),
            ("Mail", "レビュー", "", false),
            ("Mail", "", "請求書を送ります", true),
            ("Google Calendar", "定例", "", true),
        ] {
            let notification = notification(app, title, body);
            assert_eq!(
                collect(&connection, &notification, 1).unwrap(),
                picked,
                "{notification:?}"
            );
        }
        assert_eq!(list(&connection).unwrap().len(), 4);
    }

    #[test]
    fn ignores_rules_that_are_off() {
        let connection = open_in_memory();
        create_rule(&connection, "Slack", &[]).unwrap();
        let mut rule = rules(&connection).unwrap().remove(0);
        rule.enabled = false;
        update_rule(&connection, &rule).unwrap();
        assert_eq!(rules(&connection).unwrap(), [rule.clone()]);
        assert!(!collect(&connection, &notification("Slack", "a", ""), 1).unwrap());

        delete_rule(&connection, &rule.id).unwrap();
        assert!(update_rule(&connection, &rule).is_err());
    }

    #[test]
    fn needs_a_condition() {
        let connection = open_in_memory();
        assert!(create_rule(&connection, " ", &words(&["", " "])).is_err());
        create_rule(&connection, "a", &[]).unwrap();
        let mut rule = rules(&connection).unwrap().remove(0);
        rule.app.clear();
        assert!(update_rule(&connection, &rule).is_err());
    }

    #[test]
    fn repeats_a_todo_only_after_it_is_done() {
        let connection = open_in_memory();
        create_rule(&connection, "Slack", &[]).unwrap();
        let notification = notification("Slack", "a", "b");
        assert!(collect(&connection, &notification, 1).unwrap());
        assert!(!collect(&connection, &notification, 2).unwrap());

        let first = list(&connection).unwrap().remove(0);
        assert_eq!((first.received_at, first.done_at), (1, None));
        set_done(&connection, &first.id, Some(3)).unwrap();
        assert!(collect(&connection, &notification, 4).unwrap());

        let todos = list(&connection).unwrap();
        assert_eq!(
            todos.iter().map(|t| t.done_at).collect::<Vec<_>>(),
            [None, Some(3)]
        );
        set_done(&connection, &first.id, None).unwrap();
        delete(&connection, &todos[0].id).unwrap();
        assert_eq!(list(&connection).unwrap(), [first.clone()]);
        delete(&connection, &first.id).unwrap();
        assert!(set_done(&connection, &first.id, None).is_err());
    }
}
