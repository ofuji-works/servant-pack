import { useCallback, useEffect, useReducer, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Terminal } from "@xterm/xterm";
import { isReadyForInput, typeMessage } from "./chatInput";
import type { SentMessage } from "./chatInput";
import { isRunning, reduceRuns } from "./claudeRun";
import type { ClaudeEvent, ClaudeRun, RunAction } from "./claudeRun";
import { mergeFiles, readHtmlOutputs, resultOf } from "./runResults";
import type { HtmlOutput, RunResult } from "./runResults";

export type SessionTab = "workflows" | "skills" | "chat";

/** One Claude Code with its own terminal and conversation. */
export type Session = {
  // A timestamp, which also names its directory in ~/.servantpack/sessions.
  id: string;
  // Shown to the user; a closed session's number is used again.
  number: number;
  // Holds the terminal, which moves between the views.
  host: HTMLElement;
  runs: ClaudeRun[];
  // The files in its directory, in the order of their tabs.
  files: HtmlOutput[];
  results: RunResult[];
  // The path of the file on screen.
  openFile: string | null;
  tab: SessionTab;
  // Whether home shows the terminal.
  terminalOpen: boolean;
  draft: string;
  sent: SentMessage | null;
  // Something happened while another session was open.
  unread: boolean;
};

type State = {
  // Never empty, in the order of their numbers.
  sessions: Session[];
  activeId: string;
};

type SessionPatch = Partial<
  Pick<Session, "openFile" | "tab" | "terminalOpen" | "draft" | "sent">
>;

type Action =
  | { type: "add"; session: Session }
  | { type: "close"; id: string }
  | { type: "activate"; id: string }
  | { type: "patch"; id: string; patch: SessionPatch }
  | { type: "run"; id: string; action: RunAction }
  | { type: "files"; id: string; files: HtmlOutput[]; result?: RunResult }
  | { type: "reveal"; id: string; runId: string; path: string }
  | { type: "unconfirmed"; id: string; sent: SentMessage };

/** Has the same limit as src-tauri/src/handler/command/core/pty.rs. */
export const MAX_SESSIONS = 5;

const EVENT_NAME = "claude:hook";
const STORAGE_KEY = "sessions";
const CONFIRM_TIMEOUT_MS = 8000;
// Claude Code reports a finished turn through a hook at about the same time as
// it goes idle. Going idle without one means that the turn was interrupted.
const INTERRUPT_GRACE_MS = 1500;
// Lets the color of a finished run be seen before its file covers it.
const REVEAL_DELAY_MS = 1400;

export function lastRun(session: Session): ClaudeRun | null {
  return session.runs[session.runs.length - 1] ?? null;
}

function createSession(id: string, number: number): Session {
  const host = document.createElement("div");
  host.className = "terminal-host";
  return {
    id,
    number,
    host,
    runs: [],
    files: [],
    results: [],
    openFile: null,
    tab: "workflows",
    terminalOpen: false,
    draft: "",
    sent: null,
    unread: false,
  };
}

function newSession(taken: Session[]): Session {
  let number = 1;
  while (taken.some((s) => s.number === number)) number += 1;
  // Never used again, unlike the number, so neither files nor late events of a
  // closed session can end up in a new one.
  return createSession(`${Date.now()}`, number);
}

/** The terminals outlive a reload of the page, so find them again. */
function restoreState(): State {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "") as {
      sessions: Pick<Session, "id" | "number">[];
      activeId: string;
    };
    const sessions = saved.sessions.map((s) => createSession(s.id, s.number));
    if (sessions.some((s) => s.id === saved.activeId)) {
      return { sessions, activeId: saved.activeId };
    }
  } catch {
    // Nothing saved yet.
  }
  const session = newSession([]);
  return { sessions: [session], activeId: session.id };
}

function updateSession(
  state: State,
  id: string,
  update: (session: Session) => Session,
): State {
  return {
    ...state,
    sessions: state.sessions.map((s) => (s.id === id ? update(s) : s)),
  };
}

function applyRunAction(
  session: Session,
  action: RunAction,
  active: boolean,
): Session {
  const runs = reduceRuns(session.runs, action);
  if (runs === session.runs) return session;

  const before = lastRun(session);
  const next = { ...session, runs };
  const run = runs[runs.length - 1];
  if (run.id !== before?.id) {
    next.sent = null;
    next.openFile = null;
    next.tab = "chat";
  }
  if (run.id !== before?.id || run.phase !== before.phase) {
    // Claude needs an answer there. Only the user closes it again.
    if (run.phase === "awaiting") next.terminalOpen = true;
    next.unread = !active && run.phase !== "thinking";
  }
  return next;
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "add":
      return state.sessions.length >= MAX_SESSIONS
        ? state
        : {
            sessions: [...state.sessions, action.session].sort(
              (a, b) => a.number - b.number,
            ),
            activeId: action.session.id,
          };

    case "close": {
      const index = state.sessions.findIndex((s) => s.id === action.id);
      if (index < 0 || state.sessions.length === 1) return state;
      const sessions = state.sessions.filter((s) => s.id !== action.id);
      if (state.activeId !== action.id) return { ...state, sessions };
      const neighbor = sessions[Math.min(index, sessions.length - 1)];
      return reduce(
        { sessions, activeId: neighbor.id },
        { type: "activate", id: neighbor.id },
      );
    }

    case "activate":
      return {
        ...updateSession(state, action.id, (s) => ({ ...s, unread: false })),
        activeId: action.id,
      };

    case "patch":
      return updateSession(state, action.id, (s) => ({
        ...s,
        ...action.patch,
      }));

    case "run":
      return updateSession(state, action.id, (s) =>
        applyRunAction(s, action.action, s.id === state.activeId),
      );

    case "files":
      return updateSession(state, action.id, (s) => {
        const { result } = action;
        return {
          ...s,
          files: mergeFiles(s.files, action.files),
          results: result
            ? [...s.results.filter((r) => r.runId !== result.runId), result]
            : s.results,
        };
      });

    case "reveal":
      return updateSession(state, action.id, (s) =>
        // The user may have moved on by now.
        s.openFile === null && lastRun(s)?.id === action.runId
          ? { ...s, openFile: action.path }
          : s,
      );

    case "unconfirmed":
      return updateSession(state, action.id, (s) =>
        s.sent === action.sent
          ? { ...s, sent: { ...s.sent, unconfirmed: true } }
          : s,
      );
  }
}

/** What is known about a session's terminal outside of rendering. */
type TerminalState = {
  term: Terminal | null;
  idle: boolean;
  interruptTimer: number | undefined;
};

/** Runs several Claude Code sessions side by side. */
export function useSessions() {
  const [state, dispatch] = useReducer(reduce, null, restoreState);
  const { sessions, activeId } = state;
  const active = sessions.find((s) => s.id === activeId) ?? sessions[0];

  useEffect(() => {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        sessions: sessions.map(({ id, number }) => ({ id, number })),
        activeId,
      }),
    );
  }, [sessions, activeId]);

  const terminalsRef = useRef(new Map<string, TerminalState>());
  const terminalOf = useCallback((id: string): TerminalState => {
    let terminal = terminalsRef.current.get(id);
    if (!terminal) {
      terminal = { term: null, idle: true, interruptTimer: undefined };
      terminalsRef.current.set(id, terminal);
    }
    return terminal;
  }, []);

  useEffect(() => {
    let disposed = false;
    const unlisten = listen<ClaudeEvent>(EVENT_NAME, ({ payload }) => {
      if (disposed) return;
      const id = payload.sessionId;
      window.clearTimeout(terminalsRef.current.get(id)?.interruptTimer);
      dispatch({ type: "run", id, action: { type: "event", event: payload } });
    });
    unlisten.catch((e) => console.error("claude events unavailable", e));
    return () => {
      disposed = true;
      unlisten.then((stop) => stop()).catch(() => {});
    };
  }, []);

  // Read the files at the start, which matters after a reload of the page, and
  // whenever a run has ended.
  const collectedRef = useRef(new Map<string, ClaudeRun | null>());
  useEffect(() => {
    for (const { id, runs } of sessions) {
      const run = runs[runs.length - 1] ?? null;
      if (isRunning(run) || collectedRef.current.get(id) === run) continue;
      collectedRef.current.set(id, run);
      readHtmlOutputs(id)
        .then((files) => {
          const result = run ? resultOf(run, files) : undefined;
          dispatch({ type: "files", id, files, result });
          const path = result?.paths[0];
          if (run?.phase !== "done" || !path) return;
          window.setTimeout(
            () => dispatch({ type: "reveal", id, runId: run.id, path }),
            REVEAL_DELAY_MS,
          );
        })
        .catch((e) => console.error("failed to read html outputs", e));
    }
  }, [sessions]);

  const checkForInterrupt = (id: string, afterInput: boolean) => {
    const terminal = terminalOf(id);
    window.clearTimeout(terminal.interruptTimer);
    terminal.interruptTimer = window.setTimeout(() => {
      if (!terminal.idle) return;
      dispatch({
        type: "run",
        id,
        action: { type: "wentIdle", afterInput, at: Date.now() },
      });
    }, INTERRUPT_GRACE_MS);
  };

  /** Callbacks for the session's <Terminal>. */
  const terminalProps = (session: Session) => ({
    onTerminal: (term: Terminal | null) => {
      terminalOf(session.id).term = term;
    },
    onIdleChange: (idle: boolean) => {
      const terminal = terminalOf(session.id);
      if (idle === terminal.idle) return;
      terminal.idle = idle;
      if (idle) checkForInterrupt(session.id, false);
      else window.clearTimeout(terminal.interruptTimer);
    },
    onInput: (data: string) => {
      const mayDecline = data === "\x1b" || data === "\x03" || data === "\r";
      if (lastRun(session)?.phase === "awaiting" && mayDecline) {
        checkForInterrupt(session.id, true);
      }
    },
  });

  const update = (patch: SessionPatch) =>
    dispatch({ type: "patch", id: active.id, patch });

  /** Sends a message. Returns false when Claude Code is not ready for it. */
  const sendText = (message: string, patch: SessionPatch): boolean => {
    const { id } = active;
    const { term } = terminalOf(id);
    if (!term || !isReadyForInput(term)) return false;

    const text = typeMessage(term, message);
    if (!text) return true;
    const sent = { text, unconfirmed: false };
    dispatch({ type: "patch", id, patch: { ...patch, sent } });
    window.setTimeout(
      () => dispatch({ type: "unconfirmed", id, sent }),
      CONFIRM_TIMEOUT_MS,
    );
    return true;
  };

  const send = () => sendText(active.draft, { draft: "" });

  /** Runs a skill in the active session, and shows it in the chat. */
  const runSkill = (name: string) => sendText(`/${name}`, { tab: "chat" });

  const close = (id: string) => {
    window.clearTimeout(terminalOf(id).interruptTimer);
    terminalsRef.current.delete(id);
    collectedRef.current.delete(id);
    dispatch({ type: "close", id });
    invoke("pty_close", { sessionId: id }).catch((e) =>
      console.error("pty_close failed", e),
    );
  };

  return {
    sessions,
    active,
    add: () => dispatch({ type: "add", session: newSession(sessions) }),
    close,
    activate: (id: string) => dispatch({ type: "activate", id }),
    update,
    send,
    runSkill,
    interrupt: () => terminalOf(active.id).term?.input("\x1b"),
    focusTerminal: () => terminalOf(active.id).term?.focus(),
    terminalProps,
  };
}
