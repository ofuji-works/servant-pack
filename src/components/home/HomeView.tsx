import { Suspense, lazy } from "react";
import type { ReactNode } from "react";
import { useToast } from "../../context/ToastContext";
import type { ClaudeRun } from "../../lib/claudeRun";
import type { RunResult } from "../../lib/runResults";
import { RunStage } from "../run/RunStage";
import { LibraryPanel } from "./LibraryPanel";
import { TerminalSurface } from "./TerminalSurface";

// three.js is large and purely decorative, so keep it out of the main chunk.
const ParticleSphere = lazy(() => import("./ParticleSphere"));

type Props = {
  // Shown on a translucent surface over the particle sphere.
  terminal: ReactNode;
  run: ClaudeRun | null;
  results: RunResult[];
  // The earlier run whose result is shown instead of the current run.
  viewedRunId: string | null;
  // Replaces the library when present.
  chat: ReactNode;
  onOpenChat: () => void;
  onOpenWorkspace: () => void;
  onOpenMarket: () => void;
};

export function HomeView({
  terminal,
  run,
  results,
  viewedRunId,
  chat,
  onOpenChat,
  onOpenWorkspace,
  onOpenMarket,
}: Props) {
  const { showToast } = useToast();
  const resultOf = (id: string | undefined) =>
    results.find((r) => r.run.id === id);
  const viewed = viewedRunId ? resultOf(viewedRunId) : undefined;

  return (
    <div className="home-view">
      <Suspense fallback={null}>
        <ParticleSphere />
      </Suspense>
      {terminal ? (
        <TerminalSurface>{terminal}</TerminalSurface>
      ) : (
        run && (
          <RunStage
            run={viewed?.run ?? run}
            files={(viewed ?? resultOf(run.id))?.files ?? []}
          />
        )
      )}
      {chat || (
        <LibraryPanel
          onOpenChat={onOpenChat}
          onRunWorkflow={() =>
            showToast("info", "ワークフローの実行はまだ利用できません")
          }
          onOpenWorkspace={onOpenWorkspace}
          onOpenMarket={onOpenMarket}
        />
      )}
    </div>
  );
}
