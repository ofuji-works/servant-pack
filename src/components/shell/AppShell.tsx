import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Terminal as XTerm } from "@xterm/xterm";
import { useToast } from "../../context/ToastContext";
import { useClaudeRun } from "../../lib/claudeRun";
import { useRunResults } from "../../lib/runResults";
import { useChatInput } from "../../lib/useChatInput";
import type { AppView } from "../../types/view";
import { ChatPanel } from "../chat/ChatPanel";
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
  const { runs, run, onIdleChange, onInput } = useClaudeRun();

  const chat = useChatInput(termRef, run);
  // The left side of home is the library, or the chat once it is opened or a
  // run starts.
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    if (run?.id) setChatOpen(true);
  }, [run?.id]);

  const results = useRunResults(run);
  // An earlier result the user opened. A newer run takes its place again.
  const [viewed, setViewed] = useState<{ duringRunId: string; runId: string }>();
  const viewedRunId = viewed?.duringRunId === run?.id ? viewed?.runId : null;

  const viewResult = (runId: string) => {
    setViewed(run ? { duringRunId: run.id, runId } : undefined);
    // Asking for a result means looking at it rather than at the terminal.
    setTerminalVisible((prev) => ({ ...prev, home: false }));
  };

  const runOnScreen =
    view === "home" &&
    chatOpen &&
    (!viewedRunId || viewedRunId === run?.id || terminalVisible.home);

  const runPhase = run?.phase;
  // Claude needs an answer in the terminal. Only the user closes it again.
  useEffect(() => {
    if (runPhase !== "awaiting") return;
    setTerminalVisible((prev) => ({ ...prev, home: true }));
  }, [runPhase]);
  useEffect(() => {
    if (runPhase === "awaiting" && view === "home" && terminalVisible.home) {
      termRef.current?.focus();
    }
  }, [runPhase, view, terminalVisible.home]);

  const navigate = (next: AppView) => {
    if (next === "workspace") {
      setWorkspaceOpened(true);
    }
    setView(next);
  };

  const openRun = () => {
    setChatOpen(true);
    setViewed(undefined);
    navigate("home");
  };

  const sendMessage = () => {
    if (!chat.send()) {
      showToast("info", "Claude Code の準備ができるまでお待ちください");
    }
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
        onBack={view === "home" ? undefined : () => navigate("home")}
        // Offered only while the run is not already on screen.
        run={runOnScreen ? null : run}
        onOpenRun={openRun}
      />
      <main className="app-main">
        {view === "home" && (
          <HomeView
            terminal={terminalFor("home")}
            run={chatOpen ? run : null}
            results={results}
            viewedRunId={viewedRunId ?? null}
            chat={
              chatOpen && (
                <ChatPanel
                  runs={runs}
                  results={results}
                  // The terminal covers the files while it is open.
                  viewedRunId={
                    terminalVisible.home
                      ? null
                      : (viewedRunId ?? run?.id ?? null)
                  }
                  onViewResult={viewResult}
                  draft={chat.draft}
                  onDraftChange={chat.setDraft}
                  pending={chat.pending}
                  sending={chat.waiting}
                  onSend={sendMessage}
                  onInterrupt={() => termRef.current?.input("\x1b")}
                  onOpenLibrary={() => setChatOpen(false)}
                />
              )
            }
            onOpenChat={() => setChatOpen(true)}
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
      {createPortal(
        <Terminal
          termRef={termRef}
          onIdleChange={onIdleChange}
          onInput={onInput}
        />,
        terminalHost,
      )}
      <StatusBar />
      <Dock
        view={view}
        onNavigate={navigate}
        onUnavailable={showUnavailable}
      />
    </div>
  );
}
