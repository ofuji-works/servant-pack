import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Mirrors `WorkflowStep` in src-tauri/src/core/workflow.rs. */
export type WorkflowStep = {
  type: "skill";
  name: string;
  // What the user would type after the name of the skill.
  args?: string;
};

/** Mirrors `Workflow` in src-tauri/src/core/workflow.rs. */
export type Workflow = {
  id: string;
  name: string;
  description: string;
  // Run in this order.
  steps: WorkflowStep[];
};

/** A workflow that may not have been saved yet. */
export type WorkflowDraft = Omit<Workflow, "id"> & { id: string | null };

/** The message that makes Claude Code run the step. */
export function stepCommand({ name, args }: WorkflowStep): string {
  return args ? `/${name} ${args}` : `/${name}`;
}

export type WorkflowsState = {
  status: "loading" | "error" | "ready";
  // Oldest first.
  workflows: Workflow[];
};

/** The saved workflows. */
export function useWorkflows() {
  const [state, setState] = useState<WorkflowsState>({
    status: "loading",
    workflows: [],
  });

  const load = useCallback(async () => {
    try {
      const workflows = await invoke<Workflow[]>("workflow_list");
      setState({ status: "ready", workflows });
    } catch (e) {
      console.error("failed to list workflows", e);
      setState((prev) => ({ ...prev, status: "error" }));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async ({ id, ...draft }: WorkflowDraft) => {
    if (id === null) await invoke("workflow_create", draft);
    else await invoke("workflow_update", { workflow: { id, ...draft } });
    await load();
  };

  const remove = async (id: string) => {
    await invoke("workflow_delete", { id });
    await load();
  };

  return { ...state, save, remove };
}
