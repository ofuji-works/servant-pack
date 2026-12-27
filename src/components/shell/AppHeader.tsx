import { Badge, Button } from "@sun-asterisk/nova";
import type { ClaudeRun } from "../../lib/claudeRun";
import { RUN_TITLES } from "../run/labels";
import runDot from "../../assets/skillroom/run-status.svg";
import statusIndicator from "../../assets/skillroom/status-indicator.svg";
import terminalIcon from "../../assets/skillroom/terminal.svg";

type Props = {
  terminalVisible: boolean;
  onToggleTerminal: () => void;
  // Absent on the home view.
  onBack?: () => void;
  // A run that is not on screen, to offer a way back to it.
  run: ClaudeRun | null;
  onOpenRun: () => void;
};

export function AppHeader({
  terminalVisible,
  onToggleTerminal,
  onBack,
  run,
  onOpenRun,
}: Props) {
  return (
    <header className="app-header">
      <div className="app-header-start">
        <h1 className="app-title">Skillroom</h1>
        {onBack && (
          <Button variant="plain" className="header-button" onClick={onBack}>
            <span aria-hidden>←</span>
            <span>ワークに戻る</span>
          </Button>
        )}
      </div>
      <div className="app-header-actions">
        {run && (
          <Button
            variant="plain"
            className="header-button header-run"
            onClick={onOpenRun}
          >
            <img src={runDot} alt="" />
            <span>
              {RUN_TITLES[run.phase]} · 最新の画面へ
            </span>
          </Button>
        )}
        {/* Static until the app has a skill server to report on. */}
        <Badge variant="label" className="connection-badge">
          <img src={statusIndicator} alt="" />
          サーバー接続済み
        </Badge>
        <Button
          variant="plain"
          className="header-button terminal-toggle"
          aria-pressed={terminalVisible}
          onClick={onToggleTerminal}
        >
          <img src={terminalIcon} alt="" />
          <span>ターミナル</span>
        </Button>
      </div>
    </header>
  );
}
