import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { Button } from "@sun-asterisk/nova";
import { movedPath, parentOf } from "../../lib/files";
import type { FileEntry, FileTreeStore } from "../../lib/files";
import { NewEntryDialog, RenameDialog } from "./EntryNameDialog";
import { FileTreeMenu } from "./FileTreeMenu";
import type { MenuAction, MenuTarget } from "./FileTreeMenu";
import docIcon from "../../assets/skillroom/skill-doc.svg";

type Props = {
  store: FileTreeStore;
  // Changes when the files may have changed.
  revision: number;
  openFile: string | null;
  isUnsaved: (path: string) => boolean;
  disabled: boolean;
  onOpen: (path: string) => void;
  onCreated: (path: string, isDirectory: boolean) => void;
  onRenamed: (from: string, to: string) => void;
  onDelete: (entry: FileEntry) => void;
};

/** The files of a store. A directory is read when it is opened. */
export function FileTree({
  onCreated,
  onRenamed,
  onDelete,
  ...props
}: Props) {
  const { store, disabled } = props;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    new Set(store.expanded),
  );
  const [creating, setCreating] = useState<{
    isDirectory: boolean;
    // "" for the root.
    parent: string;
  } | null>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [renaming, setRenaming] = useState<FileEntry | null>(null);

  const toggle = (directory: string) => {
    const next = new Set(expanded);
    if (!next.delete(directory)) next.add(directory);
    setExpanded(next);
  };

  const openMenu = (e: MouseEvent, entry: FileEntry | null) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setMenu({ entry, x: e.clientX, y: e.clientY });
  };

  const selectFromMenu = (action: MenuAction) => {
    const entry = menu?.entry ?? null;
    setMenu(null);
    if (action === "file" || action === "directory") {
      const parent =
        entry === null
          ? ""
          : entry.isDirectory
            ? entry.path
            : parentOf(entry.path);
      setCreating({ isDirectory: action === "directory", parent });
    } else if (action === "rename") setRenaming(entry);
    else if (entry) onDelete(entry);
  };

  return (
    <nav className="file-tree" aria-label="ファイル">
      <div className="file-tree-bar">
        <Button
          variant="plain"
          className="file-tree-add"
          aria-label="ファイルを追加"
          disabled={disabled}
          onClick={() => setCreating({ isDirectory: false, parent: "" })}
        >
          ＋ ファイル
        </Button>
        <Button
          variant="plain"
          className="file-tree-add"
          aria-label="フォルダを追加"
          disabled={disabled}
          onClick={() => setCreating({ isDirectory: true, parent: "" })}
        >
          ＋ フォルダ
        </Button>
      </div>
      <div className="file-tree-list" onContextMenu={(e) => openMenu(e, null)}>
        <Directory
          {...props}
          path=""
          expanded={expanded}
          menuPath={menu?.entry?.path ?? null}
          onToggle={toggle}
          onMenu={openMenu}
        />
      </div>
      {menu && (
        <FileTreeMenu
          // Another place needs another anchor.
          key={`${menu.x},${menu.y}`}
          target={menu}
          fixed={menu.entry !== null && !!store.isFixed?.(menu.entry.path)}
          onSelect={selectFromMenu}
          onClose={() => setMenu(null)}
        />
      )}
      {renaming && (
        <RenameDialog
          store={store}
          entry={renaming}
          onRenamed={(to) => {
            const from = renaming.path;
            setRenaming(null);
            setExpanded(
              (prev) => new Set([...prev].map((d) => movedPath(d, from, to))),
            );
            onRenamed(from, to);
          }}
          onCancel={() => setRenaming(null)}
        />
      )}
      {creating && (
        <NewEntryDialog
          store={store}
          {...creating}
          onCreated={(path) => {
            const { isDirectory, parent } = creating;
            setCreating(null);
            // Show it, and what is in it.
            setExpanded((prev) => {
              const next = new Set(prev);
              if (parent) next.add(parent);
              if (isDirectory) next.add(path);
              return next;
            });
            onCreated(path, isDirectory);
          }}
          onCancel={() => setCreating(null)}
        />
      )}
    </nav>
  );
}

type DirectoryProps = Omit<
  Props,
  "onCreated" | "onRenamed" | "onDelete"
> & {
  path: string;
  // The entry whose menu is open.
  menuPath: string | null;
  onMenu: (e: MouseEvent, entry: FileEntry) => void;
  expanded: ReadonlySet<string>;
  onToggle: (directory: string) => void;
};

function Directory({ path, ...props }: DirectoryProps) {
  const { store, revision, openFile, isUnsaved, disabled, onOpen } = props;
  const { expanded, menuPath, onToggle, onMenu } = props;
  // Null while loading.
  const [entries, setEntries] = useState<FileEntry[] | "error" | null>(null);

  useEffect(() => {
    let stale = false;
    store
      .list(path)
      .catch((e) => {
        console.error(`failed to list ${store.key}/${path}`, e);
        return "error" as const;
      })
      .then((next) => {
        if (!stale) setEntries(next);
      });
    return () => {
      stale = true;
    };
    // The key stands for the store.
  }, [store.key, path, revision]);

  if (entries === null) return null;
  if (entries === "error" || entries.length === 0) {
    return (
      <p className="file-tree-message">
        {entries === "error" ? "読み込めませんでした" : "空のフォルダ"}
      </p>
    );
  }
  return (
    <ul>
      {entries.map((entry) => {
        const isOpen = expanded.has(entry.path);
        return (
          <li key={entry.path}>
            <Button
              variant="plain"
              className="file-tree-item"
              title={entry.path}
              aria-expanded={entry.isDirectory ? isOpen : undefined}
              aria-current={entry.path === openFile || undefined}
              data-menu-open={entry.path === menuPath || undefined}
              disabled={disabled}
              onContextMenu={(e) => onMenu(e, entry)}
              onClick={() =>
                entry.isDirectory ? onToggle(entry.path) : onOpen(entry.path)
              }
            >
              {entry.isDirectory ? (
                <span className="file-tree-arrow" aria-hidden />
              ) : (
                <img src={docIcon} alt="" />
              )}
              <span className="file-tree-name">{entry.label ?? entry.name}</span>
              {!entry.isDirectory && isUnsaved(entry.path) && (
                <span
                  className="file-tree-unsaved"
                  role="img"
                  aria-label="未保存"
                />
              )}
            </Button>
            {entry.isDirectory && isOpen && (
              <Directory {...props} path={entry.path} />
            )}
          </li>
        );
      })}
    </ul>
  );
}
