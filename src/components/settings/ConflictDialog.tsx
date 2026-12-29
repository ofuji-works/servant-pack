import { useId, useState } from "react";
import { Button, Input } from "@sun-asterisk/nova";
import type { ExtensionKind } from "../../types/extension";
import { FormDialog } from "../FormDialog";

type Props = {
  kind: ExtensionKind;
  // The name that is taken.
  name: string;
  onOverwrite: () => Promise<void>;
  onRename: (newName: string) => Promise<void>;
  onCancel: () => void;
};

/** Asks what to do with an import whose name is taken. */
export function ConflictDialog({
  kind,
  name,
  onOverwrite,
  onRename,
  onCancel,
}: Props) {
  const fieldId = useId();
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const newName = input.trim();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const rename = () => {
    if (!/^[A-Za-z0-9_-]+$/.test(newName)) {
      setError("半角の英数字・ハイフン・アンダースコアで入力してください");
      return;
    }
    void run(() => onRename(newName));
  };

  return (
    <FormDialog
      eyebrow={kind === "agent" ? "AGENT IMPORT" : "SKILL IMPORT"}
      title="同じ名前があります"
      lead={`「${name}」はすでにあります。別の名前で取り込むか、上書きしてください。`}
      summary="上書きすると、今の内容は元に戻せません。"
      error={error}
      action="別名で取り込む"
      ready={newName !== ""}
      busy={busy}
      extraAction={
        <Button
          type="button"
          variant="plain"
          className="wf-button wf-button-danger"
          disabled={busy}
          onClick={() => run(onOverwrite)}
        >
          上書き
        </Button>
      }
      onSubmit={rename}
      onCancel={onCancel}
    >
      <div className="wf-field">
        <label htmlFor={fieldId}>新しい名前</label>
        <Input
          id={fieldId}
          classNames={{ wrapper: "wf-input" }}
          placeholder={`${name}-2`}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError(null);
          }}
          autoFocus
        />
      </div>
    </FormDialog>
  );
}
