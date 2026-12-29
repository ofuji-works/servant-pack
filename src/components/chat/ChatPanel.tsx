import { useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import { Button, Textarea } from "@sun-asterisk/nova";
import { isRunning } from "../../lib/claudeRun";
import type { Answer, AnswerDraft } from "../../lib/claudeRequest";
import type { ClaudeRun } from "../../lib/claudeRun";
import type { HtmlOutput, RunResult } from "../../lib/runResults";
import type { SentMessage } from "../../lib/chatInput";
import { ChatTurn, UserMessage } from "./ChatTurn";
import { RequestCard } from "./RequestCard";

// How close to the end still counts as following the conversation.
const FOLLOW_DISTANCE_PX = 40;

type Props = {
  runs: ClaudeRun[];
  files: HtmlOutput[];
  results: RunResult[];
  // The path of the file on screen.
  openFile: string | null;
  onOpenFile: (path: string) => void;
  draft: string;
  onDraftChange: (draft: string) => void;
  // A message that Claude Code has not taken up yet.
  pending: SentMessage | null;
  onSend: () => void;
  answerDraft: AnswerDraft | null;
  onAnswerDraftChange: (draft: AnswerDraft) => void;
  onAnswer: (requestId: number, answer: Answer) => void;
  onInterrupt: () => void;
};

export function ChatPanel({
  runs,
  files,
  results,
  openFile,
  onOpenFile,
  draft,
  onDraftChange,
  pending,
  onSend,
  answerDraft,
  onAnswerDraftChange,
  onAnswer,
  onInterrupt,
}: Props) {
  const logRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);

  const run = runs[runs.length - 1] ?? null;
  const running = isRunning(run);
  const request = run?.requests[0];
  const sending = pending !== null && !pending.unconfirmed;
  const canSend = !running && !sending && draft.trim() !== "";

  const filesOf = ({ id }: ClaudeRun) => {
    const paths = results.find((result) => result.runId === id)?.paths ?? [];
    return files.filter((f) => paths.includes(f.path));
  };

  // A new message is always shown, even after scrolling back.
  useEffect(() => {
    followRef.current = true;
  }, [runs.length, pending?.text]);
  useEffect(() => {
    const log = logRef.current;
    if (log && followRef.current) log.scrollTop = log.scrollHeight;
  }, [runs, results, pending]);

  // Enter alone only breaks the line, so nothing is sent by accident.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    if (e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (canSend) onSend();
  };

  return (
    <>
      <div
        className="chat-log"
        role="log"
        aria-label="やりとり"
        tabIndex={0}
        ref={logRef}
        onScroll={({ currentTarget: log }) => {
          followRef.current =
            log.scrollHeight - log.scrollTop - log.clientHeight <
            FOLLOW_DISTANCE_PX;
        }}
      >
        {runs.length === 0 && !pending && (
          <p className="chat-empty">
            Claude Code に頼みたいことを入力してください。
          </p>
        )}
        {runs.map((r) => (
          <ChatTurn
            key={r.id}
            run={r}
            files={filesOf(r)}
            openFile={openFile}
            onOpenFile={onOpenFile}
          />
        ))}
        {pending && (
          <>
            <UserMessage text={pending.text} />
            <p className="chat-note">
              {pending.unconfirmed
                ? "Claude の応答を確認できません。上の「ターミナル」で状態を確認してください。"
                : "送信中…"}
            </p>
          </>
        )}
      </div>

      {run && request && (
        <RequestCard
          key={request.id}
          request={request}
          waiting={run.requests.length - 1}
          draft={answerDraft}
          onDraftChange={onAnswerDraftChange}
          onAnswer={(answer) => onAnswer(request.id, answer)}
          onInterrupt={onInterrupt}
        />
      )}

      {/* Keeps what was typed while a request takes its place. */}
      <div className="chat-composer" hidden={request !== undefined}>
        <Textarea
          className="chat-input"
          aria-label="Claude Code へのメッセージ"
          placeholder="メッセージを入力（Ctrl+Enter で送信）"
          rows={3}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {running ? (
          <Button
            variant="secondary"
            className="chat-action"
            onClick={onInterrupt}
          >
            中断
          </Button>
        ) : (
          <Button
            variant="primary"
            className="chat-action"
            disabled={!canSend}
            onClick={onSend}
          >
            送信
          </Button>
        )}
      </div>
    </>
  );
}
