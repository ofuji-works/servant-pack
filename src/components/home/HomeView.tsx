import { Suspense, lazy } from "react";
import type { ReactNode } from "react";
import { useToast } from "../../context/ToastContext";
import { LibraryPanel } from "./LibraryPanel";
import { TerminalSurface } from "./TerminalSurface";

// three.js is large and purely decorative, so keep it out of the main chunk.
const ParticleSphere = lazy(() => import("./ParticleSphere"));

type Props = {
  // Shown on a translucent surface over the particle sphere.
  terminal: ReactNode;
  onOpenWorkspace: () => void;
  onOpenMarket: () => void;
};

export function HomeView({
  terminal,
  onOpenWorkspace,
  onOpenMarket,
}: Props) {
  const { showToast } = useToast();

  return (
    <div className="home-view">
      <Suspense fallback={null}>
        <ParticleSphere />
      </Suspense>
      {terminal && <TerminalSurface>{terminal}</TerminalSurface>}
      <LibraryPanel
        onRunWorkflow={() =>
          showToast("info", "ワークフローの実行はまだ利用できません")
        }
        onOpenWorkspace={onOpenWorkspace}
        onOpenMarket={onOpenMarket}
      />
    </div>
  );
}
