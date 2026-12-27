import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  Badge,
  Button,
  IconCross,
  IconFile,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@sun-asterisk/nova";
import type { ExtensionKind } from "../../types/extension";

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
      ? "Drop a .md file here"
      : "Drop a .zip / .skill file or a folder here";

  const browseButtons =
    kind === "agent" ? (
      <Button variant="secondary" onClick={browseAgent} disabled={busy}>
        Browse...
      </Button>
    ) : (
      <div className="import-browse-group">
        <Button variant="secondary" onClick={browseSkillZip} disabled={busy}>
          Browse zip...
        </Button>
        <Button variant="secondary" onClick={browseSkillFolder} disabled={busy}>
          Browse folder...
        </Button>
      </div>
    );

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <ModalContent aria-describedby={undefined}>
        <ModalHeader closeLabel="Close">
          <div className="modal-title-group">
            <Badge variant="label" className={`kind-badge kind-badge-${kind}`}>
              {kind}
            </Badge>
            <ModalTitle>Import {kind}</ModalTitle>
          </div>
        </ModalHeader>
        <ModalBody>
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
                <p className="import-dropzone-note">or</p>
              </>
            ) : (
              <>
                <div className="import-staged" title={stagedPath}>
                  <IconFile aria-hidden />
                  <span className="import-staged-name">
                    {basename(stagedPath)}
                  </span>
                  <Button
                    iconOnly
                    variant="plain"
                    onClick={handleClear}
                    disabled={busy}
                    aria-label="Clear selection"
                  >
                    <IconCross />
                  </Button>
                </div>
                <p className="import-dropzone-note">
                  Drop another file or browse to replace
                </p>
              </>
            )}
            {browseButtons}
          </div>
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={busy || stagedPath === null}
          >
            {busy ? "Importing..." : "Import"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
