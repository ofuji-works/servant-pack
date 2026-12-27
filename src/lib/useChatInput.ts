import { useEffect, useState } from "react";
import type { RefObject } from "react";
import type { Terminal } from "@xterm/xterm";
import type { ClaudeRun } from "./claudeRun";

/** A message typed into the terminal that Claude Code has not taken up yet. */
export type PendingMessage = {
  text: string;
  // True once it took too long. Commands such as /help never start a run.
  unconfirmed: boolean;
};

const CONFIRM_TIMEOUT_MS = 8000;
// Claude Code would take an Enter that arrives with the text as a line break.
const ENTER_DELAY_MS = 150;
const CLEAR_LINE = "\x15";
const PASTE_START = "\x1b[200~";
const PASTE_END = "\x1b[201~";

/** Sends chat messages to the Claude Code session in the app's terminal. */
export function useChatInput(
  termRef: RefObject<Terminal | null>,
  run: ClaudeRun | null,
) {
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<{
    message: PendingMessage;
    afterRunId: string | undefined;
  } | null>(null);
  // The next run is the answer to the message.
  const pending = sent && sent.afterRunId === run?.id ? sent.message : null;
  const waiting = pending !== null && !pending.unconfirmed;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(
      () =>
        setSent(
          (prev) =>
            prev && { ...prev, message: { ...prev.message, unconfirmed: true } },
        ),
      CONFIRM_TIMEOUT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [waiting]);

  /** Returns false when Claude Code cannot take a message yet. */
  const send = (): boolean => {
    const term = termRef.current;
    // Claude Code turns this mode on once its prompt is ready.
    if (!term?.modes.bracketedPasteMode) return false;

    // Control characters could end the paste early and act as key presses.
    const text = draft
      .replace(/\r\n?/g, "\n")
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
      .trim();
    if (!text) return true;

    const pasted = text.replace(/\n/g, "\r");
    term.input(`${CLEAR_LINE}${PASTE_START}${pasted}${PASTE_END}`);
    window.setTimeout(() => termRef.current?.input("\r"), ENTER_DELAY_MS);
    setSent({ message: { text, unconfirmed: false }, afterRunId: run?.id });
    setDraft("");
    return true;
  };

  return { draft, setDraft, pending, waiting, send };
}
