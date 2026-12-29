import { useEffect, useState } from "react";
import { Button, IconTrash, Switch } from "@sun-asterisk/nova";
import { useToast } from "../../context/ToastContext";
import {
  readNotificationListener,
  useNotificationRules,
} from "../../lib/todos";
import type {
  NotificationListener,
  NotificationRule,
} from "../../lib/todos";
import { ConfirmDialog } from "../settings/ConfirmDialog";
import { RuleDialog } from "./RuleDialog";
import plusIcon from "../../assets/skillroom/wf-plus.svg";

const PROBLEMS: Partial<Record<NotificationListener["status"], string>> = {
  unsupported: "このOSでは、ほかのアプリの通知をまだ受け取れません。",
  failed:
    "通知を受け取れていません。アプリを再起動しても直らない場合は、この環境では使えません。",
};

/** Says what the rule picks, such as 「Slack」の通知. */
function describe({ app }: NotificationRule): string {
  return app ? `「${app}」の通知` : "すべてのアプリの通知";
}

/** The rules that decide which notifications become todos. */
export function RulesPanel() {
  const { showToast } = useToast();
  const { status, rules, create, update, remove } = useNotificationRules();
  const [problem, setProblem] = useState<string>();
  // The rule in the dialog, or "new" to add one.
  const [editing, setEditing] = useState<NotificationRule | "new" | null>(null);
  const [deleting, setDeleting] = useState<NotificationRule | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    readNotificationListener()
      .then(({ status }) => setProblem(PROBLEMS[status]))
      .catch((e) => console.error("failed to read the listener", e));
  }, []);

  const save = async (app: string, words: string[]) => {
    if (editing === null) return;
    if (editing === "new") await create(app, words);
    else await update({ ...editing, app, words });
    setEditing(null);
    showToast(
      "success",
      editing === "new" ? "条件を追加しました" : "条件を保存しました",
    );
  };

  const toggle = async (rule: NotificationRule, enabled: boolean) => {
    setBusy(true);
    try {
      await update({ ...rule, enabled });
    } catch (e) {
      console.error("failed to switch the rule", e);
      showToast("error", "条件を切り替えられませんでした");
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (deleting === null) return;
    setDeleting(null);
    try {
      await remove(deleting.id);
      showToast("success", "条件を削除しました");
    } catch (e) {
      console.error("failed to delete the rule", e);
      showToast("error", "条件を削除できませんでした");
    }
  };

  return (
    <section className="wf-panel" aria-label="フィルター条件">
      <div className="wf-panel-heading">
        <h3>フィルター条件</h3>
        <Button
          variant="plain"
          className="wf-button-primary"
          onClick={() => setEditing("new")}
        >
          <img src={plusIcon} alt="" />
          追加
        </Button>
      </div>
      {problem && (
        <p className="pref-error" role="alert">
          {problem}
        </p>
      )}
      {rules.length === 0 ? (
        <p className="mcp-empty" role="status">
          {status === "loading"
            ? "読み込み中…"
            : status === "error"
              ? "条件を読み込めませんでした"
              : "条件はまだありません"}
        </p>
      ) : (
        <ul className="mcp-list">
          {rules.map((rule) => (
            <li key={rule.id} className="notice-rule">
              <div className="notice-rule-heading">
                <Switch
                  aria-label={`${describe(rule)}の条件を使う`}
                  checked={rule.enabled}
                  disabled={busy}
                  onCheckedChange={(enabled) => toggle(rule, enabled)}
                />
                <p>{describe(rule)}</p>
              </div>
              {rule.words.length > 0 && (
                <p className="notice-rule-words">
                  {rule.words.map((word) => `「${word}」`).join("か")}を含む
                </p>
              )}
              <div className="notice-rule-actions">
                <Button
                  variant="plain"
                  className="wf-button"
                  onClick={() => setEditing(rule)}
                >
                  編集
                </Button>
                <Button
                  variant="plain"
                  className="wf-button wf-button-danger"
                  onClick={() => setDeleting(rule)}
                >
                  <IconTrash />
                  削除
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ul className="pref-notes">
        <li>どれか1つの条件に当てはまる通知を、Todoに追加します。</li>
        <li>アプリを起動している間に届いた通知だけが対象です。</li>
        <li>当てはまらない通知の内容は保存しません。</li>
      </ul>

      {editing !== null && (
        <RuleDialog
          rule={editing === "new" ? null : editing}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
      {deleting !== null && (
        <ConfirmDialog
          title="この条件を削除しますか？"
          description={`${describe(deleting)}の条件を削除します。追加済みのTodoは残ります。`}
          action="削除"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
