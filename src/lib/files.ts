import { useEffect, useState } from "react";

export type FileEntry = {
  name: string;
  // Relative to the store, with "/" between its parts.
  path: string;
  isDirectory: boolean;
  // What to show when the name means nothing to the user.
  label?: string;
};

export type FileContent = {
  // Null when it cannot be edited as text.
  content: string | null;
  // For a picture or a PDF.
  bytes?: Uint8Array<ArrayBuffer>;
  // Why there is nothing to show.
  problem?: string;
};

/** Files in one place, such as a skill or the work directory. */
export type FileStore = {
  // Different for every place; also what the keys of its drafts begin with.
  key: string;
  // Shown to the user.
  name: string;
  read: (path: string) => Promise<FileContent>;
  // Fails if the file does not exist.
  write: (path: string, content: string) => Promise<void>;
};

/** A store that can be browsed. A directory is "" for the root. */
export type FileTreeStore = FileStore & {
  // The directories to show the content of at first.
  expanded?: string[];
  list: (directory: string) => Promise<FileEntry[]>;
  // These two throw an EntryExistsError rather than replace something.
  create: (path: string, isDirectory: boolean) => Promise<void>;
  rename: (from: string, to: string) => Promise<void>;
  // Deletes a file, or a directory with everything in it.
  remove: (path: string) => Promise<void>;
  // Opens a file in another app, usually the browser.
  open: (path: string) => Promise<void>;
  // Whether an entry must keep its name and place.
  isFixed?: (path: string) => boolean;
};

export class EntryExistsError extends Error {
  constructor(public readonly path: string) {
    super(`"${path}" already exists`);
    this.name = "EntryExistsError";
  }
}

export const UNSUPPORTED: FileContent = {
  content: null,
  problem: "この形式のファイルは表示できません",
};

const TOO_LARGE: FileContent = {
  content: null,
  problem: "ファイルが大きすぎて表示できません",
};

// Not worth reading: these are never text.
const BINARY =
  /\.(png|jpe?g|gif|webp|avif|ico|bmp|pdf|zip|skill|gz|tgz|tar|7z|jar|ttf|otf|woff2?|eot|mp[34]|m4a|wav|ogg|mov|webm|docx?|xlsx?|pptx?|potx|pyc|so|dll|dylib|exe|wasm|node|db|sqlite3?)$/i;
const MAX_LENGTH = 1_000_000;

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
};

function extensionOf(path: string): string {
  return /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? "";
}

export function isHtml(path: string): boolean {
  return /\.html?$/i.test(path);
}

export function isMarkdown(path: string): boolean {
  return /\.(md|markdown)$/i.test(path);
}

export function isPdf(path: string): boolean {
  return extensionOf(path) === "pdf";
}

/** The media type of a picture, null for anything else. */
export function imageType(path: string): string | null {
  return IMAGE_TYPES[extensionOf(path)] ?? null;
}

export function isBinary(path: string): boolean {
  return BINARY.test(path);
}

/** Why a text cannot be shown, or the text itself. */
export function textContent(content: string): FileContent {
  // Bytes that are no text would be lost when the file is saved.
  if (/[\0\uFFFD]/.test(content)) {
    return { content: null, problem: "テキストではないため表示できません" };
  }
  return content.length > MAX_LENGTH ? TOO_LARGE : { content };
}

export function tooLarge(): FileContent {
  return TOO_LARGE;
}

/** The directory that contains the entry, "" for the root. */
export function parentOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("/"), 0));
}

/** The path of an entry in a directory, which is "" for the root. */
export function childOf(directory: string, name: string): string {
  return directory ? `${directory}/${name}` : name;
}

/** Why a file or directory cannot have this name, null if it can. */
export function entryNameProblem(name: string): string | null {
  if (name.startsWith(".")) {
    return "「.」で始まる名前は使えません";
  }
  // Windows does not allow most of these, and files are passed on.
  if (/[/\\:*?"<>|\p{Cc}]/u.test(name)) {
    return '名前に / \\ : * ? " < > | は使えません';
  }
  return null;
}

/** Whether `path` is the entry or, if that is a directory, inside it. */
export function isWithin(path: string, entry: string): boolean {
  return path === entry || path.startsWith(`${entry}/`);
}

/** Where `path` is after `from` was renamed to `to`. */
export function movedPath(path: string, from: string, to: string): string {
  return isWithin(path, from) ? to + path.slice(from.length) : path;
}

/** The order of entries: directories first, then by name. */
export function compareEntries(a: FileEntry, b: FileEntry): number {
  return (
    Number(b.isDirectory) - Number(a.isDirectory) ||
    a.name.localeCompare(b.name)
  );
}

function isSame(a: FileContent, b: FileContent): boolean {
  if (a.content !== b.content || a.problem !== b.problem) return false;
  const [x, y] = [a.bytes, b.bytes];
  return x === y || (!!x && x.length === y?.length && x.every((v, i) => v === y[i]));
}

/**
 * The open file, null while it is being read or when none is open. It is read
 * again whenever `revision` changes.
 */
export function useFile(
  store: FileStore,
  path: string | null,
  revision: number,
): [FileContent | null, (file: FileContent) => void] {
  const key = path === null ? null : `${store.key}/${path}`;
  const [loaded, setLoaded] = useState<{ key: string; file: FileContent }>();

  useEffect(() => {
    if (path === null || key === null) return;
    let stale = false;
    store
      .read(path)
      .catch((e): FileContent => {
        console.error(`failed to read ${key}`, e);
        return { content: null, problem: "ファイルを読み込めませんでした" };
      })
      .then((file) => {
        if (stale) return;
        setLoaded((prev) =>
          // A PDF would jump back to its first page.
          prev?.key === key && isSame(prev.file, file) ? prev : { key, file },
        );
      });
    return () => {
      stale = true;
    };
    // The key stands for the store.
  }, [path, key, revision]);

  return [
    loaded && loaded.key === key ? loaded.file : null,
    (file) => key !== null && setLoaded({ key, file }),
  ];
}
