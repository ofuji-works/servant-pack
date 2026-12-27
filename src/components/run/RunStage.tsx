import type { ClaudeRun, RunPhase } from "../../lib/claudeRun";
import type { HtmlOutput } from "../../lib/runResults";
import statusDot from "../../assets/skillroom/run-status.svg";
import stepDot from "../../assets/skillroom/run-step.svg";
import { RunOutput } from "./RunOutput";
import { RUN_TITLES } from "./labels";

const DESCRIPTIONS: Record<Exclude<RunPhase, "done">, string> = {
  thinking: "命令を確認し、成果物を作る準備をしています。",
  awaiting: "Claude が確認を求めています。ターミナルで回答してください。",
  failed: "Claude Code がエラーで停止しました。",
  cancelled: "この命令は最後まで実行されていません。",
};

type Props = {
  run: ClaudeRun;
  files: HtmlOutput[];
};

export function RunStage({ run, files }: Props) {
  if (run.phase === "done") {
    // The chat shows the reply, so without files there is nothing to add.
    if (files.length === 0) return null;
    return (
      <div className="run-stage">
        <RunOutput key={run.id} files={files} />
      </div>
    );
  }

  return (
    <div className="run-stage">
      <header className="run-heading">
        <div>
          <p className="run-phase">RUN PHASE 01 / INPUT</p>
          <h2>{RUN_TITLES[run.phase]}</h2>
          <p className="run-description">{DESCRIPTIONS[run.phase]}</p>
        </div>
        <span className="run-status">
          <img src={statusDot} alt="" />
          {RUN_TITLES[run.phase]}
        </span>
      </header>
      <Progress run={run} />
    </div>
  );
}

function Progress({ run }: { run: ClaudeRun }) {
  const current = run.activities.filter((a) => a.current).pop();
  const [title, note] = progressText(run, current?.label);

  return (
    <div className="run-glass">
      <div className="run-message">
        <span className="run-current-step">
          <img src={stepDot} alt="" />
          Claude Code
        </span>
        <p className="run-message-title">{title}</p>
        <p className="run-message-note">{note}</p>
      </div>
    </div>
  );
}

function progressText(
  run: ClaudeRun,
  activity: string | undefined,
): [title: string, note: string] {
  switch (run.phase) {
    case "awaiting":
      return [
        "回答を待っています",
        "右上の「ターミナル」を開いて回答してください。",
      ];
    case "failed":
      return [
        "実行できませんでした",
        run.error ?? run.reply ?? "詳細はターミナルで確認できます。",
      ];
    case "cancelled":
      return [
        "命令を中断しました",
        "ターミナルから、もう一度命令できます。",
      ];
    default:
      return [
        activity ? `${activity}中` : "命令を処理中",
        "成果物は、返信が届き次第ここに表示されます。",
      ];
  }
}
