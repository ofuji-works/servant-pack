import { useState } from "react";
import { Button } from "@sun-asterisk/nova";
import { openPath } from "@tauri-apps/plugin-opener";
import { useToast } from "../../context/ToastContext";
import type { HtmlOutput } from "../../lib/runResults";
import windowIcon from "../../assets/skillroom/window.svg";

type Props = {
  // Not empty, newest first.
  files: HtmlOutput[];
};

/** Previews the HTML files that a run produced. */
export function RunOutput({ files }: Props) {
  const { showToast } = useToast();
  // Null until the user picks a tab.
  const [selected, setSelected] = useState<string | null>(null);
  const file = files.find((f) => f.path === selected) ?? files[0];

  const openInBrowser = () =>
    openPath(file.path).catch((e) => {
      console.error("openPath failed", e);
      showToast("error", "ブラウザで開けませんでした");
    });

  return (
    <section className="run-output" aria-label="成果物">
      <header className="output-toolbar">
        <div className="run-output-tabs">
          {files.map((f) => (
            <OutputTab
              key={f.path}
              label={f.name}
              active={f === file}
              onSelect={() => setSelected(f.path)}
            />
          ))}
        </div>
        <div className="output-format">
          <span className="output-format-kind">HTML</span>
          <Button
            variant="plain"
            className="header-button"
            onClick={openInBrowser}
          >
            ブラウザで開く
          </Button>
        </div>
      </header>
      {/* Generated pages may run scripts, but without this app's origin. */}
      <iframe
        key={file.path}
        className="run-preview"
        title={file.name}
        sandbox="allow-scripts allow-forms allow-modals"
        srcDoc={file.content}
      />
    </section>
  );
}

type OutputTabProps = {
  label: string;
  active: boolean;
  onSelect: () => void;
};

function OutputTab({ label, active, onSelect }: OutputTabProps) {
  return (
    <Button
      variant="plain"
      className="run-output-tab"
      aria-pressed={active}
      onClick={onSelect}
    >
      <img src={windowIcon} alt="" />
      <span>{label}</span>
    </Button>
  );
}
