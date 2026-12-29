import {
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  rename,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";
import { readAgent, writeAgent } from "./agents";
import {
  EntryExistsError,
  UNSUPPORTED,
  childOf,
  compareEntries,
  isBinary,
  textContent,
} from "./files";
import type { FileStore, FileTreeStore } from "./files";
import { skillPath } from "./skills";

export const SKILL_MD = "SKILL.md";

/** The files of a skill. */
export function skillStore(skill: string): FileTreeStore {
  const locate = (path: string) => skillPath(skill, path);

  const opens = async (directory: string): Promise<boolean> => {
    try {
      await readDir(await locate(directory));
      return true;
    } catch {
      return false;
    }
  };

  return {
    key: `skill/${skill}`,
    name: skill,
    // A skill is none without this file.
    isFixed: (path) => path === SKILL_MD,

    list: async (directory) => {
      const entries = await readDir(await locate(directory));
      const visible = await Promise.all(
        entries
          // The app has no access to hidden files.
          .filter((e) => !e.name.startsWith("."))
          .map(async (e) => {
            const path = childOf(directory, e.name);
            return {
              name: e.name,
              path,
              isDirectory: e.isDirectory || (e.isSymlink && (await opens(path))),
            };
          }),
      );
      return visible.sort(
        (a, b) =>
          Number(b.path === SKILL_MD) - Number(a.path === SKILL_MD) ||
          compareEntries(a, b),
      );
    },

    read: async (path) =>
      isBinary(path)
        ? UNSUPPORTED
        : textContent(await readTextFile(await locate(path))),

    write: async (path, content) =>
      writeTextFile(await locate(path), content, { create: false }),

    create: async (path, isDirectory) => {
      const target = await locate(path);
      if (await exists(target)) throw new EntryExistsError(path);
      if (isDirectory) await mkdir(target);
      else await writeTextFile(target, "", { createNew: true });
    },

    rename: async (from, to) => {
      const target = await locate(to);
      // Renaming would replace it without asking.
      if (await exists(target)) throw new EntryExistsError(to);
      await rename(await locate(from), target);
    },

    remove: async (path) => {
      if (path === "") throw new Error("not an entry of the skill");
      await remove(await locate(path), { recursive: true });
    },

    open: async (path) => openPath(await locate(path)),
  };
}

/** An agent, which is a single file. */
export function agentStore(agent: string): FileStore {
  return {
    key: `agent/${agent}`,
    name: agent,
    read: async () => textContent(await readAgent(agent)),
    write: (_, content) => writeAgent(agent, content),
  };
}
