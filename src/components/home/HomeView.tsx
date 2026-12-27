import { Suspense, lazy, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { ClaudeRun, RunPhase } from "../../lib/claudeRun";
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

// How long the sphere stays green, including the fade into it.
const DONE_COLOR_MS = 4000;

type Props = {
  // Shown on a translucent surface over the particle sphere.
  terminal: ReactNode;
  run: ClaudeRun | null;
  // Whether the end of the run has been shown for long enough.
  settled: boolean;
  onSettled: () => void;
  // The files of the session.
  output: ReactNode;
  // The left side.
  panel: ReactNode;
};

export function HomeView({
  terminal,
  run,
  settled,
  onSettled,
  output,
  panel,
}: Props) {
  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSettledRef.current = onSettled;
  });
  const doneRunId = run?.phase === "done" && !settled ? run.id : null;
  useEffect(() => {
    if (!doneRunId) return;
    const timer = window.setTimeout(
      () => onSettledRef.current(),
      DONE_COLOR_MS,
    );
    return () => window.clearTimeout(timer);
  }, [doneRunId]);

  // An error keeps its color, since it still needs attention.
  const calm = !run || (run.phase === "done" && settled);

  return (
    <div className="home-view">
      <Suspense fallback={null}>
        <ParticleSphere mood={calm ? "idle" : MOODS[run.phase]} />
      </Suspense>
      {terminal ? <TerminalSurface>{terminal}</TerminalSurface> : output}
      <p className="visually-hidden" role="status">
        {run && RUN_TITLES[run.phase]}
      </p>
      {panel}
    </div>
  );
}
