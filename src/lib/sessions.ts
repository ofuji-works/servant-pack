import { useCallback, useEffect, useReducer, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Terminal } from "@xterm/xterm";
import { isReadyForInput, typeMessage } from "./chatInput";
import type { SentMessage } from "./chatInput";
import { reduceRuns } from "./claudeRun";
import type { ClaudeEvent, ClaudeRun, RunAction } from "./claudeRun";
import { addResult, isOutputOf, readHtmlOutputs } from "./runResults";
import type { RunResult } from "./runResults";

export type SessionTab = "workflows" | "skills" | "chat";

/** One Claude Code with its own terminal and conversation. */
export type Session = {
  id: string;
  // Shown to the user; a closed session's number is used again.
  number: number;
  // Holds the terminal, which moves between the views.
  host: HTMLElement;
  runs: ClaudeRun[];
  results: RunResult[];
  // The earlier run whose files are shown instead of the latest one's.
  viewedRunId: string | null;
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
  Pick<Session, "viewedRunId" | "tab" | "terminalOpen" | "draft" | "sent">
>;

type Action =
  | { type: "add"; session: Session }
  | { type: "close"; id: string }
  | { type: "activate"; id: string }
  | { type: "patch"; id: string; patch: SessionPatch }
  | { type: "run"; id: string; action: RunAction }
  | { type: "result"; id: string; result: RunResult }
  | { type: "unconfirmed"; id: string; sent: SentMessage };

/** Has the same limit as src-tauri/src/handler/command/core/pty.rs. */
export const MAX_SESSIONS = 5;

const EVENT_NAME = "claude:hook";
const STORAGE_KEY = "sessions";
const CONFIRM_TIMEOUT_MS = 8000;
// Claude Code reports a finished turn through a hook at about the same time as
// it goes idle. Going idle without one means that the turn was interrupted.
const INTERRUPT_GRACE_MS = 1500;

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
    results: [],
    viewedRunId: null,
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
  // Unique, so that late events of a closed session cannot reach a new one.
  return createSession(`s${Date.now().toString(36)}`, number);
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
    next.viewedRunId = null;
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

    case "result":
      return updateSession(state, action.id, (s) => ({
        ...s,
        results: addResult(s.results, action.result),
      }));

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

  const sessionsRef = useRef(sessions);
  useEffect(() => {
    sessionsRef.current = sessions;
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

  // Collect the files of runs that have just finished.
  const collectedRef = useRef(new WeakSet<ClaudeRun>());
  useEffect(() => {
    for (const session of sessions) {
      const run = lastRun(session);
      if (run?.phase !== "done" || collectedRef.current.has(run)) continue;
      collectedRef.current.add(run);
      readHtmlOutputs(run)
        .catch((e) => {
          console.error("failed to read html outputs", e);
          return [];
        })
        .then((files) => {
          const others = sessionsRef.current
            .filter((s) => s.id !== session.id)
            .flatMap((s) => s.runs);
          const own = files.filter((f) => isOutputOf(f, run, others));
          dispatch({
            type: "result",
            id: session.id,
            result: { run, files: own },
          });
        });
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

  /** Sends the draft. Returns false when Claude Code is not ready for it. */
  const send = (): boolean => {
    const { id, draft } = active;
    const { term } = terminalOf(id);
    if (!term || !isReadyForInput(term)) return false;

    const text = typeMessage(term, draft);
    if (!text) return true;
    const sent = { text, unconfirmed: false };
    dispatch({ type: "patch", id, patch: { draft: "", sent } });
    window.setTimeout(
      () => dispatch({ type: "unconfirmed", id, sent }),
      CONFIRM_TIMEOUT_MS,
    );
    return true;
  };

  const close = (id: string) => {
    window.clearTimeout(terminalOf(id).interruptTimer);
    terminalsRef.current.delete(id);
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
    interrupt: () => terminalOf(active.id).term?.input("\x1b"),
    focusTerminal: () => terminalOf(active.id).term?.focus(),
    terminalProps,
  };
}
