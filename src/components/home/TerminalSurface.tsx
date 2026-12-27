import type { ReactNode } from "react";
import windowIcon from "../../assets/skillroom/window.svg";

type Props = {
  children: ReactNode;
};

export function TerminalSurface({ children }: Props) {
  return (
    <section className="output-surface" aria-label="ターミナル">
      <header className="output-toolbar">
        <div className="output-tab">
          <img src={windowIcon} alt="" />
          <span>Claude Code</span>
        </div>
        <div className="output-format">
          <span className="output-format-kind">TERMINAL</span>
          <span className="status-separator" aria-hidden>
            ·
          </span>
          <span>ローカル実行環境</span>
        </div>
      </header>
      {children}
    </section>
  );
}
