import { Suspense, lazy, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ClaudeRun, RunPhase } from "../../lib/claudeRun";
import type { RunResult } from "../../lib/runResults";
import { RunStage } from "../run/RunStage";
import { RUN_TITLES } from "../run/labels";
import type { SphereMood } from "./ParticleSphere";
import { TerminalSurface } from "./TerminalSurface";

// three.js is large and purely decorative, so keep it out of the main chunk.
const ParticleSphere = lazy(() => import("./ParticleSphere"));

const MOODS: Record<RunPhase, SphereMood> = {
  thinking: "thinking",
  awaiting: "waiting",
  done: "done",
  failed: "failed",
  cancelled: "idle",
};

type Props = {
  // Shown on a translucent surface over the particle sphere.
  terminal: ReactNode;
  run: ClaudeRun | null;
  results: RunResult[];
  // The earlier run whose result is shown instead of the current run.
  viewedRunId: string | null;
  // The left side.
  panel: ReactNode;
};

export function HomeView({
  terminal,
  run,
  results,
  viewedRunId,
  panel,
}: Props) {
  const resultOf = (id: string | undefined) =>
    results.find((r) => r.run.id === id);
  const shown =
    (viewedRunId ? resultOf(viewedRunId) : undefined) ?? resultOf(run?.id);

  // The run seen working on this screen, whose end is worth watching.
  const [watchedRunId, setWatchedRunId] = useState<string | null>(null);
  const workingRunId = run?.phase === "thinking" ? run.id : null;
  useEffect(() => {
    if (workingRunId) setWatchedRunId(workingRunId);
  }, [workingRunId]);

  return (
    <div className="home-view">
      <Suspense fallback={null}>
        <ParticleSphere mood={run ? MOODS[run.phase] : "idle"} />
      </Suspense>
      {terminal ? (
        <TerminalSurface>{terminal}</TerminalSurface>
      ) : (
        shown &&
        shown.files.length > 0 && (
          <RunStage
            key={shown.run.id}
            files={shown.files}
            delayed={!viewedRunId && shown.run.id === watchedRunId}
          />
        )
      )}
      <p className="visually-hidden" role="status">
        {run && RUN_TITLES[run.phase]}
      </p>
      {panel}
    </div>
  );
}
