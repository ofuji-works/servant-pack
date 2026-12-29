import { invoke } from "@tauri-apps/api/core";
import {
  EntryExistsError,
  UNSUPPORTED,
  childOf,
  compareEntries,
  imageType,
  isBinary,
  isPdf,
  textContent,
  tooLarge,
} from "./files";
import type { FileContent, FileEntry, FileTreeStore } from "./files";

/** Mirrors `RootName` in src-tauri/.../command/core/files.rs. */
export type WorkRoot = "work" | "sessions";

// What the sessions make is kept here in the directory of the app.
const SESSIONS = "sessions";

const DATE = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Says when a session began, which is all that its name consists of. */
function sessionLabel(name: string): string | undefined {
  return /^\d{13}$/.test(name)
    ? `${DATE.format(Number(name))} のセッション`
    : undefined;
}

/** The files that Claude Code works with, or those that its sessions made. */
export function workStore(
  root: WorkRoot,
  directory: string,
  name: string,
  // Whether it is the directory of the app, which has the sessions in it.
  isAppDirectory: boolean,
): FileTreeStore {
  const call = async <T,>(
    command: string,
    args: Record<string, unknown>,
  ): Promise<T> => invoke<T>(command, { rootName: root, ...args });

  const change = async (
    command: string,
    target: string,
    args: Record<string, unknown>,
  ) => {
    try {
      await call(command, args);
    } catch (e) {
      throw e === "exists" ? new EntryExistsError(target) : e;
    }
  };

  const read = async (path: string): Promise<FileContent> => {
    const isImage = imageType(path) !== null;
    if (isBinary(path) && !isImage && !isPdf(path)) return UNSUPPORTED;
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = new Uint8Array(await call<ArrayBuffer>("file_read", { path }));
    } catch (e) {
      if (e === "too_large") return tooLarge();
      throw e;
    }
    if (isBinary(path)) return { content: null, bytes };
    const text = textContent(
      // The mark at the beginning has to be there again after saving.
      new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes),
    );
    // An SVG is both a picture and text.
    return isImage ? { ...text, bytes } : text;
  };

  const sessions = root === "sessions" ? "" : isAppDirectory ? SESSIONS : null;

  return {
    key: `${root}/${directory}`,
    name,
    expanded: sessions ? [sessions] : undefined,

    list: async (directory) => {
      const entries = (
        await call<Pick<FileEntry, "name" | "isDirectory">[]>("file_list", {
          directory,
        })
      ).map((e): FileEntry => ({ ...e, path: childOf(directory, e.name) }));
      if (directory !== sessions) return entries.sort(compareEntries);
      return entries
        .map((e) => ({ ...e, label: sessionLabel(e.name) }))
        .sort((a, b) =>
          // The latest session first.
          a.label && b.label
            ? Number(b.name) - Number(a.name)
            : compareEntries(a, b),
        );
    },

    read,
    write: (path, content) => call("file_write", { path, content }),
    create: (path, isDirectory) =>
      change("file_create", path, { path, isDirectory }),
    rename: (from, to) => change("file_rename", to, { from, to }),
    remove: (path) => call("file_remove", { path }),
    open: (path) => call("file_open", { path }),
  };
}
