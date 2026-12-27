import { useEffect, useRef } from "react";
import { Button } from "@sun-asterisk/nova";
import { openPath } from "@tauri-apps/plugin-opener";
import { useToast } from "../../context/ToastContext";
import type { HtmlOutput } from "../../lib/runResults";
import windowIcon from "../../assets/skillroom/window.svg";

type Props = {
  files: HtmlOutput[];
  openFile: string | null;
  // Null shows what is behind the files again.
  onOpenFile: (path: string | null) => void;
};

/** The files of a session as tabs, with a preview of the open one. */
export function RunOutput({ files, openFile, onOpenFile }: Props) {
  const { showToast } = useToast();
  const file = files.find((f) => f.path === openFile);

  const openInBrowser = (path: string) =>
    openPath(path).catch((e) => {
      console.error("openPath failed", e);
      showToast("error", "ブラウザで開けませんでした");
    });

  return (
    <section
      className={file ? "run-output run-output-open" : "run-output"}
      aria-label="成果物"
    >
      <header className="output-toolbar">
        <div className="run-output-tabs">
          {files.map((f) => (
            <OutputTab
              key={f.path}
              label={f.name}
              active={f === file}
              onSelect={() => onOpenFile(f.path)}
            />
          ))}
        </div>
        {file && (
          <div className="output-format">
            <Button
              variant="plain"
              className="header-button"
              onClick={() => openInBrowser(file.path)}
            >
              ブラウザで開く
            </Button>
            <Button
              variant="plain"
              className="header-button"
              onClick={() => onOpenFile(null)}
            >
              閉じる
            </Button>
          </div>
        )}
      </header>
      {/* Generated pages may run scripts, but without this app's origin. */}
      {file && (
        <div key={file.path} className="run-preview">
          <iframe
            title={file.name}
            sandbox="allow-scripts allow-forms allow-modals"
            srcDoc={file.content}
          />
        </div>
      )}
    </section>
  );
}

type OutputTabProps = {
  label: string;
  active: boolean;
  onSelect: () => void;
};

function OutputTab({ label, active, onSelect }: OutputTabProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <Button
      ref={ref}
      variant="plain"
      className="run-output-tab"
      title={label}
      aria-pressed={active}
      onClick={onSelect}
    >
      <img src={windowIcon} alt="" />
      <span>{label}</span>
    </Button>
  );
}
