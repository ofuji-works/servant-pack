//! Receives Claude Code hook events so the UI can follow a run.
//!
//! Claude Code posts each event to a loopback HTTP endpoint that is registered
//! through `--settings`, which leaves the user's own settings files untouched.
//!
//! When Claude Code asks the user something, the response is held back until the
//! UI has an answer. The terminal shows the same question meanwhile, and the
//! first answer counts.

use std::collections::HashMap;
use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};
use tauri::Emitter;

pub const EVENT_NAME: &str = "claude:hook";

/// Not a hook: tells the UI that a request is over without an answer from the
/// UI, for example because the user answered in the terminal.
const REQUEST_CLOSED: &str = "RequestClosed";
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
const HOOK_TIMEOUT_SECS: u64 = 5;
// The user may be away for a long time.
const REQUEST_TIMEOUT_SECS: u64 = 24 * 60 * 60;
const REQUEST_POLL: Duration = Duration::from_millis(200);
// Its request does not contain the plan, which only the terminal shows.
const TERMINAL_ONLY_TOOL: &str = "ExitPlanMode";

/// The parts of a hook payload that the UI needs.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ClaudeEvent {
    session_id: String,
    // Taken here because the UI may handle the event noticeably later.
    at_ms: u64,
    name: String,
    prompt_id: Option<String>,
    prompt: Option<String>,
    tool_name: Option<String>,
    tool_use_id: Option<String>,
    detail: Option<String>,
    reply: Option<String>,
    error: Option<String>,
    // Names the request that `answer` can answer.
    request_id: Option<u64>,
    // What exactly is requested.
    request_input: Option<Value>,
}

/// Something that Claude Code waits for the user to decide.
struct PendingRequest {
    session_id: String,
    tool_name: Option<String>,
    input: Value,
    // Takes the decision, or `None` to leave it to the terminal.
    answer: Sender<Option<Value>>,
}

static REQUESTS: Mutex<Option<HashMap<u64, PendingRequest>>> = Mutex::new(None);
static NEXT_REQUEST_ID: AtomicU64 = AtomicU64::new(1);

/// The base URL of the endpoint, once it has been started.
static ENDPOINT: Mutex<Option<String>> = Mutex::new(None);

/// Returns the value to pass to `claude --settings` in the given session, which
/// may write to its output directory without asking.
pub fn settings_for(
    app: &tauri::AppHandle,
    session_id: &str,
    output_dir: &Path,
) -> anyhow::Result<String> {
    let mut endpoint = ENDPOINT
        .lock()
        .map_err(|e| anyhow::anyhow!("endpoint lock: {e}"))?;
    if endpoint.is_none() {
        *endpoint = Some(start(app.clone())?);
    }
    let base = endpoint.as_deref().unwrap_or_default();
    Ok(settings(&format!("{base}/{session_id}"), output_dir))
}

/// Answers a request with a decision of a `PermissionRequest` hook, or leaves it
/// to the terminal. Returns false if it is not open any more.
pub fn answer(request_id: u64, decision: Option<Value>) -> bool {
    with_requests(|requests| requests.remove(&request_id))
        .is_some_and(|request| request.answer.send(decision).is_ok())
}

fn with_requests<T>(f: impl FnOnce(&mut HashMap<u64, PendingRequest>) -> T) -> T {
    let mut requests = REQUESTS.lock().unwrap_or_else(|e| e.into_inner());
    f(requests.get_or_insert_default())
}

/// Starts the endpoint and returns its base URL.
fn start(app: tauri::AppHandle) -> anyhow::Result<String> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    // Keeps web pages and other local programs from posting fake events.
    let path = format!("/{:016x}{:016x}", random_u64(), random_u64());
    let base = format!("http://{}{}", listener.local_addr()?, path);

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

    Ok(base)
}

fn settings(url: &str, output_dir: &Path) -> String {
    let hooks: serde_json::Map<String, Value> = HOOK_EVENTS
        .iter()
        .map(|name| {
            let timeout = match *name {
                "PermissionRequest" => REQUEST_TIMEOUT_SECS,
                _ => HOOK_TIMEOUT_SECS,
            };
            let hook = json!({ "type": "http", "url": url, "timeout": timeout });
            (name.to_string(), json!([{ "hooks": [hook] }]))
        })
        .collect();
    json!({
        "hooks": hooks,
        // A rule for an absolute path starts with two slashes.
        "permissions": { "allow": [format!("Edit(/{}/**)", output_dir.display())] },
    })
    .to_string()
}

fn random_u64() -> u64 {
    // RandomState is seeded from the operating system.
    std::collections::hash_map::RandomState::new()
        .build_hasher()
        .finish()
}

fn handle(mut stream: TcpStream, path: &str, emit: impl Fn(ClaudeEvent)) -> std::io::Result<()> {
    stream.set_read_timeout(Some(IO_TIMEOUT))?;
    stream.set_write_timeout(Some(IO_TIMEOUT))?;

    let Some((session_id, body)) = read_body(&stream, path)? else {
        return respond(&mut stream, "404 Not Found", &json!({}));
    };
    let payload: Value = serde_json::from_slice(&body).unwrap_or_default();
    let mut output = json!({});
    // Emit before answering: Claude Code waits for the response, which keeps the
    // events in order.
    if let Some(mut event) = parse_event(&session_id, &payload) {
        match event.name.as_str() {
            "PermissionRequest" if event.tool_name.as_deref() != Some(TERMINAL_ONLY_TOOL) => {
                let (id, answer) = open_request(&event, &payload["tool_input"]);
                event.request_id = Some(id);
                event.request_input = Some(payload["tool_input"].clone());
                emit(event);
                match wait_for_answer(&stream, &answer) {
                    Some(Some(decision)) => {
                        output = json!({
                            "hookSpecificOutput": {
                                "hookEventName": "PermissionRequest",
                                "decision": decision,
                            }
                        });
                    }
                    Some(None) => {}
                    None => {
                        with_requests(|requests| requests.remove(&id));
                        emit(request_closed(&session_id, id));
                        return Ok(());
                    }
                }
            }
            "PostToolUse" | "PostToolUseFailure" => {
                // Claude Code keeps waiting for a hook after an answer in the
                // terminal, so the use of the tool tells about it.
                for id in answered_requests(&event, &payload["tool_input"]) {
                    if answer(id, None) {
                        emit(request_closed(&session_id, id));
                    }
                }
                emit(event);
            }
            _ => emit(event),
        }
    }
    respond(&mut stream, "200 OK", &output)
}

fn respond(stream: &mut TcpStream, status: &str, body: &Value) -> std::io::Result<()> {
    let body = body.to_string();
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn open_request(event: &ClaudeEvent, input: &Value) -> (u64, Receiver<Option<Value>>) {
    let id = NEXT_REQUEST_ID.fetch_add(1, Ordering::Relaxed);
    let (answer, receiver) = channel();
    let request = PendingRequest {
        session_id: event.session_id.clone(),
        tool_name: event.tool_name.clone(),
        input: input.clone(),
        answer,
    };
    with_requests(|requests| requests.insert(id, request));
    (id, receiver)
}

/// Returns `None` when Claude Code has hung up, for example after an interrupt.
fn wait_for_answer(stream: &TcpStream, answer: &Receiver<Option<Value>>) -> Option<Option<Value>> {
    loop {
        match answer.recv_timeout(REQUEST_POLL) {
            Ok(decision) => return Some(decision),
            Err(RecvTimeoutError::Disconnected) => return Some(None),
            Err(RecvTimeoutError::Timeout) if has_hung_up(stream) => return None,
            Err(RecvTimeoutError::Timeout) => {}
        }
    }
}

fn has_hung_up(stream: &TcpStream) -> bool {
    if stream.set_nonblocking(true).is_err() {
        return true;
    }
    let hung_up = match stream.peek(&mut [0]) {
        Ok(read) => read == 0,
        Err(e) => e.kind() != std::io::ErrorKind::WouldBlock,
    };
    stream.set_nonblocking(false).is_err() || hung_up
}

/// The open requests for this use of a tool. Answers may have been added to the
/// input since.
fn answered_requests(event: &ClaudeEvent, input: &Value) -> Vec<u64> {
    let is_same = |requested: &Value| match requested.as_object() {
        Some(fields) => fields.iter().all(|(key, value)| input[key] == *value),
        None => requested == input,
    };
    with_requests(|requests| {
        requests
            .iter()
            .filter(|(_, request)| {
                request.session_id == event.session_id
                    && request.tool_name == event.tool_name
                    && is_same(&request.input)
            })
            .map(|(id, _)| *id)
            .collect()
    })
}

fn request_closed(session_id: &str, request_id: u64) -> ClaudeEvent {
    ClaudeEvent {
        session_id: session_id.to_string(),
        at_ms: now_ms(),
        name: REQUEST_CLOSED.to_string(),
        request_id: Some(request_id),
        ..Default::default()
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

/// Returns the session ID and the request body, or `None` for a request that is not ours.
fn read_body(stream: &TcpStream, path: &str) -> std::io::Result<Option<(String, Vec<u8>)>> {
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
    let is_post = request.next() == Some("POST");
    let session_id = request
        .next()
        .and_then(|target| target.strip_prefix(path)?.strip_prefix('/'))
        .filter(|id| is_post && !id.is_empty() && length <= MAX_BODY_BYTES);
    let Some(session_id) = session_id else {
        return Ok(None);
    };
    let mut body = vec![0; length];
    reader.read_exact(&mut body)?;
    Ok(Some((session_id.to_string(), body)))
}

fn parse_event(session_id: &str, payload: &Value) -> Option<ClaudeEvent> {
    let text = |key: &str| payload[key].as_str().map(str::to_string);

    Some(ClaudeEvent {
        session_id: session_id.to_string(),
        at_ms: now_ms(),
        name: text("hook_event_name")?,
        prompt_id: text("prompt_id"),
        prompt: text("prompt"),
        tool_name: text("tool_name"),
        tool_use_id: text("tool_use_id"),
        detail: tool_detail(&payload["tool_input"]),
        reply: text("last_assistant_message"),
        error: text("error_details").or_else(|| text("error")),
        request_id: None,
        request_input: None,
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

    /// Handles one request and hands over its events as they come.
    fn serve(request: String) -> (TcpStream, Receiver<ClaudeEvent>) {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let address = listener.local_addr().unwrap();
        let (sender, events) = channel();
        std::thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            handle(stream, "/token", |event| sender.send(event).unwrap()).unwrap();
        });
        let mut client = TcpStream::connect(address).unwrap();
        client.write_all(request.as_bytes()).unwrap();
        (client, events)
    }

    fn read_response(mut client: TcpStream) -> String {
        let mut response = String::new();
        client.read_to_string(&mut response).unwrap();
        response
    }

    fn send(request: String) -> (String, Option<ClaudeEvent>) {
        let (client, events) = serve(request);
        (read_response(client), events.recv().ok())
    }

    fn tool_event(session_id: &str, name: &str, tool: &str, input: Value) -> String {
        let body = json!({ "hook_event_name": name, "tool_name": tool, "tool_input": input });
        post(&format!("/token/{session_id}"), &body.to_string())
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
        let (response, event) = send(post("/token/s2", &body));
        assert!(response.starts_with("HTTP/1.1 200"));
        let event = event.unwrap();
        assert_eq!(event.session_id, "s2");
        assert_eq!(event.name, "Stop");
        assert_eq!(event.prompt_id.as_deref(), Some("p1"));
        assert_eq!(event.reply.as_deref(), Some("完了しました"));
    }

    #[test]
    fn answers_a_request_with_the_decision_of_the_user() {
        let input = json!({ "questions": [{ "question": "色は？" }] });
        let (client, events) = serve(tool_event(
            "ask1",
            "PermissionRequest",
            "AskUserQuestion",
            input.clone(),
        ));
        let event = events.recv().unwrap();
        assert_eq!(event.request_input, Some(input));
        let id = event.request_id.unwrap();
        assert!(answer(id, Some(json!({ "behavior": "allow" }))));
        assert!(!answer(id, None), "an answer counts only once");

        let response = read_response(client);
        let body = response.split("\r\n\r\n").nth(1).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(body).unwrap(),
            json!({ "hookSpecificOutput": {
                "hookEventName": "PermissionRequest",
                "decision": { "behavior": "allow" },
            }})
        );
    }

    #[test]
    fn closes_a_request_that_claude_gave_up() {
        let (client, events) = serve(tool_event(
            "ask2",
            "PermissionRequest",
            "Bash",
            json!({ "command": "ls" }),
        ));
        let id = events.recv().unwrap().request_id;
        drop(client);
        let closed = events.recv().unwrap();
        assert_eq!(closed.name, REQUEST_CLOSED);
        assert_eq!(closed.request_id, id);
        assert!(!answer(id.unwrap(), None));
    }

    #[test]
    fn closes_a_request_that_was_answered_in_the_terminal() {
        let ask = |command: &str| {
            let input = json!({ "command": command });
            serve(tool_event("ask3", "PermissionRequest", "Bash", input))
        };
        let (client, events) = ask("ls");
        let (_other_client, other_events) = ask("pwd");
        let id = events.recv().unwrap().request_id;
        let other_id = other_events.recv().unwrap().request_id;

        let input = json!({ "command": "ls", "added": true });
        let (_, used) = serve(tool_event("ask3", "PostToolUse", "Bash", input));
        let closed = used.recv().unwrap();
        assert_eq!(
            (closed.name.as_str(), closed.request_id),
            (REQUEST_CLOSED, id)
        );
        assert_eq!(used.recv().unwrap().name, "PostToolUse");
        assert!(read_response(client).ends_with("{}"));
        assert!(answer(other_id.unwrap(), None));
    }

    #[test]
    fn leaves_the_approval_of_a_plan_to_the_terminal() {
        let (response, event) = send(tool_event(
            "ask4",
            "PermissionRequest",
            TERMINAL_ONLY_TOOL,
            json!({}),
        ));
        assert!(response.ends_with("{}"));
        assert_eq!(event.unwrap().request_id, None);
    }

    #[test]
    fn rejects_requests_without_the_token() {
        for path in ["/", "/s2", "/token", "/token/"] {
            let (response, event) = send(post(path, r#"{"hook_event_name":"Stop"}"#));
            assert!(response.starts_with("HTTP/1.1 404"), "{path}");
            assert_eq!(event, None);
        }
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
        let value: Value = serde_json::from_str(&settings(
            "http://127.0.0.1:1/t",
            Path::new("/app/sessions/1"),
        ))
        .unwrap();
        for name in HOOK_EVENTS {
            let hook = &value["hooks"][name][0]["hooks"][0];
            assert_eq!(hook["type"], "http");
            assert_eq!(hook["url"], "http://127.0.0.1:1/t");
        }
        let timeout = |name: &str| value["hooks"][name][0]["hooks"][0]["timeout"].clone();
        assert_eq!(timeout("Stop"), HOOK_TIMEOUT_SECS);
        assert_eq!(timeout("PermissionRequest"), REQUEST_TIMEOUT_SECS);
        assert_eq!(
            value["permissions"]["allow"],
            json!(["Edit(//app/sessions/1/**)"])
        );
    }
}
