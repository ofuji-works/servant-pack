import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useToast } from "../../context/ToastContext";
import { isRunning } from "../../lib/claudeRun";
import { lastRun, useSessions } from "../../lib/sessions";
import type { AppView } from "../../types/view";
import { ChatPanel } from "../chat/ChatPanel";
import { HomeView } from "../home/HomeView";
import { SkillLibrary, WorkflowLibrary } from "../home/Library";
import { RunOutput } from "../run/RunOutput";
import { SessionPanel } from "../session/SessionPanel";
import { SettingsPane } from "../settings/SettingsPane";
import { Terminal } from "../terminal/Terminal";
import { TerminalSlot } from "../terminal/TerminalSlot";
import { WorkspaceView } from "../workspace/WorkspaceView";
import { AppHeader } from "./AppHeader";
import { Dock } from "./Dock";
import { SessionRail } from "./SessionRail";
import { StatusBar } from "./StatusBar";

export function AppShell() {
  const { showToast } = useToast();
  const [view, setView] = useState<AppView>("home");
  const [workspaceOpened, setWorkspaceOpened] = useState(false);
  const { active, ...sessions } = useSessions();
  const run = lastRun(active);

  // Kept here so that a finished run does not turn green again on every visit.
  const [settledRunIds, setSettledRunIds] = useState<string[]>([]);

  // An open file covers the particles that tell how a run is going.
  const runOnScreen =
    view === "home" &&
    (active.terminalOpen || !active.openFile || !isRunning(run));

  const openFile = (path: string | null) =>
    // Asking for a file means looking at it rather than at the terminal.
    sessions.update({ openFile: path, terminalOpen: false });

  const answerInTerminal =
    run?.phase === "awaiting" && view === "home" && active.terminalOpen;
  const { focusTerminal } = sessions;
  const focusTerminalRef = useRef(focusTerminal);
  useEffect(() => {
    focusTerminalRef.current = focusTerminal;
  });
  useEffect(() => {
    if (answerInTerminal) focusTerminalRef.current();
  }, [answerInTerminal, active.id]);

  const navigate = (next: AppView) => {
    if (next === "workspace") {
      setWorkspaceOpened(true);
    }
    setView(next);
  };

  const openRun = () => {
    if (isRunning(run)) sessions.update({ openFile: null });
    navigate("home");
  };

  const selectSession = (id: string) => {
    sessions.activate(id);
    // The workspace shows the terminal of the session beside the editor.
    if (view !== "workspace") navigate("home");
  };

  const addSession = () => {
    sessions.add();
    navigate("home");
  };

  const showNotReady = () =>
    showToast("info", "Claude Code の準備ができるまでお待ちください");

  const sendMessage = () => {
    if (!sessions.send()) showNotReady();
  };

  const runSkill = (name: string) => {
    const sending = active.sent !== null && !active.sent.unconfirmed;
    if (isRunning(run) || sending) {
      showToast("info", "実行中の命令が終わってから、もう一度お試しください");
    } else if (!sessions.runSkill(name)) {
      showNotReady();
    }
  };

  const toggleTerminal = () => {
    const visible = !active.terminalOpen;
    // Focus needs the terminal attached to the document first.
    flushSync(() => sessions.update({ terminalOpen: visible }));
    if (visible) focusTerminal();
  };

  // Only the current view may hold the slot: a session has one host to show.
  const terminal = <TerminalSlot key={active.id} host={active.host} />;

  const showUnavailable = (label: string) =>
    showToast("info", `${label}はまだ利用できません`);

  return (
    <div className="app-shell">
      <AppHeader
        onBack={view === "home" ? undefined : () => navigate("home")}
        // Offered only while the run is not already on screen.
        run={runOnScreen ? null : run}
        onOpenRun={openRun}
      />
      <main className="app-main">
        {view === "home" && (
          <HomeView
            terminal={active.terminalOpen && terminal}
            run={run}
            settled={run !== null && settledRunIds.includes(run.id)}
            onSettled={() =>
              run && setSettledRunIds((prev) => [...prev, run.id])
            }
            output={
              active.files.length > 0 && (
                <RunOutput
                  key={active.id}
                  files={active.files}
                  openFile={active.openFile}
                  onOpenFile={openFile}
                />
              )
            }
            panel={
              <SessionPanel
                title={`セッション ${active.number}`}
                tab={active.tab}
                onTabChange={(tab) => sessions.update({ tab })}
                terminalOpen={active.terminalOpen}
                onToggleTerminal={toggleTerminal}
                contents={{
                  workflows: (
                    <WorkflowLibrary
                      onRunWorkflow={() =>
                        showToast(
                          "info",
                          "ワークフローの実行はまだ利用できません",
                        )
                      }
                      onOpenWorkspace={() => navigate("workspace")}
                    />
                  ),
                  skills: (
                    <SkillLibrary
                      onRunSkill={runSkill}
                      onOpenMarket={() => showUnavailable("Market")}
                    />
                  ),
                  chat: (
                    <ChatPanel
                      key={active.id}
                      runs={active.runs}
                      files={active.files}
                      results={active.results}
                      // The terminal covers the files while it is open.
                      openFile={active.terminalOpen ? null : active.openFile}
                      onOpenFile={openFile}
                      draft={active.draft}
                      onDraftChange={(draft) => sessions.update({ draft })}
                      pending={active.sent}
                      onSend={sendMessage}
                      onInterrupt={sessions.interrupt}
                    />
                  ),
                }}
              />
            }
          />
        )}
        {/* Stays mounted once opened so the PTY session and editor survive. */}
        {workspaceOpened && (
          <section
            className="app-panel"
            aria-label="ワークフロー"
            hidden={view !== "workspace"}
          >
            <WorkspaceView terminal={view === "workspace" && terminal} />
          </section>
        )}
        {view === "extensions" && (
          <section className="app-panel" aria-label="スキル">
            <SettingsPane />
          </section>
        )}
      </main>
      {/* Always mounted: claude starts with its session and runs while hidden. */}
      {sessions.sessions.map((session) =>
        createPortal(
          <Terminal
            sessionId={session.id}
            {...sessions.terminalProps(session)}
          />,
          session.host,
          session.id,
        ),
      )}
      <StatusBar />
      <Dock
        view={view}
        onNavigate={navigate}
        onUnavailable={showUnavailable}
      />
      <SessionRail
        sessions={sessions.sessions}
        activeId={active.id}
        onSelect={selectSession}
        onAdd={addSession}
        onClose={sessions.close}
      />
    </div>
  );
}
