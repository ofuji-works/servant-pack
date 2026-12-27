import type { Terminal as XTerm } from "@xterm/xterm";

// keyCode reported for keys that the input method consumed.
const IME_KEY_CODE = 229;

function isWebKitGtk(): boolean {
  const ua = navigator.userAgent;
  return /Linux/.test(ua) && /AppleWebKit/.test(ua) && !/Chrom/.test(ua);
}

/**
 * Works around xterm.js resending earlier input on WebKitGTK (Tauri on Linux).
 *
 * With an input method active, WebKitGTK commits characters that need no
 * conversion with a lone compositionend, without a compositionstart. xterm.js
 * then sends its textarea from the previous composition's start position, and
 * sends the same character again from its keydown handling.
 *
 * Here every commit is sent once from compositionend, and the textarea is kept
 * empty so that xterm.js finds nothing left to send.
 *
 * Call after term.open(). Returns a cleanup function.
 */
export function fixWebKitGtkIme(
  term: XTerm,
  container: HTMLElement,
): () => void {
  if (!isWebKitGtk()) return () => {};

  let composing = false;

  term.attachCustomKeyEventHandler(
    (e) => !(e.type === "keydown" && e.keyCode === IME_KEY_CODE),
  );

  const onStart = () => {
    composing = true;
  };
  const onEnd = (e: CompositionEvent) => {
    if (term.textarea) term.textarea.value = "";
    if (e.data) term.input(e.data);
    // xterm.js only needs the event to close a composition it saw start.
    if (!composing) e.stopPropagation();
    composing = false;
  };

  // Capture on the container to run before xterm.js's textarea listeners.
  container.addEventListener("compositionstart", onStart, true);
  container.addEventListener("compositionend", onEnd, true);
  return () => {
    container.removeEventListener("compositionstart", onStart, true);
    container.removeEventListener("compositionend", onEnd, true);
  };
}
