import type { Terminal } from "@xterm/xterm";

/** A message typed into the terminal that Claude Code has not taken up yet. */
export type SentMessage = {
  text: string;
  // True once it took too long. Commands such as /help never start a run.
  unconfirmed: boolean;
};

// Claude Code would take an Enter that arrives with the text as a line break.
const ENTER_DELAY_MS = 150;
const CLEAR_LINE = "\x15";
const PASTE_START = "\x1b[200~";
const PASTE_END = "\x1b[201~";

/** Claude Code turns this mode on once its prompt is ready. */
export function isReadyForInput(term: Terminal): boolean {
  return term.modes.bracketedPasteMode;
}

/** Types a message into Claude Code and returns the text that was sent. */
export function typeMessage(term: Terminal, message: string): string {
  // Control characters could end the paste early and act as key presses.
  const text = message
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
    .trim();
  if (text) {
    const pasted = text.replace(/\n/g, "\r");
    term.input(`${CLEAR_LINE}${PASTE_START}${pasted}${PASTE_END}`);
    window.setTimeout(() => term.input("\r"), ENTER_DELAY_MS);
  }
  return text;
}
