import { Button } from "@sun-asterisk/nova";
import type { ClaudeRun } from "../../lib/claudeRun";
import type { HtmlOutput } from "../../lib/runResults";
import doneDot from "../../assets/skillroom/activity-done.svg";
import currentDot from "../../assets/skillroom/activity-current.svg";
import windowIcon from "../../assets/skillroom/window.svg";
import { Markdown } from "../Markdown";

const MAX_ACTIVITIES = 4;

type Props = {
  run: ClaudeRun;
  files?: HtmlOutput[];
  viewed: boolean;
  onViewFiles: () => void;
};

/** A message to Claude Code together with what came back. */
export function ChatTurn({ run, files = [], viewed, onViewFiles }: Props) {
  return (
    <>
      {run.prompt && <UserMessage text={run.prompt} />}
      <div className="chat-reply">
        <Answer run={run} />
        {files.length > 0 && (
          <Button
            variant="plain"
            className="chat-files"
            aria-pressed={viewed}
            onClick={onViewFiles}
          >
            <img src={windowIcon} alt="" />
            <span>{files.map((f) => f.name).join("、")}</span>
          </Button>
        )}
      </div>
    </>
  );
}

export function UserMessage({ text }: { text: string }) {
  return <p className="chat-user">{text}</p>;
}

function Answer({ run }: { run: ClaudeRun }) {
  switch (run.phase) {
    case "thinking":
      return <Activities run={run} />;
    case "awaiting":
      return (
        <>
          <Activities run={run} />
          <p className="chat-note">
            Claude が確認を求めています。ターミナルで回答してください。
          </p>
        </>
      );
    case "done":
      return run.reply?.trim() ? (
        <Markdown>{run.reply}</Markdown>
      ) : (
        <p className="chat-note">返信の本文はありません。</p>
      );
    case "failed":
      return (
        <p className="chat-note">
          エラーで停止しました。
          {run.error ?? run.reply ?? "詳細はターミナルで確認できます。"}
        </p>
      );
    case "cancelled":
      return <p className="chat-note">中断しました。</p>;
  }
}

function Activities({ run }: { run: ClaudeRun }) {
  return (
    <ul className="chat-activities">
      {run.activities.slice(-MAX_ACTIVITIES).map((activity) => (
        <li key={activity.id} data-current={activity.current || undefined}>
          <img src={activity.current ? currentDot : doneDot} alt="" />
          <span title={activity.detail ?? undefined}>
            {activity.label}
            {activity.detail && `：${activity.detail}`}
          </span>
        </li>
      ))}
    </ul>
  );
}
