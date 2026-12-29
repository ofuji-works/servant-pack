import { Badge, Button } from "@sun-asterisk/nova";
import type { ClaudeRun } from "../../lib/claudeRun";
import { RUN_TITLES } from "../run/labels";
import runDot from "../../assets/skillroom/run-status.svg";
import statusIndicator from "../../assets/skillroom/status-indicator.svg";

type Props = {
  // Where the user is, unless it is the home view.
  location?: { icon: string; label: string };
  // Absent on the home view.
  onBack?: () => void;
  // A run that is not on screen, to offer a way back to it.
  run: ClaudeRun | null;
  onOpenRun: () => void;
};

export function AppHeader({
  location,
  onBack,
  run,
  onOpenRun,
}: Props) {
  return (
    <header className="app-header">
      <div className="app-header-start">
        <h1 className="app-title">Skillroom</h1>
        {location && (
          <p className="app-location">
            <img src={location.icon} alt="" />
            {location.label}
          </p>
        )}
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
      </div>
    </header>
  );
}
