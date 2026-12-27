import { Badge, Button } from "@sun-asterisk/nova";
import statusIndicator from "../../assets/skillroom/status-indicator.svg";
import terminalIcon from "../../assets/skillroom/terminal.svg";

type Props = {
  terminalVisible: boolean;
  onToggleTerminal: () => void;
};

export function AppHeader({ terminalVisible, onToggleTerminal }: Props) {
  return (
    <header className="app-header">
      <h1 className="app-title">Skillroom</h1>
      <div className="app-header-actions">
        {/* Static until the app has a skill server to report on. */}
        <Badge variant="label" className="connection-badge">
          <img src={statusIndicator} alt="" />
          サーバー接続済み
        </Badge>
        <Button
          variant="plain"
          className="terminal-toggle"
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
