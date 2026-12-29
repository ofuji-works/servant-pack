import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Mirrors `Todo` in src-tauri/src/core/todo.rs. */
export type Todo = {
  id: string;
  app: string;
  title: string;
  body: string;
  // In milliseconds since the epoch.
  receivedAt: number;
  // Null while it is open.
  doneAt: number | null;
};

/** Mirrors `Rule` in src-tauri/src/core/todo.rs. */
export type NotificationRule = {
  id: string;
  // Empty for any app.
  app: string;
  // Empty for any text.
  words: string[];
  enabled: boolean;
};

/** Mirrors `Listener` in src-tauri/src/core/notification.rs. */
export type NotificationListener = {
  status: "unsupported" | "listening" | "failed";
  // Those that showed something since the start, latest first.
  apps: string[];
};

type Loaded<T> = {
  status: "loading" | "error" | "ready";
  items: T[];
};

function useList<T>(command: string) {
  const [state, setState] = useState<Loaded<T>>({
    status: "loading",
    items: [],
  });
  const load = useCallback(async () => {
    try {
      setState({ status: "ready", items: await invoke<T[]>(command) });
    } catch (e) {
      console.error(`${command} failed`, e);
      setState((prev) => ({ ...prev, status: "error" }));
    }
  }, [command]);
  useEffect(() => {
    void load();
  }, [load]);

  /** Shows the state of the backend afterwards, also if it failed. */
  const change = async (command: string, args: Record<string, unknown>) => {
    try {
      await invoke(command, args);
    } finally {
      await load();
    }
  };
  return { ...state, load, change };
}

/** The notifications that the rules picked, newest first. */
export function useTodos() {
  const { status, items, load, change } = useList<Todo>("todo_list");
  useEffect(() => {
    const unlisten = listen("todos:changed", () => void load());
    // One may have come before the listener was there.
    void unlisten.then(load);
    return () => void unlisten.then((stop) => stop());
  }, [load]);

  return {
    status,
    todos: items,
    setDone: (id: string, done: boolean) =>
      change("todo_set_done", { id, done }),
    remove: (id: string) => change("todo_delete", { id }),
  };
}

export type TodosState = ReturnType<typeof useTodos>;

/** The rules that pick notifications, oldest first. */
export function useNotificationRules() {
  const { status, items, change } = useList<NotificationRule>(
    "notification_rule_list",
  );
  return {
    status,
    rules: items,
    create: (app: string, words: string[]) =>
      change("notification_rule_create", { app, words }),
    update: (rule: NotificationRule) =>
      change("notification_rule_update", { rule }),
    remove: (id: string) => change("notification_rule_delete", { id }),
  };
}

export async function readNotificationListener(): Promise<NotificationListener> {
  return invoke<NotificationListener>("notification_listener");
}
