import { useEffect, useState } from "react";
import { listSkillSummaries } from "./skills";
import type { SkillSummary } from "./skills";

export type SkillsState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; skills: SkillSummary[] };

/** The skills in the app's directory. */
export function useSkills(): SkillsState {
  const [state, setState] = useState<SkillsState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      listSkillSummaries()
        .then((skills) => {
          if (!cancelled) setState({ status: "ready", skills });
        })
        .catch((e) => {
          console.error("failed to list skills", e);
          if (!cancelled) setState({ status: "error" });
        });
    load();
    // Skills may have been added outside the app in the meantime.
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", load);
    };
  }, []);

  return state;
}
