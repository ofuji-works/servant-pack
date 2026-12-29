import { useCallback, useEffect, useReducer, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Terminal } from "@xterm/xterm";
import { isReadyForInput, typeMessage } from "./chatInput";
import type { SentMessage } from "./chatInput";
import { isRunning, reduceRuns } from "./claudeRun";
import type { Answer, AnswerDraft } from "./claudeRequest";
import type { ClaudeEvent, ClaudeRun, RunAction } from "./claudeRun";
import { mergeFiles, readHtmlOutputs, resultOf } from "./runResults";
import { endExecutions, followRun, isActive } from "./workflowExecution";
import type { WorkflowExecution } from "./workflowExecution";
import { stepCommand } from "./workflows";
import type { Workflow } from "./workflows";
import type { HtmlOutput, RunResult } from "./runResults";

const MAX_EXECUTIONS = 5;
// How often and how long to look whether the next step can be sent.
const NEXT_STEP_INTERVAL_MS = 300;
const NEXT_STEP_TIMEOUT_MS = 15000;

export type SessionTab = "workflows" | "skills" | "chat";

/** One Claude Code with its own terminal and conversation. */
export type Session = {
  // A timestamp, which also names its directory in ~/.servantpack/sessions.
  id: string;
  // Shown to the user; a closed session's number is used again.
  number: number;
  // Holds the terminal, which moves between the views.
  host: HTMLElement;
  // Where it works, unless that is the app's own directory.
  directory: string | null;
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
  answerDraft: AnswerDraft | null;
  sent: SentMessage | null;
  // Something happened while another session was open.
  unread: boolean;
};

type State = {
  // Never empty, in the order of their numbers.
  sessions: Session[];
  activeId: string;
  // The latest workflows started since the app was opened, newest first.
  executions: WorkflowExecution[];
};

type SessionPatch = Partial<
  Pick<
    Session,
    | "directory"
    | "openFile"
    | "tab"
    | "terminalOpen"
    | "draft"
    | "answerDraft"
    | "sent"
  >
>;

type Action =
  | { type: "add"; session: Session }
  | { type: "close"; id: string }
  | { type: "replace"; id: string; session: Session }
  | { type: "activate"; id: string }
  | { type: "patch"; id: string; patch: SessionPatch }
  | { type: "run"; id: string; action: RunAction }
  | { type: "askInTerminal"; id: string }
  | { type: "files"; id: string; files: HtmlOutput[]; result?: RunResult }
  | { type: "reveal"; id: string; runId: string; path: string }
  | { type: "unconfirmed"; id: string; sent: SentMessage }
  | { type: "execute"; execution: WorkflowExecution }
  | { type: "stepSent"; executionId: string }
  | { type: "giveUp"; id: string };

/** Has the same limit as src-tauri/src/handler/command/core/pty.rs. */
export const MAX_SESSIONS = 5;

const EVENT_NAME = "claude:hook";
const STORAGE_KEY = "sessions";
const CONFIRM_TIMEOUT_MS = 8000;
// Claude Code reports a finished turn through a hook at about the same time as
// it goes idle. Going idle without one means that the turn was interrupted.
const INTERRUPT_GRACE_MS = 1500;
// A request that was closed without an answer is over by then, unless Claude
// Code goes on asking in the terminal.
const REQUEST_CLOSED_GRACE_MS = 2500;
// Claude Code works on after an answer in the terminal, unless it asks again.
const RESUME_DELAY_MS = 300;
// Lets the color of a finished run be seen before its file covers it.
const REVEAL_DELAY_MS = 1400;

export function lastRun(session: Session): ClaudeRun | null {
  return session.runs[session.runs.length - 1] ?? null;
}

/** Whether only the terminal can take the answer that Claude waits for. */
export function isAskingInTerminal(run: ClaudeRun | null): boolean {
  return run?.phase === "awaiting" && run.requests.length === 0;
}

function createSession(id: string, number: number): Session {
  const host = document.createElement("div");
  host.className = "terminal-host";
  return {
    id,
    number,
    host,
    directory: null,
    runs: [],
    files: [],
    results: [],
    openFile: null,
    tab: "workflows",
    terminalOpen: false,
    draft: "",
    answerDraft: null,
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
      return { sessions, activeId: saved.activeId, executions: [] };
    }
  } catch {
    // Nothing saved yet.
  }
  const session = newSession([]);
  return { sessions: [session], activeId: session.id, executions: [] };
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
    if (isAskingInTerminal(run)) next.terminalOpen = true;
    next.unread = !active && run.phase !== "thinking";
  }
  // Show what to answer.
  if (run.requests.length > (before?.requests.length ?? 0)) next.tab = "chat";
  return next;
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "add":
      return state.sessions.length >= MAX_SESSIONS
        ? state
        : {
            ...state,
            sessions: [...state.sessions, action.session].sort(
              (a, b) => a.number - b.number,
            ),
            activeId: action.session.id,
          };

    case "close": {
      const index = state.sessions.findIndex((s) => s.id === action.id);
      if (index < 0 || state.sessions.length === 1) return state;
      const sessions = state.sessions.filter((s) => s.id !== action.id);
      const executions = endExecutions(
        state.executions,
        action.id,
        "cancelled",
      );
      if (state.activeId !== action.id) {
        return { ...state, sessions, executions };
      }
      const neighbor = sessions[Math.min(index, sessions.length - 1)];
      return reduce(
        { sessions, activeId: neighbor.id, executions },
        { type: "activate", id: neighbor.id },
      );
    }

    case "replace":
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === action.id
            ? { ...action.session, tab: s.tab, draft: s.draft }
            : s,
        ),
        activeId:
          state.activeId === action.id ? action.session.id : state.activeId,
      };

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

    case "run": {
      const next = updateSession(state, action.id, (s) =>
        applyRunAction(s, action.action, s.id === state.activeId),
      );
      const runIn = ({ sessions }: State) => {
        const session = sessions.find((s) => s.id === action.id);
        return session ? lastRun(session) : null;
      };
      return {
        ...next,
        executions: followRun(
          state.executions,
          action.id,
          runIn(state),
          runIn(next),
        ),
      };
    }

    case "askInTerminal":
      return updateSession(state, action.id, (s) =>
        isAskingInTerminal(lastRun(s)) ? { ...s, terminalOpen: true } : s,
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

    case "unconfirmed": {
      const session = state.sessions.find((s) => s.id === action.id);
      if (session?.sent !== action.sent) return state;
      return {
        ...updateSession(state, action.id, (s) => ({
          ...s,
          sent: { ...action.sent, unconfirmed: true },
        })),
        executions: endExecutions(state.executions, action.id, "failed"),
      };
    }

    case "execute":
      return {
        ...state,
        executions: [action.execution, ...state.executions].slice(
          0,
          MAX_EXECUTIONS,
        ),
      };

    case "giveUp":
      return {
        ...state,
        executions: endExecutions(state.executions, action.id, "failed"),
      };

    case "stepSent":
      return {
        ...state,
        executions: state.executions.map((e) =>
          e.id === action.executionId ? { ...e, waiting: false } : e,
        ),
      };
  }
}

/** What is known about a session's terminal outside of rendering. */
type TerminalState = {
  term: Terminal | null;
  // Whether Claude Code has been idle once. Until then it may be asking whether
  // the user trusts the directory, which a message must not answer.
  started: boolean;
  idle: boolean;
  interruptTimer: number | undefined;
};

/** Runs several Claude Code sessions side by side. */
export function useSessions() {
  const [state, dispatch] = useReducer(reduce, null, restoreState);
  const { sessions, activeId, executions } = state;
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
      terminal = {
        term: null,
        started: false,
        idle: true,
        interruptTimer: undefined,
      };
      terminalsRef.current.set(id, terminal);
    }
    return terminal;
  }, []);

  useEffect(() => {
    let disposed = false;
    const unlisten = listen<ClaudeEvent>(EVENT_NAME, ({ payload }) => {
      if (disposed) return;
      const id = payload.sessionId;
      dispatch({ type: "run", id, action: { type: "event", event: payload } });
      if (payload.name === "RequestClosed") {
        window.setTimeout(
          () => dispatch({ type: "askInTerminal", id }),
          REQUEST_CLOSED_GRACE_MS,
        );
      } else window.clearTimeout(terminalsRef.current.get(id)?.interruptTimer);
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

  /** Notices an answer in the terminal, which no hook reports at once. */
  const checkForResume = (id: string, run: ClaudeRun | null) => {
    if (run?.phase !== "awaiting") return;
    const requestIds = run.requests.map((r) => r.id);
    window.setTimeout(() => {
      if (terminalOf(id).idle) return;
      dispatch({ type: "run", id, action: { type: "resumed", requestIds } });
      for (const requestId of requestIds) {
        invoke("claude_answer", { requestId, decision: null }).catch((e) =>
          console.error("claude_answer failed", e),
        );
      }
    }, RESUME_DELAY_MS);
  };

  /** Callbacks for the session's <Terminal>. */
  const terminalProps = (session: Session) => ({
    onTerminal: (term: Terminal | null) => {
      terminalOf(session.id).term = term;
    },
    onIdleChange: (idle: boolean) => {
      const terminal = terminalOf(session.id);
      if (idle) terminal.started = true;
      if (idle === terminal.idle) return;
      terminal.idle = idle;
      if (idle) checkForInterrupt(session.id, false);
      else {
        window.clearTimeout(terminal.interruptTimer);
        checkForResume(session.id, lastRun(session));
      }
    },
    onInput: (data: string) => {
      const mayDecline = data === "\x1b" || data === "\x03" || data === "\r";
      if (lastRun(session)?.phase === "awaiting" && mayDecline) {
        checkForInterrupt(session.id, true);
      }
    },
    onOpened: (directory: string | null) =>
      dispatch({ type: "patch", id: session.id, patch: { directory } }),
  });

  const update = (patch: SessionPatch) =>
    dispatch({ type: "patch", id: active.id, patch });

  /** Sends a message. Returns false when Claude Code is not ready for it. */
  const sendTo = (
    id: string,
    message: string,
    patch: SessionPatch,
  ): boolean => {
    const { term, started } = terminalOf(id);
    if (!term || !started || !isReadyForInput(term)) return false;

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

  /** Answers a request of the active session. */
  const answer = async (
    requestId: number,
    { decision, label, detail }: Answer,
  ) => {
    const { id } = active;
    const accepted = await invoke<boolean>("claude_answer", {
      requestId,
      decision,
    });
    // Otherwise the terminal was faster, and an event tells about it.
    if (!accepted) return;
    window.clearTimeout(terminalOf(id).interruptTimer);
    dispatch({
      type: "run",
      id,
      action: { type: "answered", requestId, label, detail, at: Date.now() },
    });
  };

  const interrupt = () => {
    terminalOf(active.id).term?.input("\x1b");
    // Declining the only question ends the run without any event.
    if (lastRun(active)?.requests.length === 1) {
      dispatch({
        type: "run",
        id: active.id,
        action: { type: "interrupted", at: Date.now() },
      });
    }
  };

  const send = () => sendTo(active.id, active.draft, { draft: "" });

  /** Runs a skill in the active session, and shows it in the chat. */
  const runSkill = (name: string) =>
    sendTo(active.id, `/${name}`, { tab: "chat" });

  /** Runs the skills of a workflow one after another in the active session. */
  const runWorkflow = (workflow: Workflow): boolean => {
    const patch: SessionPatch = { tab: "chat", openFile: null };
    if (!sendTo(active.id, stepCommand(workflow.steps[0]), patch)) return false;
    dispatch({
      type: "execute",
      execution: {
        id: crypto.randomUUID(),
        workflow,
        sessionId: active.id,
        startedAt: Date.now(),
        step: 0,
        waiting: false,
        status: "running",
      },
    });
    return true;
  };

  // Claude Code reports a finished run slightly before it takes new input.
  const sendNextStep = (execution: WorkflowExecution): boolean => {
    const { id, sessionId, workflow, step } = execution;
    const command = stepCommand(workflow.steps[step]);
    if (!terminalOf(sessionId).idle || !sendTo(sessionId, command, {})) {
      return false;
    }
    dispatch({ type: "stepSent", executionId: id });
    return true;
  };
  const sendNextStepRef = useRef(sendNextStep);
  useEffect(() => {
    sendNextStepRef.current = sendNextStep;
  });
  useEffect(() => {
    const timers = executions
      .filter((e) => e.waiting && isActive(e))
      .map((execution) => {
        const giveUpAt = Date.now() + NEXT_STEP_TIMEOUT_MS;
        const timer = window.setInterval(() => {
          if (sendNextStepRef.current(execution)) window.clearInterval(timer);
          else if (Date.now() > giveUpAt) {
            dispatch({ type: "giveUp", id: execution.sessionId });
          }
        }, NEXT_STEP_INTERVAL_MS);
        return timer;
      });
    return () => timers.forEach((timer) => window.clearInterval(timer));
  }, [executions]);

  const endTerminal = (id: string) => {
    window.clearTimeout(terminalOf(id).interruptTimer);
    terminalsRef.current.delete(id);
    collectedRef.current.delete(id);
    return invoke("pty_close", { sessionId: id }).catch((e) =>
      console.error("pty_close failed", e),
    );
  };

  const close = (id: string) => {
    dispatch({ type: "close", id });
    void endTerminal(id);
  };

  /** Starts the sessions again in which nothing has been said yet. */
  const restartUnused = () => {
    sessions
      .filter((s) => s.runs.length === 0 && s.sent === null)
      .forEach(async ({ id, number }, index) => {
        // The backend counts the old one until it is closed.
        await endTerminal(id);
        const session = createSession(`${Date.now() + index}`, number);
        dispatch({ type: "replace", id, session });
      });
  };

  return {
    sessions,
    active,
    add: () => dispatch({ type: "add", session: newSession(sessions) }),
    close,
    restartUnused,
    activate: (id: string) => dispatch({ type: "activate", id }),
    update,
    send,
    runSkill,
    runWorkflow,
    executions,
    answer,
    interrupt,
    focusTerminal: () => terminalOf(active.id).term?.focus(),
    terminalProps,
  };
}
