import { useEffect, useState } from "react";
import {
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  rename,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import { skillPath } from "./skills";

export const SKILL_MD = "SKILL.md";

export type SkillEntry = {
  name: string;
  // Relative to the skill, with "/" between its parts.
  path: string;
  isDirectory: boolean;
};

export type SkillFile = {
  // Null when it cannot be shown as text.
  content: string | null;
  // Why not.
  problem?: string;
};

// Not worth reading: these are never text.
const BINARY =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|pdf|zip|skill|gz|tgz|tar|7z|jar|ttf|otf|woff2?|eot|mp[34]|m4a|wav|ogg|mov|webm|docx?|xlsx?|pptx?|potx|pyc|so|dll|dylib|exe|wasm|node|db|sqlite3?)$/i;
const MAX_LENGTH = 1_000_000;

export function isHtml(path: string): boolean {
  return /\.html?$/i.test(path);
}

export function isMarkdown(path: string): boolean {
  return /\.(md|markdown)$/i.test(path);
}

/** What a directory of a skill contains; `directory` is "" for its root. */
export async function listSkillDirectory(
  skill: string,
  directory: string,
): Promise<SkillEntry[]> {
  const entries = await readDir(await skillPath(skill, directory));
  const visible = await Promise.all(
    entries
      // The app has no access to hidden files.
      .filter((e) => !e.name.startsWith("."))
      .map(async (e) => {
        const path = childOf(directory, e.name);
        return {
          name: e.name,
          path,
          isDirectory:
            e.isDirectory || (e.isSymlink && (await opens(skill, path))),
        };
      }),
  );
  return visible.sort(
    (a, b) =>
      Number(b.path === SKILL_MD) - Number(a.path === SKILL_MD) ||
      Number(b.isDirectory) - Number(a.isDirectory) ||
      a.name.localeCompare(b.name),
  );
}

async function opens(skill: string, directory: string): Promise<boolean> {
  try {
    await readDir(await skillPath(skill, directory));
    return true;
  } catch {
    return false;
  }
}

export async function readSkillFile(
  skill: string,
  path: string,
): Promise<SkillFile> {
  if (BINARY.test(path)) {
    return { content: null, problem: "この形式のファイルは表示できません" };
  }
  const content = await readTextFile(await skillPath(skill, path));
  // Bytes that are no text would be lost when the file is saved.
  if (/[\0\uFFFD]/.test(content)) {
    return { content: null, problem: "テキストではないため表示できません" };
  }
  if (content.length > MAX_LENGTH) {
    return { content: null, problem: "ファイルが大きすぎて表示できません" };
  }
  return { content };
}

export async function writeSkillFile(
  skill: string,
  path: string,
  content: string,
): Promise<void> {
  await writeTextFile(await skillPath(skill, path), content, {
    create: false,
  });
}

export class EntryExistsError extends Error {
  constructor(public readonly path: string) {
    super(`"${path}" already exists`);
    this.name = "EntryExistsError";
  }
}

/** The directory that contains the entry, "" for the root of the skill. */
export function parentOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("/"), 0));
}

/** The path of an entry in a directory, which is "" for the root. */
function childOf(directory: string, name: string): string {
  return directory ? `${directory}/${name}` : name;
}

/** Why a file or directory cannot have this name, null if it can. */
export function entryNameProblem(name: string): string | null {
  if (name.startsWith(".")) {
    return "「.」で始まる名前は使えません";
  }
  // Windows does not allow most of these, and skills are passed on.
  if (/[/\\:*?"<>|\p{Cc}]/u.test(name)) {
    return '名前に / \\ : * ? " < > | は使えません';
  }
  return null;
}

/** Creates an empty file or a directory in `parent`; returns its path. */
export async function createSkillEntry(
  skill: string,
  parent: string,
  name: string,
  isDirectory: boolean,
): Promise<string> {
  const path = childOf(parent, name);
  const target = await skillPath(skill, path);
  if (await exists(target)) throw new EntryExistsError(path);
  if (isDirectory) await mkdir(target);
  else await writeTextFile(target, "", { createNew: true });
  return path;
}

/** Gives an entry another name in the same directory; returns its new path. */
export async function renameSkillEntry(
  skill: string,
  path: string,
  name: string,
): Promise<string> {
  const next = childOf(parentOf(path), name);
  const target = await skillPath(skill, next);
  // Renaming would replace it without asking.
  if (await exists(target)) throw new EntryExistsError(next);
  await rename(await skillPath(skill, path), target);
  return next;
}

/** Deletes a file, or a directory with everything in it. */
export async function deleteSkillEntry(
  skill: string,
  path: string,
): Promise<void> {
  if (path === "") throw new Error("not an entry of the skill");
  await remove(await skillPath(skill, path), { recursive: true });
}

/** Whether `path` is the entry or, if that is a directory, inside it. */
export function isWithin(path: string, entry: string): boolean {
  return path === entry || path.startsWith(`${entry}/`);
}

/** Where `path` is after `from` was renamed to `to`. */
export function movedPath(path: string, from: string, to: string): string {
  return isWithin(path, from) ? to + path.slice(from.length) : path;
}

/**
 * The open file of a skill, null while it is being read. It is read again
 * whenever `revision` changes. `skill` is null when there is nothing to read.
 */
export function useSkillFile(
  skill: string | null,
  path: string,
  revision: number,
): [SkillFile | null, (file: SkillFile) => void] {
  const key = `${skill}/${path}`;
  const [loaded, setLoaded] = useState<{ key: string; file: SkillFile }>();

  useEffect(() => {
    if (skill === null) return;
    let stale = false;
    readSkillFile(skill, path)
      .catch((e): SkillFile => {
        console.error(`failed to read ${key}`, e);
        return { content: null, problem: "ファイルを読み込めませんでした" };
      })
      .then((file) => {
        if (!stale) setLoaded({ key, file });
      });
    return () => {
      stale = true;
    };
  }, [skill, path, key, revision]);

  return [
    loaded?.key === key ? loaded.file : null,
    (file) => setLoaded({ key, file }),
  ];
}
