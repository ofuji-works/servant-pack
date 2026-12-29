import { useEffect, useId, useState } from "react";
import { Button, Input, Textarea } from "@sun-asterisk/nova";
import { readNotificationListener } from "../../lib/todos";
import type { NotificationRule } from "../../lib/todos";
import { FormDialog } from "../FormDialog";

type Props = {
  // Null to add one.
  rule: NotificationRule | null;
  onSave: (app: string, words: string[]) => Promise<void>;
  onCancel: () => void;
};

/** Asks which notifications to pick. */
export function RuleDialog({ rule, onSave, onCancel }: Props) {
  const id = useId();
  const [appInput, setAppInput] = useState(rule?.app ?? "");
  const [wordsInput, setWordsInput] = useState(rule?.words.join("\n") ?? "");
  const [seenApps, setSeenApps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const app = appInput.trim();
  const words = wordsInput
    .split("\n")
    .map((word) => word.trim())
    .filter((word) => word !== "");

  useEffect(() => {
    readNotificationListener()
      .then(({ apps }) => setSeenApps(apps))
      .catch((e) => console.error("failed to read the seen apps", e));
  }, []);

  const submit = async () => {
    setBusy(true);
    try {
      await onSave(app, words);
    } catch (e) {
      console.error("failed to save the rule", e);
      setError(`保存できませんでした: ${String(e)}`);
      setBusy(false);
    }
  };

  return (
    <FormDialog
      eyebrow="NOTIFICATION RULE"
      title={rule ? "条件を編集" : "条件を追加"}
      lead="当てはまる通知をTodoに追加します。両方を入力すると、両方に当てはまる通知だけになります。"
      summary="これから届く通知に使います。"
      error={error}
      action={rule ? "保存" : "追加"}
      ready={app !== "" || words.length > 0}
      busy={busy}
      onSubmit={submit}
      onCancel={onCancel}
    >
      <div className="wf-field">
        <label htmlFor={`${id}-app`}>
          アプリ名（一部でも可。空ならすべてのアプリ）
        </label>
        <Input
          id={`${id}-app`}
          classNames={{ wrapper: "wf-input" }}
          placeholder="Slack"
          value={appInput}
          onChange={(e) => setAppInput(e.target.value)}
          autoFocus
        />
        {seenApps.length > 0 && (
          <div className="notice-apps" role="group" aria-label="最近のアプリ">
            <span>最近通知を出したアプリ:</span>
            {seenApps.map((seen) => (
              <Button
                key={seen}
                type="button"
                variant="plain"
                className="wf-button"
                onClick={() => setAppInput(seen)}
              >
                {seen}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="wf-field">
        <label htmlFor={`${id}-words`}>
          含まれる言葉（1行に1つ。どれか1つがタイトルか本文にあれば該当）
        </label>
        <Textarea
          id={`${id}-words`}
          className="form-dialog-textarea notice-words"
          placeholder={"レビュー\n至急"}
          value={wordsInput}
          onChange={(e) => setWordsInput(e.target.value)}
        />
      </div>
    </FormDialog>
  );
}
