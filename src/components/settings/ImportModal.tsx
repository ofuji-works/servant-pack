import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Button, IconCross, IconFile } from "@sun-asterisk/nova";
import type { ExtensionKind } from "../../types/extension";
import { FormDialog } from "../FormDialog";

type Props = {
  kind: ExtensionKind;
  onImport: (srcPath: string) => Promise<void> | void;
  onClose: () => void;
};

function basename(path: string): string {
  const segments = path.split(/[/\\]/).filter((s) => s !== "");
  return segments[segments.length - 1] ?? path;
}

export function ImportModal({ kind, onImport, onClose }: Props) {
  const [stagedPath, setStagedPath] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  const acceptablePath = (path: string): boolean => {
    if (kind === "agent") {
      return path.toLowerCase().endsWith(".md");
    }
    return true;
  };

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      const u = await getCurrentWebview().onDragDropEvent((event) => {
        if (cancelled) return;
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setIsDragging(true);
        } else if (payload.type === "leave") {
          setIsDragging(false);
        } else if (payload.type === "drop") {
          setIsDragging(false);
          const first = payload.paths.find(acceptablePath);
          if (first !== undefined) {
            setStagedPath(first);
          }
        }
      });
      if (cancelled) {
        u();
      } else {
        unlisten = u;
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const browseAgent = async () => {
    const result = await openDialog({
      directory: false,
      multiple: false,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    pickResult(result);
  };

  const browseSkillZip = async () => {
    const result = await openDialog({
      directory: false,
      multiple: false,
      filters: [{ name: "Skill archive", extensions: ["zip", "skill"] }],
    });
    pickResult(result);
  };

  const browseSkillFolder = async () => {
    const result = await openDialog({ directory: true, multiple: false });
    pickResult(result);
  };

  const pickResult = (result: string | string[] | null) => {
    if (result === null) return;
    const path = typeof result === "string" ? result : result[0];
    if (path) {
      setStagedPath(path);
    }
  };

  const handleConfirm = async () => {
    if (busy || stagedPath === null) return;
    setBusy(true);
    try {
      await onImport(stagedPath);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    if (busy) return;
    setStagedPath(null);
  };

  const dropHint =
    kind === "agent"
      ? ".md ファイルをここにドロップ"
      : ".zip / .skill ファイルかフォルダをここにドロップ";

  const browseButtons =
    kind === "agent" ? (
      <Button
        type="button"
        variant="plain"
        className="wf-button"
        disabled={busy}
        onClick={browseAgent}
      >
        ファイルを選択
      </Button>
    ) : (
      <div className="import-browse-group">
        <Button
          type="button"
          variant="plain"
          className="wf-button"
          disabled={busy}
          onClick={browseSkillZip}
        >
          ファイルを選択
        </Button>
        <Button
          type="button"
          variant="plain"
          className="wf-button"
          disabled={busy}
          onClick={browseSkillFolder}
        >
          フォルダを選択
        </Button>
      </div>
    );

  const label = kind === "agent" ? "エージェント" : "スキル";

  return (
    <FormDialog
      eyebrow={kind === "agent" ? "AGENT IMPORT" : "SKILL IMPORT"}
      title={`${label}を取り込む`}
      lead={
        kind === "agent"
          ? "エージェントの .md ファイルを選びます。"
          : "SKILL.md が入ったフォルダか、それをまとめたファイルを選びます。"
      }
      summary={
        stagedPath === null
          ? "ファイルはコピーされ、元の場所にも残ります。"
          : "取り込むと、一覧に追加されます。"
      }
      error={null}
      action={busy ? "取り込み中…" : "取り込む"}
      ready={stagedPath !== null}
      busy={busy}
      onSubmit={handleConfirm}
      onCancel={onClose}
    >
      <div
        className={
          isDragging
            ? "import-dropzone import-dropzone-active"
            : "import-dropzone"
        }
      >
        {stagedPath === null ? (
          <>
            <p>{dropHint}</p>
            <p className="import-dropzone-note">または</p>
          </>
        ) : (
          <>
            <div className="import-staged" title={stagedPath}>
              <IconFile aria-hidden />
              <span className="import-staged-name">
                {basename(stagedPath)}
              </span>
              <Button
                type="button"
                iconOnly
                variant="plain"
                onClick={handleClear}
                disabled={busy}
                aria-label="選択を取り消す"
              >
                <IconCross />
              </Button>
            </div>
            <p className="import-dropzone-note">
              別のものをドロップするか選ぶと、差し替わります
            </p>
          </>
        )}
        {browseButtons}
      </div>
    </FormDialog>
  );
}
