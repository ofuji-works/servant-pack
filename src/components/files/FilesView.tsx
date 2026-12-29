import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@sun-asterisk/nova";
import type { Drafts } from "../../lib/drafts";
import { useWorkDirectory } from "../../lib/workDirectory";
import { workStore } from "../../lib/workFiles";
import type { WorkRoot } from "../../lib/workFiles";
import { FileBrowser } from "./FileBrowser";

const ROOTS: { value: WorkRoot; label: string }[] = [
  { value: "work", label: "作業ディレクトリ" },
  { value: "sessions", label: "成果物" },
];

type Props = {
  // Changes when Claude Code may have changed files.
  runsRevision: number;
  // Kept by the owner, so that they survive a visit to another view.
  drafts: Drafts;
  onDraftsChange: (update: (drafts: Drafts) => Drafts) => void;
};

/** The files in the work directory, and what the sessions have made. */
export function FilesView({ runsRevision, ...drafts }: Props) {
  const { directory } = useWorkDirectory();
  const [chosenRoot, setChosenRoot] = useState<WorkRoot>("work");
  const [paths, setPaths] = useState<Record<string, string | null>>({});
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    // The files may have been changed outside the app in the meantime.
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  // The app's own directory has the sessions in it.
  const root = directory?.chosen ? chosenRoot : "work";
  const store = useMemo(
    () =>
      directory &&
      workStore(
        root,
        directory.path,
        ROOTS.find((r) => r.value === root)?.label ?? "",
        !directory.chosen,
      ),
    [directory, root],
  );

  if (!directory || !store) return null;
  const missing = root === "work" && !directory.exists;

  const title = (
    <>
      <h3>ファイル</h3>
      {directory.chosen && (
        <div className="file-roots" role="group" aria-label="表示する場所">
          {ROOTS.map(({ value, label }) => (
            <Button
              key={value}
              variant="plain"
              className="file-root"
              aria-pressed={value === root}
              onClick={() => setChosenRoot(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {root === "work" && (
        <p className="file-place" title={directory.path}>
          {directory.path}
        </p>
      )}
    </>
  );

  return (
    <div className="ext-view" role="region" aria-label="ファイル">
      {missing ? (
        <section className="wf-panel ext-detail" aria-label="ファイル">
          <header className="ext-detail-header">{title}</header>
          <p className="wf-message file-none">
            作業ディレクトリが見つかりません。「設定」で選び直してください。
          </p>
        </section>
      ) : (
        <FileBrowser
          key={store.key}
          label="ファイル"
          title={title}
          store={store}
          path={paths[store.key] ?? null}
          onOpen={(path) =>
            setPaths((prev) => ({ ...prev, [store.key]: path }))
          }
          deletable
          revision={revision + runsRevision}
          onFilesChange={refresh}
          {...drafts}
        />
      )}
    </div>
  );
}
