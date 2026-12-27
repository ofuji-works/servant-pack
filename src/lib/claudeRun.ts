/** Mirrors `ClaudeEvent` in src-tauri/src/core/claude_events.rs. */
export type ClaudeEvent = {
  sessionId: string;
  atMs: number;
  name: string;
  promptId: string | null;
  prompt: string | null;
  toolName: string | null;
  toolUseId: string | null;
  filePath: string | null;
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
  filePath: string | null;
  at: number;
  // Set once a tool has finished.
  endAt: number | null;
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

// Every run of one session, oldest first. Only the last one can change.
type State = ClaudeRun[];

export type RunAction =
  | { type: "event"; event: ClaudeEvent }
  | { type: "interrupted"; at: number }
  // Claude Code went idle without reporting a result.
  | { type: "wentIdle"; afterInput: boolean; at: number };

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

export function isRunning(run: ClaudeRun | null | undefined): boolean {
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
    {
      id: `${run.activities.length}`,
      label,
      detail: null,
      filePath: null,
      at,
      endAt: null,
      current,
    },
  ];
}

function startRun(runs: State, event: ClaudeEvent): State {
  const at = event.atMs;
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

function applyEvent(run: ClaudeRun, event: ClaudeEvent): ClaudeRun {
  const at = event.atMs;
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
            filePath: event.filePath,
            at,
            endAt: null,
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
          a.id === event.toolUseId ? { ...a, current: false, endAt: at } : a,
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

export function reduceRuns(runs: State, action: RunAction): State {
  const run = runs[runs.length - 1] ?? null;

  switch (action.type) {
    case "wentIdle":
      // It is also idle while waiting for an answer, so there only the user's
      // own input can have ended the run.
      return run?.phase === "awaiting" && !action.afterInput
        ? runs
        : reduceRuns(runs, { type: "interrupted", at: action.at });

    case "interrupted":
      return run && isRunning(run)
        ? replaceLast(runs, {
            ...run,
            phase: "cancelled",
            activities: append(run, "中断", action.at),
          })
        : runs;

    case "event": {
      const { event } = action;
      if (event.name === "UserPromptSubmit") return startRun(runs, event);
      if (event.name === "SessionEnd") {
        return reduceRuns(runs, { type: "interrupted", at: event.atMs });
      }
      if (run && (!event.promptId || event.promptId === run.id)) {
        return replaceLast(runs, applyEvent(run, event));
      }
      // A late event must not reopen an earlier run.
      if (runs.some((r) => r.id === event.promptId)) return runs;
      // Some turns, such as skills run as a command, may skip UserPromptSubmit.
      const started = startRun(runs, event);
      return replaceLast(
        started,
        applyEvent(started[started.length - 1], event),
      );
    }
  }
}
