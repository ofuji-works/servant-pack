import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Button } from "@sun-asterisk/nova";
import { useToast } from "../../context/ToastContext";
import { useWorkDirectory } from "../../lib/workDirectory";
import { McpSection } from "./McpSection";

type Props = {
  // Called once new sessions would start differently.
  onSessionSettingsChange: () => void;
};

/** The settings of the app. */
export function PreferencesView({ onSessionSettingsChange }: Props) {
  const { showToast } = useToast();
  const { directory, choose } = useWorkDirectory();
  const [busy, setBusy] = useState(false);

  const change = async (pick: () => Promise<string | null | undefined>) => {
    setBusy(true);
    try {
      const path = await pick();
      // Undefined when the user picked nothing new.
      if (path === undefined) return;
      await choose(path);
      onSessionSettingsChange();
      showToast("success", "作業ディレクトリを変更しました");
    } catch (e) {
      console.error("failed to change the work directory", e);
      showToast("error", "作業ディレクトリを変更できませんでした");
    } finally {
      setBusy(false);
    }
  };

  const pickDirectory = async () => {
    const path = await openDialog({
      directory: true,
      title: "作業ディレクトリを選択",
      defaultPath: directory?.exists ? directory.path : undefined,
    });
    return path === null || path === directory?.path ? undefined : path;
  };

  return (
    <div className="wf-view">
      <header>
        <p className="wf-eyebrow">SETTINGS</p>
        <h2 className="wf-title">設定</h2>
      </header>

      <section className="wf-panel" aria-label="作業ディレクトリ">
        <div className="wf-panel-heading">
          <h3>作業ディレクトリ</h3>
          {directory && !directory.chosen && <span>初期設定</span>}
        </div>
        <p className="wf-message">
          Claude Code
          が作業するフォルダです。中のファイルを読み書きし、CLAUDE.md
          などの設定も読み込みます。
        </p>
        <div className="pref-directory">
          <p className="pref-path">{directory?.path}</p>
          <Button
            variant="plain"
            className="wf-button-primary"
            disabled={busy || !directory}
            onClick={() => change(pickDirectory)}
          >
            フォルダを選択
          </Button>
          {directory?.chosen && (
            <Button
              variant="plain"
              className="wf-button"
              disabled={busy}
              onClick={() => change(async () => null)}
            >
              初期設定に戻す
            </Button>
          )}
        </div>
        {directory && !directory.exists && (
          <p className="pref-error" role="alert">
            このフォルダが見つかりません。選び直すまで、新しいセッションを始められません。
          </p>
        )}
        <ul className="pref-notes">
          <li>
            まだ使っていないセッションと、これから開くセッションに反映されます。会話を始めたセッションは、元のフォルダのまま続きます。
          </li>
          <li>
            初めて使うフォルダでは、Claude Code
            が信頼してよいかを確認します。ワークのターミナルで答えてください。
          </li>
          <li>スキルと成果物の保存先は変わりません。</li>
        </ul>
      </section>

      <McpSection onChange={onSessionSettingsChange} />
    </div>
  );
}
