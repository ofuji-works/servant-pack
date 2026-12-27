import { useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Terminal as XTerm } from "@xterm/xterm";
import { useToast } from "../../context/ToastContext";
import type { AppView } from "../../types/view";
import { HomeView } from "../home/HomeView";
import { SettingsPane } from "../settings/SettingsPane";
import { SplitPane } from "../SplitPane";
import { Terminal } from "../terminal/Terminal";
import { TerminalSlot } from "../terminal/TerminalSlot";
import { WorkspaceView } from "../workspace/WorkspaceView";
import { AppHeader } from "./AppHeader";
import { Dock } from "./Dock";
import { StatusBar } from "./StatusBar";

function createTerminalHost(): HTMLElement {
  const host = document.createElement("div");
  host.className = "terminal-host";
  return host;
}

export function AppShell() {
  const { showToast } = useToast();
  const [view, setView] = useState<AppView>("home");
  const [workspaceOpened, setWorkspaceOpened] = useState(false);
  const [terminalVisible, setTerminalVisible] = useState<
    Record<AppView, boolean>
  >({ home: false, workspace: true, extensions: false });
  const [terminalHost] = useState(createTerminalHost);
  const termRef = useRef<XTerm>(null);

  const navigate = (next: AppView) => {
    if (next === "workspace") {
      setWorkspaceOpened(true);
    }
    setView(next);
  };

  const toggleTerminal = () => {
    const visible = !terminalVisible[view];
    // Focus needs the terminal attached to the document first.
    flushSync(() =>
      setTerminalVisible((prev) => ({ ...prev, [view]: visible })),
    );
    if (visible) termRef.current?.focus();
  };

  // Only the active view may hold the slot: there is one host to show.
  const terminalFor = (target: AppView) =>
    view === target && terminalVisible[target] ? (
      <TerminalSlot host={terminalHost} />
    ) : null;

  const showUnavailable = (label: string) =>
    showToast("info", `${label}はまだ利用できません`);

  return (
    <div className="app-shell">
      <AppHeader
        terminalVisible={terminalVisible[view]}
        onToggleTerminal={toggleTerminal}
      />
      <main className="app-main">
        {view === "home" && (
          <HomeView
            terminal={terminalFor("home")}
            onOpenWorkspace={() => navigate("workspace")}
            onOpenMarket={() => showUnavailable("Market")}
          />
        )}
        {/* Stays mounted once opened so the PTY session and editor survive. */}
        {workspaceOpened && (
          <section
            className="app-panel"
            aria-label="ワークフロー"
            hidden={view !== "workspace"}
          >
            <WorkspaceView terminal={terminalFor("workspace")} />
          </section>
        )}
        {view === "extensions" && (
          <section className="app-panel" aria-label="スキル">
            <SplitPane
              left={<SettingsPane />}
              right={terminalFor("extensions")}
            />
          </section>
        )}
      </main>
      {/* Always mounted: claude starts with the app and runs while hidden. */}
      {createPortal(<Terminal termRef={termRef} />, terminalHost)}
      <StatusBar />
      <Dock
        view={view}
        onNavigate={navigate}
        onUnavailable={showUnavailable}
      />
    </div>
  );
}
