import { useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import { Button, Textarea } from "@sun-asterisk/nova";
import { isRunning } from "../../lib/claudeRun";
import type { ClaudeRun } from "../../lib/claudeRun";
import type { RunResult } from "../../lib/runResults";
import type { PendingMessage } from "../../lib/useChatInput";
import { ChatTurn, UserMessage } from "./ChatTurn";

// How close to the end still counts as following the conversation.
const FOLLOW_DISTANCE_PX = 40;
// Some input methods pass on the Enter that confirmed a conversion as an
// ordinary key press right after the conversion ended.
const IME_CONFIRM_MS = 100;

type Props = {
  runs: ClaudeRun[];
  results: RunResult[];
  // The run whose files are on screen.
  viewedRunId: string | null;
  onViewResult: (runId: string) => void;
  draft: string;
  onDraftChange: (draft: string) => void;
  pending: PendingMessage | null;
  // A message is on its way to Claude Code.
  sending: boolean;
  onSend: () => void;
  onInterrupt: () => void;
  onOpenLibrary: () => void;
};

export function ChatPanel({
  runs,
  results,
  viewedRunId,
  onViewResult,
  draft,
  onDraftChange,
  pending,
  sending,
  onSend,
  onInterrupt,
  onOpenLibrary,
}: Props) {
  const logRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const compositionEndRef = useRef(-Infinity);

  const run = runs[runs.length - 1] ?? null;
  const running = isRunning(run);
  const canSend = !running && !sending && draft.trim() !== "";

  // A new message is always shown, even after scrolling back.
  useEffect(() => {
    followRef.current = true;
  }, [runs.length, pending?.text]);
  useEffect(() => {
    const log = logRef.current;
    if (log && followRef.current) log.scrollTop = log.scrollHeight;
  }, [runs, results, pending]);

  const onKeyDown = (e: KeyboardEvent) => {
    // Enter also confirms an IME conversion; WebKit reports that as key 229.
    if (e.key !== "Enter" || e.shiftKey) return;
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (e.timeStamp - compositionEndRef.current < IME_CONFIRM_MS) return;
    if (canSend) onSend();
  };

  return (
    <section className="library-panel chat-panel" aria-label="チャット">
      <header className="chat-header">
        <h2>Claude Code</h2>
        <Button
          variant="plain"
          className="header-button"
          onClick={onOpenLibrary}
        >
          一覧
        </Button>
      </header>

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
            files={results.find((result) => result.run.id === r.id)?.files}
            viewed={r.id === viewedRunId}
            onViewFiles={() => onViewResult(r.id)}
          />
        ))}
        {pending && (
          <>
            <UserMessage text={pending.text} />
            <p className="chat-note">
              {pending.unconfirmed
                ? "Claude の応答を確認できません。右上の「ターミナル」で状態を確認してください。"
                : "送信中…"}
            </p>
          </>
        )}
      </div>

      <div className="chat-composer">
        <Textarea
          className="chat-input"
          aria-label="Claude Code へのメッセージ"
          placeholder="メッセージを入力（Shift+Enter で改行）"
          rows={3}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={onKeyDown}
          onCompositionEnd={(e) => {
            compositionEndRef.current = e.timeStamp;
          }}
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
    </section>
  );
}
