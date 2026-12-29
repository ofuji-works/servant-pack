import type { ClaudeRun } from "./claudeRun";
import type { Workflow } from "./workflows";

/** A workflow that was started in a session. Each step is a run there. */
export type WorkflowExecution = {
  id: string;
  // As it was when started; editing it later changes nothing here.
  workflow: Workflow;
  sessionId: string;
  startedAt: number;
  // Index of the current step.
  step: number;
  // The previous step is done, but the current one was not sent yet.
  waiting: boolean;
  status: "running" | "done" | "failed" | "cancelled";
};

/** Moves the workflow of a session along when its run has changed. */
export function followRun(
  executions: WorkflowExecution[],
  sessionId: string,
  before: ClaudeRun | null,
  run: ClaudeRun | null,
): WorkflowExecution[] {
  if (!run || (run.id === before?.id && run.phase === before.phase)) {
    return executions;
  }
  return executions.map((execution) => {
    const { workflow, step } = execution;
    if (execution.sessionId !== sessionId || !isActive(execution)) {
      return execution;
    }
    switch (run.phase) {
      case "done":
        // While waiting, only a message of the user's own can have finished.
        if (execution.waiting) return execution;
        return step + 1 < workflow.steps.length
          ? { ...execution, step: step + 1, waiting: true }
          : { ...execution, status: "done" };
      case "failed":
      case "cancelled":
        return { ...execution, status: run.phase };
      default:
        return execution;
    }
  });
}

export function endExecutions(
  executions: WorkflowExecution[],
  sessionId: string,
  status: "failed" | "cancelled",
): WorkflowExecution[] {
  return executions.map((e) =>
    e.sessionId === sessionId && isActive(e) ? { ...e, status } : e,
  );
}

export function isActive(execution: WorkflowExecution): boolean {
  return execution.status === "running";
}
