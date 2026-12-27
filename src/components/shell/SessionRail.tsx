import { useState } from "react";
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@sun-asterisk/nova";
import { isRunning } from "../../lib/claudeRun";
import { MAX_SESSIONS, lastRun } from "../../lib/sessions";
import type { Session } from "../../lib/sessions";
import { RUN_TITLES } from "../run/labels";
import terminalIcon from "../../assets/skillroom/terminal.svg";

type Props = {
  sessions: Session[];
  activeId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
};

/** The open sessions, with what each of them is doing. */
export function SessionRail({
  sessions,
  activeId,
  onSelect,
  onAdd,
  onClose,
}: Props) {
  const [closing, setClosing] = useState<Session | null>(null);
  const full = sessions.length >= MAX_SESSIONS;

  const requestClose = (session: Session) => {
    // An unused session has nothing to lose.
    if (session.runs.length === 0) onClose(session.id);
    else setClosing(session);
  };

  return (
    <nav className="session-rail" aria-label="セッション">
      <ul>
        {sessions.map((session) => {
          const run = lastRun(session);
          const name = `セッション ${session.number}`;
          // A finished run only matters until the user has seen it.
          const status =
            run && (isRunning(run) || session.unread) ? run.phase : null;
          const label = status ? `${name}（${RUN_TITLES[status]}）` : name;
          return (
            <li key={session.id} className="session-item">
              <Button
                variant="plain"
                className="session-icon"
                aria-label={label}
                aria-current={session.id === activeId || undefined}
                title={run?.prompt ? `${label}\n${run.prompt}` : label}
                onClick={() => onSelect(session.id)}
              >
                <img src={terminalIcon} alt="" />
                <span>{session.number}</span>
              </Button>
              {status && (
                <span className="session-status" data-status={status} />
              )}
              {sessions.length > 1 && (
                <Button
                  variant="plain"
                  className="session-close"
                  aria-label={`${name}を閉じる`}
                  title={`${name}を閉じる`}
                  onClick={() => requestClose(session)}
                >
                  ×
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        variant="plain"
        className="session-add"
        aria-label="新しいセッション"
        title={
          full
            ? `セッションは最大 ${MAX_SESSIONS} つまでです`
            : "新しいセッション"
        }
        disabled={full}
        onClick={onAdd}
      >
        +
      </Button>

      {closing && (
        <Modal open onOpenChange={(open) => !open && setClosing(null)}>
          <ModalContent size="small">
            <ModalHeader showCloseButton={false}>
              <ModalTitle>
                セッション {closing.number} を閉じますか？
              </ModalTitle>
            </ModalHeader>
            <ModalBody>
              <ModalDescription>
                このセッションの Claude Code
                を終了し、会話の表示を消します。実行中の作業は中断されます。作成済みのファイルは残ります。
              </ModalDescription>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={() => setClosing(null)}>
                キャンセル
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  onClose(closing.id);
                  setClosing(null);
                }}
              >
                閉じる
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
      )}
    </nav>
  );
}
