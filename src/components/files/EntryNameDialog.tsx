import { useId, useState } from "react";
import { Input } from "@sun-asterisk/nova";
import {
  EntryExistsError,
  childOf,
  entryNameProblem,
  parentOf,
} from "../../lib/files";
import type { FileEntry, FileTreeStore } from "../../lib/files";
import { FormDialog } from "../FormDialog";

type NewEntryDialogProps = {
  store: FileTreeStore;
  isDirectory: boolean;
  // The directory to create it in, "" for the root.
  parent: string;
  onCreated: (path: string) => void;
  onCancel: () => void;
};

/** Asks for the name of a new file or directory, and creates it. */
export function NewEntryDialog({
  store,
  isDirectory,
  parent,
  onCreated,
  onCancel,
}: NewEntryDialogProps) {
  const label = isDirectory ? "フォルダ" : "ファイル";
  return (
    <EntryNameDialog
      title={`${label}を追加`}
      lead={
        parent
          ? `「${store.name}」の「${parent}」フォルダの中に追加します。`
          : `「${store.name}」の直下に追加します。`
      }
      summary={
        isDirectory
          ? "空のフォルダを作ります。"
          : "追加すると、そのまま編集できます。"
      }
      label={`${label}名`}
      placeholder={isDirectory ? "assets" : "template.html"}
      initial=""
      action="追加"
      onSubmit={async (name) => {
        const path = childOf(parent, name);
        await store.create(path, isDirectory);
        onCreated(path);
      }}
      onCancel={onCancel}
    />
  );
}

type RenameDialogProps = {
  store: FileTreeStore;
  entry: FileEntry;
  onRenamed: (path: string) => void;
  onCancel: () => void;
};

/** Asks for a new name for a file or directory, and renames it. */
export function RenameDialog({
  store,
  entry,
  onRenamed,
  onCancel,
}: RenameDialogProps) {
  return (
    <EntryNameDialog
      title="名前を変更"
      lead={`「${entry.path}」の新しい名前を入力してください。`}
      summary="中身は変わりません。"
      label="新しい名前"
      initial={entry.name}
      // The extension usually stays.
      selectionEnd={
        entry.isDirectory || !entry.name.includes(".")
          ? entry.name.length
          : entry.name.lastIndexOf(".")
      }
      action="変更"
      onSubmit={async (value) => {
        const path = childOf(parentOf(entry.path), value);
        await store.rename(entry.path, path);
        onRenamed(path);
      }}
      onCancel={onCancel}
    />
  );
}

type Props = {
  title: string;
  lead: string;
  summary: string;
  label: string;
  placeholder?: string;
  initial: string;
  // How much of the initial value to select.
  selectionEnd?: number;
  // What the button that goes ahead says.
  action: string;
  onSubmit: (value: string) => Promise<void>;
  onCancel: () => void;
};

function EntryNameDialog({
  title,
  lead,
  summary,
  label,
  placeholder,
  initial,
  selectionEnd,
  action,
  onSubmit,
  onCancel,
}: Props) {
  const fieldId = useId();
  const [input, setInput] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const value = input.trim();

  const submit = async () => {
    const problem = entryNameProblem(value);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(value);
    } catch (e) {
      console.error(`${title} failed: ${value}`, e);
      setError(
        e instanceof EntryExistsError
          ? "同じ名前のファイルかフォルダがすでにあります"
          : `${action}できませんでした: ${String(e)}`,
      );
      setBusy(false);
    }
  };

  return (
    <FormDialog
      eyebrow="FILES"
      title={title}
      lead={lead}
      summary={summary}
      error={error}
      action={action}
      ready={value !== "" && value !== initial}
      busy={busy}
      onSubmit={submit}
      onCancel={onCancel}
    >
      <div className="wf-field">
        <label htmlFor={fieldId}>{label}</label>
        <Input
          id={fieldId}
          classNames={{ wrapper: "wf-input" }}
          placeholder={placeholder}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError(null);
          }}
          onFocus={(e) => {
            if (selectionEnd !== undefined && input === initial) {
              e.target.setSelectionRange(0, selectionEnd);
            }
          }}
          autoFocus
        />
      </div>
    </FormDialog>
  );
}
