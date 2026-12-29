import { invoke } from "@tauri-apps/api/core";
import type { ClaudeRun } from "./claudeRun";

/** Mirrors `HtmlOutput` in src-tauri/src/core/outputs.rs. */
export type HtmlOutput = {
  path: string;
  // Relative to the directory of the session.
  name: string;
  modifiedMs: number;
  content: string;
};

/** The files that a finished run created or changed, newest first. */
export type RunResult = {
  runId: string;
  paths: string[];
};

/** Reads the files in the directory of a session, newest first. */
export function readHtmlOutputs(sessionId: string): Promise<HtmlOutput[]> {
  return invoke<HtmlOutput[]>("read_html_outputs", { sessionId });
}

export function resultOf(run: ClaudeRun, files: HtmlOutput[]): RunResult {
  return {
    runId: run.id,
    paths: files
      .filter((f) => f.modifiedMs >= run.startedAt)
      .map((f) => f.path),
  };
}

/** Keeps the known files in their place, so that tabs do not move around. */
export function mergeFiles(
  known: HtmlOutput[],
  read: HtmlOutput[],
): HtmlOutput[] {
  const kept = known.flatMap((k) => read.find((f) => f.path === k.path) ?? []);
  const added = read.filter((f) => !known.some((k) => k.path === f.path));
  return [...kept, ...added.reverse()];
}
