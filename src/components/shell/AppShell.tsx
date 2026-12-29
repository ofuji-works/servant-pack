import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useToast } from "../../context/ToastContext";
import type { Answer } from "../../lib/claudeRequest";
import { isRunning } from "../../lib/claudeRun";
import type { Drafts } from "../../lib/drafts";
import { isAskingInTerminal, lastRun, useSessions } from "../../lib/sessions";
import { useTodos } from "../../lib/todos";
import { useWorkflows } from "../../lib/workflows";
import type { Workflow, WorkflowDraft } from "../../lib/workflows";
import type { AppView } from "../../types/view";
import { ChatPanel } from "../chat/ChatPanel";
import { RequestDialog } from "../chat/RequestDialog";
import { FilesView } from "../files/FilesView";
import { HomeView } from "../home/HomeView";
import { SkillLibrary, WorkflowLibrary } from "../home/Library";
import { NotificationsView } from "../notifications/NotificationsView";
import { RunOutput } from "../run/RunOutput";
import { PreferencesView } from "../preferences/PreferencesView";
import { SessionPanel } from "../session/SessionPanel";
import { SettingsPane } from "../settings/SettingsPane";
import { Terminal } from "../terminal/Terminal";
import { TerminalSlot } from "../terminal/TerminalSlot";
import { WorkflowBuilder } from "../workflow/WorkflowBuilder";
import { WorkflowView } from "../workflow/WorkflowView";
import { AppHeader } from "./AppHeader";
import { Dock } from "./Dock";
import { SessionRail } from "./SessionRail";
import { StatusBar } from "./StatusBar";
import flowIcon from "../../assets/skillroom/wf-flow-small.svg";

const NEW_WORKFLOW: WorkflowDraft = {
  id: null,
  name: "無題のワークフロー",
  description: "",
  steps: [],
};

export function AppShell() {
  const { showToast } = useToast();
  const [view, setView] = useState<AppView>("home");
  const {
    save: saveWorkflow,
    remove: removeWorkflow,
    ...workflows
  } = useWorkflows();
  const todos = useTodos();
  const [editing, setEditing] = useState<WorkflowDraft | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const { active, ...sessions } = useSessions();
  const run = lastRun(active);

  // Kept here so that a finished run does not turn green again on every visit.
  const [settledRunIds, setSettledRunIds] = useState<string[]>([]);

  // The requests that the user wants to answer later.
  const [deferredIds, setDeferredIds] = useState<number[]>([]);
  const request = run?.requests[0];
  const deferred = request !== undefined && deferredIds.includes(request.id);
  const defer = (id: number) => setDeferredIds((prev) => [...prev, id]);
  const openRequest = () =>
    setDeferredIds((prev) => prev.filter((id) => id !== request?.id));

  // An open file covers the particles that tell how a run is going, and only
  // the chat offers to open a request again.
  const runOnScreen =
    view === "home" &&
    (!deferred || active.tab === "chat") &&
    (active.terminalOpen || !active.openFile || !isRunning(run));

  const openFile = (path: string | null) =>
    // Asking for a file means looking at it rather than at the terminal.
    sessions.update({ openFile: path, terminalOpen: false });

  const answerInTerminal =
    isAskingInTerminal(run) && view === "home" && active.terminalOpen;
  const { focusTerminal } = sessions;
  const focusTerminalRef = useRef(focusTerminal);
  useEffect(() => {
    focusTerminalRef.current = focusTerminal;
  });
  useEffect(() => {
    if (answerInTerminal) focusTerminalRef.current();
  }, [answerInTerminal, active.id]);

  const openRun = () => {
    if (isRunning(run)) sessions.update({ openFile: null });
    openRequest();
    setView("home");
  };

  const showNotReady = () => {
    if (!active.directory) {
      showToast("info", "Claude Code の準備ができるまでお待ちください");
      return;
    }
    // It may be asking whether the user trusts the directory.
    flushSync(() => {
      sessions.update({ terminalOpen: true });
      setView("home");
    });
    focusTerminal();
    showToast(
      "info",
      "Claude Code の準備ができていません。フォルダを信頼するか聞かれていたら、ターミナルで答えてください",
    );
  };

  const sendMessage = () => {
    if (!sessions.send()) showNotReady();
  };

  const answerRequest = (requestId: number, answer: Answer) =>
    sessions.answer(requestId, answer).catch((e) => {
      console.error("claude_answer failed", e);
      defer(requestId);
      sessions.update({ terminalOpen: true });
      showToast("error", "回答を送れませんでした。ターミナルで答えてください");
    });

  /** Starts something in the active session unless it is busy. */
  const start = (send: () => boolean): boolean => {
    const sending = active.sent !== null && !active.sent.unconfirmed;
    if (isRunning(run) || sending) {
      showToast("info", "実行中の命令が終わってから、もう一度お試しください");
      return false;
    }
    if (send()) return true;
    showNotReady();
    return false;
  };

  const runSkill = (name: string) => start(() => sessions.runSkill(name));

  const runWorkflow = (workflow: Workflow) => {
    if (start(() => sessions.runWorkflow(workflow))) setView("home");
  };

  const toggleTerminal = () => {
    const visible = !active.terminalOpen;
    // Focus needs the terminal attached to the document first.
    flushSync(() => sessions.update({ terminalOpen: visible }));
    if (visible) focusTerminal();
  };

  const terminal = <TerminalSlot key={active.id} host={active.host} />;

  const showUnavailable = (label: string) =>
    showToast("info", `${label}はまだ利用できません`);

  return (
    <div className="app-shell">
      <AppHeader
        location={
          view === "workspace"
            ? { icon: flowIcon, label: "ワークフロー" }
            : undefined
        }
        onBack={view === "home" ? undefined : () => setView("home")}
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
                directory={active.directory}
                tab={active.tab}
                onTabChange={(tab) => sessions.update({ tab })}
                terminalOpen={active.terminalOpen}
                onToggleTerminal={toggleTerminal}
                contents={{
                  workflows: (
                    <WorkflowLibrary
                      state={workflows}
                      onRun={runWorkflow}
                      onEdit={setEditing}
                      onOpenWorkflows={() => setView("workspace")}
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
                      onOpenRequest={openRequest}
                      onInterrupt={sessions.interrupt}
                    />
                  ),
                }}
              />
            }
          />
        )}
        {view === "workspace" && (
          <WorkflowView
            state={workflows}
            executions={sessions.executions}
            onRun={runWorkflow}
            onEdit={setEditing}
            onCreate={() => setEditing(NEW_WORKFLOW)}
            onOpenMarket={() => showUnavailable("Market")}
            onOpenSkills={() => setView("extensions")}
          />
        )}
        {view === "settings" && (
          <PreferencesView onSessionSettingsChange={sessions.restartUnused} />
        )}
        {view === "files" && (
          <FilesView
            // Every finished run counts, whichever session it belongs to.
            runsRevision={sessions.sessions
              .flatMap((s) => s.runs)
              .filter((r) => !isRunning(r)).length}
            drafts={drafts}
            onDraftsChange={setDrafts}
          />
        )}
        {view === "notifications" && <NotificationsView state={todos} />}
        {view === "extensions" && (
          <SettingsPane drafts={drafts} onDraftsChange={setDrafts} />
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
        openTodos={todos.todos.filter((t) => t.doneAt === null).length}
        onNavigate={setView}
        onUnavailable={showUnavailable}
      />
      {view === "home" && (
        <SessionRail
          sessions={sessions.sessions}
          activeId={active.id}
          onSelect={sessions.activate}
          onAdd={sessions.add}
          onClose={sessions.close}
        />
      )}
      {/* Elsewhere it would interrupt other work; the header leads to it. */}
      {run && request && !deferred && view === "home" && !editing && (
        <RequestDialog
          key={request.id}
          request={request}
          waiting={run.requests.length - 1}
          draft={active.answerDraft}
          onDraftChange={(answerDraft) => sessions.update({ answerDraft })}
          onAnswer={(answer) => answerRequest(request.id, answer)}
          onInterrupt={sessions.interrupt}
          onClose={() => defer(request.id)}
        />
      )}
      {editing && (
        <WorkflowBuilder
          draft={editing}
          onSave={saveWorkflow}
          onDelete={removeWorkflow}
          onClose={() => setEditing(null)}
          onFindSkills={() => showUnavailable("Market")}
        />
      )}
    </div>
  );
}
