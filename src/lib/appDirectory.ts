import { invoke } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";

/** A path in the directory of the app, which differs during development. */
export async function appPath(...parts: string[]): Promise<string> {
  return join(await invoke<string>("app_directory_get"), ...parts);
}
