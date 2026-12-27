import { useLayoutEffect, useRef } from "react";

type Props = {
  host: HTMLElement;
};

/**
 * Shows the shared terminal by adopting its host element. Moving the element
 * instead of remounting <Terminal> keeps the scrollback, and a single xterm
 * keeps ownership of the app's only PTY session.
 */
export function TerminalSlot({ host }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot) return;
    slot.appendChild(host);
    return () => {
      // Another slot may already have taken the host over.
      if (host.parentNode === slot) slot.removeChild(host);
    };
  }, [host]);

  return <div ref={ref} className="terminal-slot" />;
}
