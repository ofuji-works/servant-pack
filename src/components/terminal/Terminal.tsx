import { useEffect, useRef } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { fixWebKitGtkIme } from "./webkitGtkIme";

type Props = {
  sessionId: string;
  // Hands the terminal to the owner, and null once it is gone.
  onTerminal: (term: XTerm | null) => void;
  // Reports whether Claude Code is waiting for input rather than working.
  onIdleChange: (idle: boolean) => void;
  onInput: (data: string) => void;
  // Tells where it works, or null for the app's own directory.
  onOpened: (directory: string | null) => void;
};

type PtyData = {
  sessionId: string;
  data: string;
};

// Claude Code starts the window title with this mark while it is idle, and
// with a spinner while it works.
const IDLE_TITLE_MARK = "✳";

export function Terminal({
  sessionId,
  onTerminal,
  onIdleChange,
  onInput,
  onOpened,
}: Props) {
  // The terminal lives as long as its session, so it reads the latest
  // callbacks.
  const callbacksRef = useRef({
    onTerminal,
    onIdleChange,
    onInput,
    onOpened,
  });
  useEffect(() => {
    callbacksRef.current = { onTerminal, onIdleChange, onInput, onOpened };
  });

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      allowTransparency: true,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      fontSize: 14,
      theme: {
        // The surface behind the terminal supplies the color.
        background: "#14142000",
        foreground: "#f0eef8",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);

    term.open(container);
    fit.fit();
    callbacksRef.current.onTerminal(term);
    const stopImeFix = fixWebKitGtkIme(term, container);

    term.onTitleChange((title) =>
      callbacksRef.current.onIdleChange(title.startsWith(IDLE_TITLE_MARK)),
    );

    let unlisten: UnlistenFn | undefined;
    let dispose = false;

    (async () => {
      try {
        // Listen first so the initial output is not lost.
        const stop = await listen<PtyData>("pty:data", ({ payload }) => {
          if (!dispose && payload.sessionId === sessionId) {
            term.write(payload.data);
          }
        });
        if (dispose) {
          stop();
          return;
        }
        unlisten = stop;
        const directory = await invoke<string | null>("pty_open", {
          sessionId,
          cols: term.cols,
          rows: term.rows,
        });
        if (!dispose) callbacksRef.current.onOpened(directory);
      } catch (e) {
        console.error("pty_open failed", e);
        if (!dispose) {
          term.write(
            `ターミナルを起動できませんでした。設定の作業ディレクトリを確認してください。\r\n${e}`,
          );
        }
        return;
      }
      if (dispose) return;

      term.onData((data) => {
        callbacksRef.current.onInput(data);
        invoke("pty_write", { sessionId, data }).catch((e) =>
          console.error("pty_write failed", e),
        );
      });

      term.onResize(({ cols, rows})  => {
        invoke("pty_resize", { sessionId, cols, rows }).catch((e) => console.error("pty_resize failed", e))
      });

      // The terminal may have been resized while the PTY was opening, and an
      // already running PTY ignores the size given to pty_open.
      invoke("pty_resize", {
        sessionId,
        cols: term.cols,
        rows: term.rows,
      }).catch((e) => console.error("pty_resize failed", e));
    })();


    const observer = new ResizeObserver(() => {
      try {
        fit.fit();
      } catch {
        // container has zero size during transient layouts; ignore
      }
    });
    observer.observe(container);

    return () => {
      dispose = true;
      observer.disconnect();
      unlisten?.();
      stopImeFix();
      callbacksRef.current.onTerminal(null);
      term.dispose();
    };
  }, [sessionId]);

  return <div ref={containerRef} className="terminal-pane" />;
}
