import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { fixWebKitGtkIme } from "./webkitGtkIme";

type Props = {
  // Lets the owner focus the terminal.
  termRef: RefObject<XTerm | null>;
};

export function Terminal({ termRef }: Props) {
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
    termRef.current = term;
    const stopImeFix = fixWebKitGtkIme(term, container);

    let unlisten: UnlistenFn | undefined;
    let dispose = false;

    (async () => {
      try {
        // Listen first so the initial output is not lost.
        const stop = await listen<string>("pty:data", (e) => {
          if (!dispose) term.write(e.payload);
        });
        if (dispose) {
          stop();
          return;
        }
        unlisten = stop;
        await invoke("pty_open", { cols: term.cols, rows: term.rows });
      } catch (e) {
        console.error("pty_open failed", e);
        if (!dispose) {
          term.write(
            "ターミナルを起動できませんでした。デスクトップアプリ (pnpm tauri dev) で開いているか確認してください。",
          );
        }
        return;
      }
      if (dispose) return;

      term.onData((data) => {
        invoke("pty_write", { data }).catch((e) =>
          console.error("pty_write failed", e),
        );
      });

      term.onResize(({ cols, rows})  => {
        invoke("pty_resize", {cols, rows}).catch((e) => console.error("pty_resize failed", e))
      });

      // The terminal may have been resized while the PTY was opening, and an
      // already running PTY ignores the size given to pty_open.
      invoke("pty_resize", { cols: term.cols, rows: term.rows }).catch((e) =>
        console.error("pty_resize failed", e),
      );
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
      termRef.current = null;
      term.dispose();
    };
  }, [termRef]);

  return <div ref={containerRef} className="terminal-pane" />;
}
