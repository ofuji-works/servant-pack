import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ClaudeRun } from "./claudeRun";

/** Mirrors `HtmlOutput` in src-tauri/src/core/outputs.rs. */
export type HtmlOutput = {
  path: string;
  name: string;
  content: string;
};

/** What a finished run left behind. */
export type RunResult = {
  run: ClaudeRun;
  // The HTML files that the run created or changed, newest first.
  files: HtmlOutput[];
};

// File contents are kept in memory, so later runs cannot change old results.
const MAX_RESULTS = 10;

/** Collects the results of finished runs, newest first. */
export function useRunResults(run: ClaudeRun | null): RunResult[] {
  const [results, setResults] = useState<RunResult[]>([]);

  useEffect(() => {
    if (run?.phase !== "done") return;
    // Not cancelled by a newer run, which would lose this result.
    invoke<HtmlOutput[]>("read_html_outputs", { sinceMs: run.startedAt })
      .catch((e) => {
        console.error("failed to read html outputs", e);
        return [];
      })
      .then((files) =>
        setResults((prev) =>
          [{ run, files }, ...prev.filter((r) => r.run.id !== run.id)]
            .sort((a, b) => b.run.number - a.run.number)
            .slice(0, MAX_RESULTS),
        ),
      );
  }, [run]);

  return results;
}
