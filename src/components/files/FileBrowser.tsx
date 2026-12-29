import { Suspense, lazy, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Button, IconTrash } from "@sun-asterisk/nova";
import { useToast } from "../../context/ToastContext";
import { draftKey, fileContent, isChanged, newDraft } from "../../lib/drafts";
import type { Draft, Drafts } from "../../lib/drafts";
import {
  isHtml,
  isMarkdown,
  isWithin,
  movedPath,
  useFile,
} from "../../lib/files";
import type { FileEntry, FileStore, FileTreeStore } from "../../lib/files";
import { ConfirmDialog } from "../settings/ConfirmDialog";
import { FilePreview } from "./FilePreview";
import { FileTree } from "./FileTree";
import checkIcon from "../../assets/skillroom/wf-check.svg";
import editIcon from "../../assets/skillroom/wf-edit.svg";

// The editor is large and only needed once something is edited.
const MarkdownEditor = lazy(() => import("./MarkdownEditor"));

type Props = {
  label: string;
  title: ReactNode;
  // Next to the title, unless a file is being edited.
  actions?: ReactNode;
  // Shows a tree to choose from if it can be browsed.
  store: FileStore | FileTreeStore;
  // Null while no file is open.
  path: string | null;
  onOpen: (path: string | null) => void;
  // Whether to offer to delete the open file outside of the tree, too.
  deletable?: boolean;
  // Changes when the files may have changed.
  revision: number;
  // Called after files were created, renamed, deleted or saved.
  onFilesChange: () => void | Promise<void>;
  // Kept by the owner, so that they survive a visit to another view.
  drafts: Drafts;
  onDraftsChange: (update: (drafts: Drafts) => Drafts) => void;
};

/** Files with a preview and an editor for the open one. */
export function FileBrowser({
  label,
  title,
  actions,
  store,
  path,
  onOpen,
  deletable = false,
  revision,
  onFilesChange,
  drafts,
  onDraftsChange,
}: Props) {
  const { showToast } = useToast();
  const [file, setFile] = useFile(store, path, revision);
  const [saving, setSaving] = useState(false);
  // What to ask about the draft on screen.
  const [question, setQuestion] = useState<"discard" | "overwrite" | null>(
    null,
  );
  const [deleting, setDeleting] = useState<FileEntry | null>(null);

  const tree = "list" in store ? store : null;
  const key = draftKey(store.key, path ?? "");
  const draft = path === null ? undefined : drafts[key];
  const locked = saving || question !== null;
  const canSave = draft !== undefined && isChanged(draft) && !locked;

  const setDraft = (next: Draft | null) =>
    onDraftsChange(({ [key]: _, ...rest }) =>
      next ? { ...rest, [key]: next } : rest,
    );

  const save = async (overwrite: boolean) => {
    if (!draft || path === null) return;
    setSaving(true);
    try {
      // Claude or another editor may have changed the file in the meantime.
      if (!overwrite && (await store.read(path)).content !== draft.base) {
        setQuestion("overwrite");
        return;
      }
      await store.write(path, fileContent(draft));
      setFile(await store.read(path));
      await onFilesChange();
      setDraft(null);
      showToast("success", `「${path}」を保存しました`);
    } catch (e) {
      console.error(`failed to save ${key}`, e);
      showToast("error", `「${path}」を保存できませんでした: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const stopEditing = () => {
    if (!draft) return;
    if (isChanged(draft)) setQuestion("discard");
    else setDraft(null);
  };

  const saveByKey = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== "s" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    if (canSave) void save(false);
  };

  const openOutside = async () => {
    if (!tree || path === null) return;
    try {
      await tree.open(path);
    } catch (e) {
      console.error(`failed to open ${key}`, e);
      showToast("error", `「${path}」を開けませんでした`);
    }
  };

  const created = (created: string, isDirectory: boolean) => {
    void onFilesChange();
    if (isDirectory) return;
    // An empty file has nothing to show: start writing.
    onDraftsChange((drafts) => ({
      [draftKey(store.key, created)]: newDraft(""),
      ...drafts,
    }));
    onOpen(created);
  };

  const renamed = (from: string, to: string) => {
    void onFilesChange();
    // Unsaved text moves along with its file.
    const [old, next] = [from, to].map((path) => draftKey(store.key, path));
    onDraftsChange((drafts) =>
      Object.fromEntries(
        Object.entries(drafts).map(([key, draft]) => [
          movedPath(key, old, next),
          draft,
        ]),
      ),
    );
    if (path !== null) onOpen(movedPath(path, from, to));
  };

  const confirmDelete = async (entry: FileEntry) => {
    setDeleting(null);
    if (!tree) return;
    const name = entry.label ?? entry.name;
    try {
      await tree.remove(entry.path);
      const old = draftKey(store.key, entry.path);
      onDraftsChange((drafts) =>
        Object.fromEntries(
          Object.entries(drafts).filter(([key]) => !isWithin(key, old)),
        ),
      );
      if (path !== null && isWithin(path, entry.path)) onOpen(null);
      showToast("success", `「${name}」を削除しました`);
    } catch (e) {
      console.error(`failed to delete ${store.key}/${entry.path}`, e);
      showToast("error", `「${name}」を削除できませんでした: ${String(e)}`);
    }
    void onFilesChange();
  };

  const fileActions = draft ? (
    <>
      <Button
        variant="plain"
        className="wf-button"
        disabled={locked}
        onClick={stopEditing}
      >
        キャンセル
      </Button>
      <Button
        variant="plain"
        className="wf-button-primary"
        title="Ctrl+S でも保存できます"
        disabled={!canSave}
        onClick={() => save(false)}
      >
        <img src={checkIcon} alt="" />
        保存
      </Button>
    </>
  ) : (
    path !== null && (
      <>
        {tree && (isHtml(path) || file?.bytes) && (
          <Button variant="plain" className="wf-button" onClick={openOutside}>
            {isHtml(path) ? "ブラウザで開く" : "別のアプリで開く"}
          </Button>
        )}
        {file?.content !== null && (
          <Button
            variant="plain"
            className="wf-button"
            disabled={!file}
            onClick={() =>
              file &&
              file.content !== null &&
              setDraft(newDraft(file.content))
            }
          >
            <img src={editIcon} alt="" />
            編集
          </Button>
        )}
        {deletable && (
          <Button
            variant="plain"
            className="wf-button wf-button-danger"
            onClick={() =>
              setDeleting({
                name: path.slice(path.lastIndexOf("/") + 1),
                path,
                isDirectory: false,
              })
            }
          >
            <IconTrash />
            削除
          </Button>
        )}
      </>
    )
  );

  return (
    <section
      className="wf-panel ext-detail"
      aria-label={label}
      onKeyDown={draft ? saveByKey : undefined}
    >
      <header className="ext-detail-header">
        {title}
        <div className="ext-actions">
          {!tree && fileActions}
          {!draft && actions}
        </div>
      </header>
      <div className="ext-files">
        {tree && (
          <FileTree
            store={tree}
            revision={revision}
            openFile={path}
            isUnsaved={(path) => {
              const draft = drafts[draftKey(store.key, path)];
              return draft !== undefined && isChanged(draft);
            }}
            disabled={saving}
            onOpen={onOpen}
            onCreated={created}
            onRenamed={renamed}
            onDelete={setDeleting}
          />
        )}
        <div className="ext-file">
          {tree && path !== null && (
            <div className="ext-file-bar">
              <span title={path}>{path}</span>
              <div className="ext-actions">{fileActions}</div>
            </div>
          )}
          {path === null ? (
            <p className="wf-message file-none">
              左の一覧からファイルを選ぶと、ここに表示されます。
            </p>
          ) : draft ? (
            <Suspense
              fallback={<p className="wf-message ext-loading">読み込み中…</p>}
            >
              <MarkdownEditor
                // Undo must not bring back the text of another file.
                key={path}
                label={`${path}の編集`}
                markdown={isMarkdown(path)}
                value={draft.text}
                readOnly={locked}
                onChange={(text) => setDraft({ ...draft, text })}
              />
            </Suspense>
          ) : (
            // Starts every file at its top.
            file && <FilePreview key={path} path={path} file={file} />
          )}
        </div>
      </div>

      {deleting && (
        <ConfirmDialog
          title={`「${deleting.label ?? deleting.name}」を削除しますか？`}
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
      {question === "discard" && (
        <ConfirmDialog
          title="編集内容を破棄しますか？"
          description="保存していない変更は失われます。"
          action="破棄"
          onConfirm={() => {
            setQuestion(null);
            setDraft(null);
          }}
          onCancel={() => setQuestion(null)}
        />
      )}
      {question === "overwrite" && (
        <ConfirmDialog
          title="ファイルが別の場所で変更されています"
          description="編集を始めた後に、アプリの外か Claude が変更しました。上書きすると、その変更は失われます。"
          action="上書き"
          onConfirm={() => {
            setQuestion(null);
            void save(true);
          }}
          onCancel={() => setQuestion(null)}
        />
      )}
    </section>
  );
}
