import { useEffect, useState } from "react";
import { Button } from "@sun-asterisk/nova";
import { listSkillDirectory } from "../../lib/skillFiles";
import type { SkillEntry } from "../../lib/skillFiles";
import docIcon from "../../assets/skillroom/skill-doc.svg";

type Props = {
  skill: string;
  // Changes when the files may have changed.
  revision: number;
  openFile: string;
  isUnsaved: (path: string) => boolean;
  disabled: boolean;
  onOpen: (path: string) => void;
};

/** The files of a skill. A directory is read when it is opened. */
export function FileTree(props: Props) {
  return (
    <nav className="file-tree" aria-label="ファイル">
      <Directory {...props} path="" />
    </nav>
  );
}

function Directory({ path, ...props }: Props & { path: string }) {
  const { skill, revision, openFile, isUnsaved, disabled, onOpen } = props;
  // Null while loading.
  const [entries, setEntries] = useState<SkillEntry[] | "error" | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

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

  const toggle = (directory: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(directory)) next.add(directory);
      return next;
    });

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
              disabled={disabled}
              onClick={() =>
                entry.isDirectory ? toggle(entry.path) : onOpen(entry.path)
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
