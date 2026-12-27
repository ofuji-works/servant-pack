import { useCallback, useEffect, useReducer, useRef } from "react";
import { listen } from "@tauri-apps/api/event";

/** Mirrors `ClaudeEvent` in src-tauri/src/core/claude_events.rs. */
export type ClaudeEvent = {
  name: string;
  promptId: string | null;
  prompt: string | null;
  toolName: string | null;
  toolUseId: string | null;
  detail: string | null;
  reply: string | null;
  error: string | null;
};

export type RunPhase =
  | "thinking"
  // Claude asked for a permission or an answer in the terminal.
  | "awaiting"
  | "done"
  | "failed"
  | "cancelled";

export type RunActivity = {
  id: string;
  label: string;
  detail: string | null;
  at: number;
  current: boolean;
};

export type ClaudeRun = {
  id: string;
  number: number;
  startedAt: number;
  prompt: string | null;
  phase: RunPhase;
  reply: string | null;
  error: string | null;
  activities: RunActivity[];
};

// Every run since the app started, oldest first. Only the last one can change.
type State = ClaudeRun[];

type Action =
  | { type: "event"; event: ClaudeEvent; at: number }
  | { type: "interrupted"; at: number }
  // Claude Code went idle without reporting a result.
  | { type: "wentIdle"; afterInput: boolean; at: number };

const EVENT_NAME = "claude:hook";
// Claude Code reports a finished turn through a hook at about the same time as
// it goes idle. Going idle without one means that the turn was interrupted.
const INTERRUPT_GRACE_MS = 1500;

const TOOL_LABELS: Record<string, string> = {
  Bash: "コマンドを実行",
  Read: "ファイルを読み込み",
  Write: "ファイルを作成",
  Edit: "ファイルを編集",
  NotebookEdit: "ノートブックを編集",
  Glob: "ファイルを検索",
  Grep: "ファイル内を検索",
  WebFetch: "Webページを取得",
  WebSearch: "Webを検索",
  Agent: "サブエージェントに依頼",
  Task: "サブエージェントに依頼",
  Skill: "スキルを使用",
  AskUserQuestion: "質問への回答を待機",
};

export function isRunning(run: ClaudeRun | null): boolean {
  return run?.phase === "thinking" || run?.phase === "awaiting";
}

function toolLabel(name: string | null): string {
  if (!name) return "ツールを使用";
  return TOOL_LABELS[name] ?? `${name} を使用`;
}

function settle(activities: RunActivity[]): RunActivity[] {
  return activities.map((a) => (a.current ? { ...a, current: false } : a));
}

function append(
  run: ClaudeRun,
  label: string,
  at: number,
  current = false,
): RunActivity[] {
  return [
    ...settle(run.activities),
    { id: `${run.activities.length}`, label, detail: null, at, current },
  ];
}

function startRun(runs: State, event: ClaudeEvent, at: number): State {
  const number = runs.length + 1;
  const run: ClaudeRun = {
    id: event.promptId ?? `run-${number}`,
    number,
    startedAt: at,
    prompt: event.prompt,
    phase: "thinking",
    reply: null,
    error: null,
    activities: [],
  };
  return [...runs, { ...run, activities: append(run, "命令を受け付け", at) }];
}

function applyEvent(run: ClaudeRun, event: ClaudeEvent, at: number): ClaudeRun {
  switch (event.name) {
    case "PreToolUse":
      return {
        ...run,
        phase: "thinking",
        activities: [
          ...run.activities,
          {
            id: event.toolUseId ?? `${run.activities.length}`,
            label: toolLabel(event.toolName),
            detail: event.detail,
            at,
            current: true,
          },
        ],
      };
    case "PostToolUse":
    case "PostToolUseFailure":
      return {
        ...run,
        phase: "thinking",
        activities: run.activities.map((a) =>
          a.id === event.toolUseId ? { ...a, current: false } : a,
        ),
      };
    case "PermissionRequest":
      return { ...run, phase: "awaiting" };
    case "Stop":
      return {
        ...run,
        phase: "done",
        reply: event.reply,
        activities: append(run, "返信を受信", at),
      };
    case "StopFailure":
      return {
        ...run,
        phase: "failed",
        reply: event.reply,
        error: event.error,
        activities: append(run, "エラーで停止", at),
      };
    default:
      return run;
  }
}

function replaceLast(runs: State, run: ClaudeRun): State {
  return [...runs.slice(0, -1), run];
}

export function reduce(runs: State, action: Action): State {
  const run = runs[runs.length - 1] ?? null;

  switch (action.type) {
    case "wentIdle":
      // It is also idle while waiting for an answer, so there only the user's
      // own input can have ended the run.
      return run?.phase === "awaiting" && !action.afterInput
        ? runs
        : reduce(runs, { type: "interrupted", at: action.at });

    case "interrupted":
      return run && isRunning(run)
        ? replaceLast(runs, {
            ...run,
            phase: "cancelled",
            activities: append(run, "中断", action.at),
          })
        : runs;

    case "event": {
      const { event, at } = action;
      if (event.name === "UserPromptSubmit") return startRun(runs, event, at);
      if (event.name === "SessionEnd") {
        return reduce(runs, { type: "interrupted", at });
      }
      if (run && (!event.promptId || event.promptId === run.id)) {
        return replaceLast(runs, applyEvent(run, event, at));
      }
      // A late event must not reopen an earlier run.
      if (runs.some((r) => r.id === event.promptId)) return runs;
      // Some turns, such as skills run as a command, may skip UserPromptSubmit.
      const started = startRun(runs, event, at);
      return replaceLast(
        started,
        applyEvent(started[started.length - 1], event, at),
      );
    }
  }
}

/** Follows what Claude Code is doing in the app's terminal. */
export function useClaudeRun() {
  const [runs, dispatch] = useReducer(reduce, []);
  const run = runs[runs.length - 1] ?? null;
  const idleRef = useRef(true);
  const timerRef = useRef<number | undefined>(undefined);

  const cancelCheck = useCallback(() => {
    window.clearTimeout(timerRef.current);
  }, []);

  const checkForInterrupt = useCallback((afterInput: boolean) => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (idleRef.current) {
        dispatch({ type: "wentIdle", afterInput, at: Date.now() });
      }
    }, INTERRUPT_GRACE_MS);
  }, []);

  useEffect(() => {
    let disposed = false;
    const unlisten = listen<ClaudeEvent>(EVENT_NAME, ({ payload }) => {
      if (disposed) return;
      cancelCheck();
      dispatch({ type: "event", event: payload, at: Date.now() });
    });
    unlisten.catch((e) => console.error("claude events unavailable", e));
    return () => {
      disposed = true;
      cancelCheck();
      unlisten.then((stop) => stop()).catch(() => {});
    };
  }, [cancelCheck]);

  const onIdleChange = useCallback(
    (idle: boolean) => {
      if (idle === idleRef.current) return;
      idleRef.current = idle;
      if (idle) checkForInterrupt(false);
      else cancelCheck();
    },
    [cancelCheck, checkForInterrupt],
  );

  const awaiting = run?.phase === "awaiting";
  const onInput = useCallback(
    (data: string) => {
      const mayDecline = data === "\x1b" || data === "\x03" || data === "\r";
      if (awaiting && mayDecline) checkForInterrupt(true);
    },
    [awaiting, checkForInterrupt],
  );

  return { runs, run, onIdleChange, onInput };
}
