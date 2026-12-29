import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Mirrors `WorkDirectory` in src-tauri/.../command/core/work_directory.rs. */
export type WorkDirectory = {
  path: string;
  // False while it is the app's own directory.
  chosen: boolean;
  // The user may have removed or renamed it.
  exists: boolean;
};

/** Where new sessions work. `null` until it is known. */
export function useWorkDirectory() {
  const [directory, setDirectory] = useState<WorkDirectory | null>(null);

  const load = useCallback(async () => {
    try {
      setDirectory(await invoke<WorkDirectory>("work_directory_get"));
    } catch (e) {
      console.error("failed to read the work directory", e);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** `null` goes back to the app's own directory. */
  const choose = async (path: string | null) => {
    await invoke("work_directory_set", { path });
    await load();
  };

  return { directory, choose };
}
