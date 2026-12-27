import { invoke } from "@tauri-apps/api/core";
import type { ClaudeRun } from "./claudeRun";

/** Mirrors `HtmlOutput` in src-tauri/src/core/outputs.rs. */
export type HtmlOutput = {
  path: string;
  name: string;
  modifiedMs: number;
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

export function readHtmlOutputs(run: ClaudeRun): Promise<HtmlOutput[]> {
  return invoke<HtmlOutput[]>("read_html_outputs", { sinceMs: run.startedAt });
}

/** Adds a result, or replaces that of the same run. Newest first. */
export function addResult(
  results: RunResult[],
  result: RunResult,
): RunResult[] {
  return [result, ...results.filter((r) => r.run.id !== result.run.id)]
    .sort((a, b) => b.run.number - a.run.number)
    .slice(0, MAX_RESULTS);
}

/**
 * Whether a file changed during `run` came from it, rather than from one of
 * `others`. Sessions work in the same folder at the same time, so the change is
 * matched with what each run was doing at that moment.
 */
export function isOutputOf(
  file: HtmlOutput,
  run: ClaudeRun,
  others: ClaudeRun[],
): boolean {
  const own = distance(file, run);
  return others.every((other) => own <= distance(file, other));
}

/**
 * How unlikely it is that a run changed the file: 0 for a tool that names it,
 * else the length of the shortest tool call during which it changed.
 */
function distance(file: HtmlOutput, run: ClaudeRun): number {
  const matches = run.activities
    .filter(
      ({ at, endAt }) =>
        endAt !== null && at <= file.modifiedMs && file.modifiedMs <= endAt,
    )
    .map(({ at, endAt, filePath }) =>
      filePath === file.path ? 0 : Math.max(1, (endAt ?? at) - at),
    );
  return Math.min(Infinity, ...matches);
}
