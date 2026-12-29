import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { Button } from "@sun-asterisk/nova";
import { useToast } from "../../context/ToastContext";
import {
  deleteSkillEntry,
  isWithin,
  listSkillDirectory,
  movedPath,
  parentOf,
} from "../../lib/skillFiles";
import type { SkillEntry } from "../../lib/skillFiles";
import { ConfirmDialog } from "./ConfirmDialog";
import { NewEntryDialog, RenameDialog } from "./EntryNameDialog";
import { FileTreeMenu } from "./FileTreeMenu";
import type { MenuAction, MenuTarget } from "./FileTreeMenu";
import docIcon from "../../assets/skillroom/skill-doc.svg";

type Props = {
  skill: string;
  // Changes when the files may have changed.
  revision: number;
  openFile: string;
  isUnsaved: (path: string) => boolean;
  disabled: boolean;
  onOpen: (path: string) => void;
  onCreated: (path: string, isDirectory: boolean) => void;
  onRenamed: (from: string, to: string) => void;
  onDeleted: (path: string) => void;
};

/** The files of a skill. A directory is read when it is opened. */
export function FileTree({
  onCreated,
  onRenamed,
  onDeleted,
  ...props
}: Props) {
  const { skill, disabled } = props;
  const { showToast } = useToast();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [creating, setCreating] = useState<{
    isDirectory: boolean;
    // "" for the root of the skill.
    parent: string;
  } | null>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [renaming, setRenaming] = useState<SkillEntry | null>(null);
  const [deleting, setDeleting] = useState<SkillEntry | null>(null);

  const toggle = (directory: string) => {
    const next = new Set(expanded);
    if (!next.delete(directory)) next.add(directory);
    setExpanded(next);
  };

  const openMenu = (e: MouseEvent, entry: SkillEntry | null) => {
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
    else setDeleting(entry);
  };

  const confirmDelete = async ({ name, path }: SkillEntry) => {
    setDeleting(null);
    try {
      await deleteSkillEntry(skill, path);
      setExpanded(
        (prev) => new Set([...prev].filter((d) => !isWithin(d, path))),
      );
      onDeleted(path);
      showToast("success", `「${name}」を削除しました`);
    } catch (e) {
      console.error(`failed to delete ${skill}/${path}`, e);
      showToast("error", `「${name}」を削除できませんでした: ${String(e)}`);
    }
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
          onSelect={selectFromMenu}
          onClose={() => setMenu(null)}
        />
      )}
      {renaming && (
        <RenameDialog
          skill={skill}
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
      {deleting && (
        <ConfirmDialog
          title={`「${deleting.name}」を削除しますか？`}
          description={
            deleting.isDirectory
              ? "中のファイルもすべて削除されます。この操作は元に戻せません。"
              : "この操作は元に戻せません。"
          }
          action="削除"
          onConfirm={() => confirmDelete(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
      {creating && (
        <NewEntryDialog
          skill={skill}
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
  "onCreated" | "onRenamed" | "onDeleted"
> & {
  path: string;
  // The entry whose menu is open.
  menuPath: string | null;
  onMenu: (e: MouseEvent, entry: SkillEntry) => void;
  expanded: ReadonlySet<string>;
  onToggle: (directory: string) => void;
};

function Directory({ path, ...props }: DirectoryProps) {
  const { skill, revision, openFile, isUnsaved, disabled, onOpen } = props;
  const { expanded, menuPath, onToggle, onMenu } = props;
  // Null while loading.
  const [entries, setEntries] = useState<SkillEntry[] | "error" | null>(null);

  useEffect(() => {
    let stale = false;
    listSkillDirectory(skill, path)
      .catch((e) => {
        console.error(`failed to list ${skill}/${path}`, e);
        return "error" as const;
      })
      .then((next) => {
        if (!stale) setEntries(next);
      });
    return () => {
      stale = true;
    };
  }, [skill, path, revision]);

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
              <span className="file-tree-name">{entry.name}</span>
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
