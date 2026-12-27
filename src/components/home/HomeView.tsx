import { Suspense, lazy } from "react";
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

type Props = {
  // Shown on a translucent surface over the particle sphere.
  terminal: ReactNode;
  run: ClaudeRun | null;
  // The files of the session.
  output: ReactNode;
  // The left side.
  panel: ReactNode;
};

export function HomeView({ terminal, run, output, panel }: Props) {
  return (
    <div className="home-view">
      <Suspense fallback={null}>
        <ParticleSphere mood={run ? MOODS[run.phase] : "idle"} />
      </Suspense>
      {terminal ? <TerminalSurface>{terminal}</TerminalSurface> : output}
      <p className="visually-hidden" role="status">
        {run && RUN_TITLES[run.phase]}
      </p>
      {panel}
    </div>
  );
}
