//! Workflows, which run skills one after another.

use rusqlite::{Connection, Row};
use uuid::Uuid;

/// One step of a workflow. The steps run in the order of the array, which is
/// therefore the only place that says so.
///
/// Stored as `{"type": "skill", "name": "greeting", "args": "Taro"}`, so that
/// other kinds of steps can be added later.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum WorkflowStep {
    /// Runs the skill of that name in `.claude/skills`.
    Skill {
        name: String,
        /// What the user would type after the name of the skill.
        #[serde(default, skip_serializing_if = "String::is_empty")]
        args: String,
    },
}

#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
pub struct Workflow {
    /// A UUID v7, so that sorting by it also sorts by creation.
    pub id: String,
    pub name: String,
    pub description: String,
    pub steps: Vec<WorkflowStep>,
}

pub fn create(
    connection: &Connection,
    name: &str,
    description: &str,
    steps: &[WorkflowStep],
) -> anyhow::Result<Workflow> {
    let workflow = Workflow {
        id: Uuid::now_v7().to_string(),
        name: valid_name(name)?,
        description: description.to_string(),
        steps: steps.to_vec(),
    };
    connection.execute(
        "INSERT INTO workflows (id, name, description, steps) VALUES (?1, ?2, ?3, jsonb(?4))",
        (
            &workflow.id,
            &workflow.name,
            &workflow.description,
            serde_json::to_string(&workflow.steps)?,
        ),
    )?;
    Ok(workflow)
}

pub fn update(connection: &Connection, workflow: &Workflow) -> anyhow::Result<()> {
    let changed = connection.execute(
        "UPDATE workflows SET name = ?2, description = ?3, steps = jsonb(?4) WHERE id = ?1",
        (
            &workflow.id,
            valid_name(&workflow.name)?,
            &workflow.description,
            serde_json::to_string(&workflow.steps)?,
        ),
    )?;
    anyhow::ensure!(changed == 1, "workflow {} does not exist", workflow.id);
    Ok(())
}

/// Deletes the workflow. One that is already gone is not an error.
pub fn delete(connection: &Connection, id: &str) -> anyhow::Result<()> {
    connection.execute("DELETE FROM workflows WHERE id = ?1", [id])?;
    Ok(())
}

fn valid_name(name: &str) -> anyhow::Result<String> {
    let name = name.trim();
    anyhow::ensure!(!name.is_empty(), "a workflow needs a name");
    Ok(name.to_string())
}

/// Returns all workflows, oldest first.
pub fn list(connection: &Connection) -> anyhow::Result<Vec<Workflow>> {
    let mut statement = connection
        .prepare("SELECT id, name, description, json(steps) FROM workflows ORDER BY id")?;
    let workflows = statement
        .query_and_then([], from_row)?
        .collect::<anyhow::Result<_>>()?;
    Ok(workflows)
}

fn from_row(row: &Row) -> anyhow::Result<Workflow> {
    Ok(Workflow {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        steps: serde_json::from_str(&row.get::<_, String>(3)?)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::database::open_in_memory;

    fn skill(name: &str) -> WorkflowStep {
        WorkflowStep::Skill {
            name: name.to_string(),
            args: String::new(),
        }
    }

    #[test]
    fn keeps_the_order_of_the_steps() {
        let connection = open_in_memory();
        // The same skill may run more than once.
        let steps = [skill("collect"), skill("report"), skill("collect")];
        let first = create(&connection, "週次レポート", "毎週月曜", &steps).unwrap();
        let second = create(&connection, "空", "", &[]).unwrap();

        assert_eq!(first.steps, steps);
        assert_eq!(Uuid::parse_str(&first.id).unwrap().get_version_num(), 7);
        assert_eq!(list(&connection).unwrap(), [first, second]);
    }

    #[test]
    fn updates_only_the_given_workflow() {
        let connection = open_in_memory();
        let mut first = create(&connection, "a", "", &[skill("one"), skill("two")]).unwrap();
        let second = create(&connection, "b", "", &[]).unwrap();
        first.name = "c".to_string();
        first.steps.reverse();
        first.steps.push(WorkflowStep::Skill {
            name: "greeting".to_string(),
            args: "太郎".to_string(),
        });

        update(&connection, &first).unwrap();

        assert_eq!(list(&connection).unwrap(), [first.clone(), second]);
        first.id = "missing".to_string();
        assert!(update(&connection, &first).is_err());
    }

    #[test]
    fn deletes_only_the_given_workflow() {
        let connection = open_in_memory();
        let first = create(&connection, "a", "", &[skill("one")]).unwrap();
        let second = create(&connection, "a", "", &[skill("one")]).unwrap();

        delete(&connection, &first.id).unwrap();
        delete(&connection, &first.id).unwrap();

        assert_eq!(list(&connection).unwrap(), [second]);
    }

    #[test]
    fn needs_a_name() {
        assert!(create(&open_in_memory(), "  ", "", &[]).is_err());
    }

    #[test]
    fn stores_steps_as_binary_json_objects() {
        let connection = open_in_memory();
        create(&connection, "a", "", &[skill("greeting")]).unwrap();

        let (kind, json): (String, String) = connection
            .query_row(
                "SELECT typeof(steps), json(steps) FROM workflows",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(kind, "blob");
        assert_eq!(json, r#"[{"type":"skill","name":"greeting"}]"#);
    }
}
