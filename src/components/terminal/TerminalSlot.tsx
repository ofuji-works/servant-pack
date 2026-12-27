import { useLayoutEffect, useRef } from "react";

type Props = {
  host: HTMLElement;
};

/**
 * Shows a session's terminal by adopting its host element. Moving the element
 * instead of remounting <Terminal> keeps the scrollback, and a single xterm
 * keeps ownership of the session's PTY. Use the session ID as the key, since a
 * slot holds the same host for as long as it lives.
 */
export function TerminalSlot({ host }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const slot = ref.current;
    // Reattaching would drop the focus. No cleanup is needed either: the host
    // leaves the document together with the slot.
    if (slot && host.parentNode !== slot) slot.appendChild(host);
  }, [host]);

  return <div ref={ref} className="terminal-slot" />;
}
