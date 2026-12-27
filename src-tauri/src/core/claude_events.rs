//! Receives Claude Code hook events so the UI can follow a run.
//!
//! Claude Code posts each event to a loopback HTTP endpoint that is registered
//! through `--settings`, which leaves the user's own settings files untouched.

use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::Emitter;

pub const EVENT_NAME: &str = "claude:hook";

const HOOK_EVENTS: [&str; 8] = [
    "UserPromptSubmit",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "PermissionRequest",
    "Stop",
    "StopFailure",
    "SessionEnd",
];
// Tool results are part of the payload, so bodies can be large.
const MAX_BODY_BYTES: usize = 64 * 1024 * 1024;
const MAX_HEADER_BYTES: u64 = 64 * 1024;
const MAX_DETAIL_CHARS: usize = 200;
const IO_TIMEOUT: Duration = Duration::from_secs(5);

/// The parts of a hook payload that the UI needs.
#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ClaudeEvent {
    name: String,
    prompt_id: Option<String>,
    prompt: Option<String>,
    tool_name: Option<String>,
    tool_use_id: Option<String>,
    detail: Option<String>,
    reply: Option<String>,
    error: Option<String>,
}

/// Starts the endpoint and returns the value to pass to `claude --settings`.
pub fn start(app: tauri::AppHandle) -> anyhow::Result<String> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    // Keeps web pages and other local programs from posting fake events.
    let path = format!("/{:016x}{:016x}", random_u64(), random_u64());
    let url = format!("http://{}{}", listener.local_addr()?, path);

    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            let path = path.clone();
            std::thread::spawn(move || {
                let _ = handle(stream, &path, |event| {
                    let _ = app.emit(EVENT_NAME, event);
                });
            });
        }
    });

    Ok(settings(&url))
}

fn settings(url: &str) -> String {
    let hooks: serde_json::Map<String, Value> = HOOK_EVENTS
        .iter()
        .map(|name| {
            let hook = json!({ "type": "http", "url": url, "timeout": 5 });
            (name.to_string(), json!([{ "hooks": [hook] }]))
        })
        .collect();
    json!({ "hooks": hooks }).to_string()
}

fn random_u64() -> u64 {
    // RandomState is seeded from the operating system.
    std::collections::hash_map::RandomState::new()
        .build_hasher()
        .finish()
}

fn handle(
    mut stream: TcpStream,
    path: &str,
    emit: impl FnOnce(ClaudeEvent),
) -> std::io::Result<()> {
    stream.set_read_timeout(Some(IO_TIMEOUT))?;
    stream.set_write_timeout(Some(IO_TIMEOUT))?;

    let status = match read_body(&stream, path)? {
        Some(body) => {
            // Emit before answering: Claude Code waits for the response, which
            // keeps the events in order.
            if let Some(event) = parse_event(&body) {
                emit(event);
            }
            "200 OK"
        }
        None => "404 Not Found",
    };
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
    )
}

/// Returns the request body, or `None` for a request that is not ours.
fn read_body(stream: &TcpStream, path: &str) -> std::io::Result<Option<Vec<u8>>> {
    let mut reader = BufReader::new(stream);
    let mut head = (&mut reader).take(MAX_HEADER_BYTES);

    let mut request_line = String::new();
    head.read_line(&mut request_line)?;
    let mut length = 0;
    loop {
        let mut line = String::new();
        head.read_line(&mut line)?;
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("content-length") {
                length = value.trim().parse().unwrap_or(0);
            }
        }
    }

    let mut request = request_line.split_whitespace();
    if request.next() != Some("POST") || request.next() != Some(path) || length > MAX_BODY_BYTES {
        return Ok(None);
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body)?;
    Ok(Some(body))
}

fn parse_event(body: &[u8]) -> Option<ClaudeEvent> {
    let payload: Value = serde_json::from_slice(body).ok()?;
    let text = |key: &str| payload[key].as_str().map(str::to_string);

    Some(ClaudeEvent {
        name: text("hook_event_name")?,
        prompt_id: text("prompt_id"),
        prompt: text("prompt"),
        tool_name: text("tool_name"),
        tool_use_id: text("tool_use_id"),
        detail: tool_detail(&payload["tool_input"]),
        reply: text("last_assistant_message"),
        error: text("error_details").or_else(|| text("error")),
    })
}

/// Picks the input that best tells a person what the tool is doing.
fn tool_detail(input: &Value) -> Option<String> {
    [
        "description",
        "file_path",
        "notebook_path",
        "command",
        "pattern",
        "query",
        "url",
        "skill",
    ]
    .iter()
    .find_map(|key| input[*key].as_str())
    .map(|text| text.chars().take(MAX_DETAIL_CHARS).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn send(request: String) -> (String, Option<ClaudeEvent>) {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let mut received = None;
            let (stream, _) = listener.accept().unwrap();
            handle(stream, "/token", |event| received = Some(event)).unwrap();
            received
        });
        let mut client = TcpStream::connect(address).unwrap();
        client.write_all(request.as_bytes()).unwrap();
        let mut response = String::new();
        client.read_to_string(&mut response).unwrap();
        (response, server.join().unwrap())
    }

    fn post(path: &str, body: &str) -> String {
        format!(
            "POST {path} HTTP/1.1\r\nHost: x\r\ncontent-length: {}\r\n\r\n{body}",
            body.len()
        )
    }

    #[test]
    fn forwards_the_reply_of_a_finished_run() {
        let body = json!({
            "hook_event_name": "Stop",
            "prompt_id": "p1",
            "last_assistant_message": "完了しました",
        })
        .to_string();
        let (response, event) = send(post("/token", &body));
        assert!(response.starts_with("HTTP/1.1 200"));
        let event = event.unwrap();
        assert_eq!(event.name, "Stop");
        assert_eq!(event.prompt_id.as_deref(), Some("p1"));
        assert_eq!(event.reply.as_deref(), Some("完了しました"));
    }

    #[test]
    fn rejects_requests_without_the_token() {
        let (response, event) = send(post("/", r#"{"hook_event_name":"Stop"}"#));
        assert!(response.starts_with("HTTP/1.1 404"));
        assert_eq!(event, None);
    }

    #[test]
    fn describes_a_tool_by_its_most_readable_input() {
        let input = json!({ "command": "ls", "description": "List files" });
        assert_eq!(tool_detail(&input).as_deref(), Some("List files"));
        assert_eq!(tool_detail(&json!({ "questions": [] })), None);
        let long = json!({ "command": "あ".repeat(500) });
        assert_eq!(tool_detail(&long).unwrap().chars().count(), 200);
    }

    #[test]
    fn registers_every_event_with_the_endpoint() {
        let value: Value = serde_json::from_str(&settings("http://127.0.0.1:1/t")).unwrap();
        for name in HOOK_EVENTS {
            let hook = &value["hooks"][name][0]["hooks"][0];
            assert_eq!(hook["type"], "http");
            assert_eq!(hook["url"], "http://127.0.0.1:1/t");
        }
    }
}
