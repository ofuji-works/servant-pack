import { Suspense, lazy } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Badge, Button, IconTrash } from "@sun-asterisk/nova";
import { isChanged } from "../../lib/drafts";
import type { Draft } from "../../lib/drafts";
import {
  parseFrontmatterField,
  withoutFrontmatter,
} from "../../lib/frontmatter";
import { isHtml, isMarkdown } from "../../lib/skillFiles";
import type { SkillFile } from "../../lib/skillFiles";
import { Markdown } from "../Markdown";
import checkIcon from "../../assets/skillroom/wf-check.svg";
import editIcon from "../../assets/skillroom/wf-edit.svg";

// The editor is large and only needed once something is edited.
const MarkdownEditor = lazy(() => import("./MarkdownEditor"));

type Props = {
  name: string;
  version: string | null;
  // The files to choose from, for a skill. An agent is a single file.
  tree: ReactNode;
  path: string;
  // Null while it is being read.
  file: SkillFile | null;
  // Null unless the file is being edited.
  draft: Draft | null;
  // While it is being saved, or a question about it is open.
  locked: boolean;
  onEdit: () => void;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onOpenInBrowser: () => void;
  onDelete: () => void;
};

/** What a skill or an agent consists of, with an editor for its files. */
export function ExtensionDetail({
  name,
  version,
  tree,
  path,
  file,
  draft,
  locked,
  onEdit,
  onChange,
  onSave,
  onCancel,
  onOpenInBrowser,
  onDelete,
}: Props) {
  const canSave = draft !== null && isChanged(draft) && !locked;

  const saveByKey = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== "s" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    if (canSave) onSave();
  };

  const fileActions = draft ? (
    <>
      <Button
        variant="plain"
        className="wf-button"
        disabled={locked}
        onClick={onCancel}
      >
        キャンセル
      </Button>
      <Button
        variant="plain"
        className="wf-button-primary"
        title="Ctrl+S でも保存できます"
        disabled={!canSave}
        onClick={onSave}
      >
        <img src={checkIcon} alt="" />
        保存
      </Button>
    </>
  ) : (
    <>
      {isHtml(path) && (
        <Button
          variant="plain"
          className="wf-button"
          onClick={onOpenInBrowser}
        >
          ブラウザで開く
        </Button>
      )}
      <Button
        variant="plain"
        className="wf-button"
        disabled={!file || file.content === null}
        onClick={onEdit}
      >
        <img src={editIcon} alt="" />
        編集
      </Button>
    </>
  );

  return (
    <section
      className="wf-panel ext-detail"
      aria-label={name}
      onKeyDown={draft ? saveByKey : undefined}
    >
      <header className="ext-detail-header">
        <h3>{name}</h3>
        {version && (
          <Badge variant="label" className="count-badge">
            v{version.replace(/^v/i, "")}
          </Badge>
        )}
        <div className="ext-actions">
          {!tree && fileActions}
          {!draft && (
            <Button
              variant="plain"
              className="wf-button wf-button-danger"
              onClick={onDelete}
            >
              <IconTrash />
              削除
            </Button>
          )}
        </div>
      </header>
      <div className="ext-files">
        {tree}
        <div className="ext-file">
          {tree && (
            <div className="ext-file-bar">
              <span title={path}>{path}</span>
              <div className="ext-actions">{fileActions}</div>
            </div>
          )}
          {draft ? (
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
                onChange={onChange}
              />
            </Suspense>
          ) : (
            // Starts every file at its top.
            file && <Preview key={path} path={path} file={file} />
          )}
        </div>
      </div>
    </section>
  );
}

function Preview({ path, file }: { path: string; file: SkillFile }) {
  const { content, problem } = file;
  if (content === null) {
    return <p className="wf-message ext-loading">{problem}</p>;
  }
  if (isHtml(path)) {
    return (
      // The page may run scripts, but without this app's origin.
      <div className="run-preview">
        <iframe
          title={path}
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={content}
        />
      </div>
    );
  }
  if (!isMarkdown(path)) {
    return (
      <pre className="ext-detail-body ext-source" tabIndex={0}>
        {content}
      </pre>
    );
  }
  const description = parseFrontmatterField(content, "description");
  const body = withoutFrontmatter(content).trim();
  return (
    // Focusable so that the keyboard can scroll it.
    <div className="ext-detail-body" tabIndex={0}>
      {description && <p className="ext-description">{description}</p>}
      {body ? (
        <Markdown>{body}</Markdown>
      ) : (
        <p className="wf-message">本文はありません</p>
      )}
    </div>
  );
}
