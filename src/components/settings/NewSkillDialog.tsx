import { useId, useState } from "react";
import { Input, Textarea } from "@sun-asterisk/nova";
import {
  SkillExistsError,
  createSkill,
  newSkillNameProblem,
} from "../../lib/skills";
import { FormDialog } from "../FormDialog";

type Props = {
  onCreated: (name: string) => void;
  onCancel: () => void;
};

/** Asks for what every skill needs, and creates one. */
export function NewSkillDialog({ onCreated, onCancel }: Props) {
  const fieldId = useId();
  const [nameInput, setNameInput] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = nameInput.trim();

  const submit = async () => {
    const problem = newSkillNameProblem(name);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await createSkill(name, description);
      onCreated(name);
    } catch (e) {
      console.error(`failed to create skill ${name}`, e);
      setError(
        e instanceof SkillExistsError
          ? "同じ名前のスキルがすでにあります"
          : `作成できませんでした: ${String(e)}`,
      );
      setBusy(false);
    }
  };

  return (
    <FormDialog
      eyebrow="SKILL BUILDER"
      title="スキルを新規作成"
      lead="名前と説明を決めます。手順は、作成した後に SKILL.md へ書きます。"
      summary="作成すると、SKILL.md の編集画面が開きます。"
      error={error}
      action="作成"
      ready={name !== "" && description.trim() !== ""}
      busy={busy}
      onSubmit={submit}
      onCancel={onCancel}
    >
      <div className="wf-field">
        <label htmlFor={`${fieldId}-name`}>
          スキル名（半角の小文字・数字・ハイフン）
        </label>
        <Input
          id={`${fieldId}-name`}
          classNames={{ wrapper: "wf-input" }}
          placeholder="weekly-report"
          value={nameInput}
          onChange={(e) => {
            setNameInput(e.target.value);
            setError(null);
          }}
          autoFocus
        />
      </div>
      <div className="wf-field">
        <label htmlFor={`${fieldId}-description`}>
          説明（何をするか、どんなときに使うか）
        </label>
        <Textarea
          id={`${fieldId}-description`}
          className="form-dialog-textarea"
          placeholder="週報を作る。「週報を書いて」などの依頼で使う"
          maxLength={1024}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
    </FormDialog>
  );
}
