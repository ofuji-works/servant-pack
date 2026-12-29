import { useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import {
  Button,
  IconTrash,
  Input,
  Modal,
  ModalBody,
  ModalClose,
  ModalContent,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@sun-asterisk/nova";
import { useSkills } from "../../lib/useSkills";
import type { WorkflowDraft, WorkflowStep } from "../../lib/workflows";
import { stepNumber } from "./WorkflowView";
import skillTileIcon from "../../assets/skillroom/skill-doc.svg";
import checkIcon from "../../assets/skillroom/wf-check.svg";
import closeIcon from "../../assets/skillroom/wf-close.svg";
import skillIcon from "../../assets/skillroom/wf-doc-skill.svg";
import downloadIcon from "../../assets/skillroom/wf-download.svg";
import editIcon from "../../assets/skillroom/wf-edit-step.svg";
import flowIcon from "../../assets/skillroom/wf-flow-small.svg";
import gripIcon from "../../assets/skillroom/wf-grip.svg";
import plusIcon from "../../assets/skillroom/wf-plus-skill.svg";

type Props = {
  draft: WorkflowDraft;
  // Rejects when the workflow could not be saved.
  onSave: (draft: WorkflowDraft) => Promise<void>;
  // Rejects when the workflow could not be deleted.
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
  onFindSkills: () => void;
};

// The same skill may appear twice, so steps need a key of their own.
type EditedStep = WorkflowStep & { key: number };

/** Dialog to name a workflow and put its skills in order. */
export function WorkflowBuilder({
  draft,
  onSave,
  onDelete,
  onClose,
  onFindSkills,
}: Props) {
  const isNew = draft.id === null;
  const fieldId = useId();
  const [name, setName] = useState(draft.name);
  const [description, setDescription] = useState(draft.description);
  const [steps, setSteps] = useState<EditedStep[]>(() =>
    draft.steps.map((step, key) => ({ ...step, key })),
  );
  const nextKeyRef = useRef(draft.steps.length);
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const skillsState = useSkills();
  const skills = skillsState.status === "ready" ? skillsState.skills : null;

  const addSkill = (skill: string) => {
    const key = nextKeyRef.current++;
    setSteps((prev) => [...prev, { key, type: "skill", name: skill }]);
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= steps.length) return;
    const next = [...steps];
    next.splice(to, 0, ...next.splice(from, 1));
    setSteps(next);
  };

  const reorder = useStepDrag(move);

  /** Closes the dialog once the action is done, or tells that it failed. */
  const finish = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (e) {
      console.error(failure, e);
      setError(failure);
      setBusy(false);
    }
  };

  const save = () =>
    finish(
      () =>
        onSave({
          id: draft.id,
          name: name.trim(),
          description: description.trim(),
          steps: steps.map((step) => ({
            type: step.type,
            name: step.name,
            args: step.args?.trim(),
          })),
        }),
      "保存できませんでした。もう一度お試しください。",
    );

  const remove = (id: string) => {
    setConfirmingDelete(false);
    void finish(
      () => onDelete(id),
      "削除できませんでした。もう一度お試しください。",
    );
  };

  const detailOf = (step: WorkflowStep) => {
    if (step.args?.trim()) return `入力：${step.args}`;
    if (!skills) return "";
    const skill = skills.find((s) => s.name === step.name);
    return skill ? (skill.description ?? "") : "このスキルが見つかりません";
  };

  const summary =
    steps.length === 0
      ? "スキルを追加してから実行できます。"
      : `${steps.length}個のスキルを上から順に実行します。`;

  return (
    <Modal open onOpenChange={(open) => !open && onClose()}>
      <ModalContent
        className="wf-builder"
        // A stray click must not throw the edits away.
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.isComposing && e.preventDefault()}
      >
        <div className="wf-builder-heading">
          <div>
            <p className="wf-eyebrow">WORKFLOW BUILDER</p>
            <ModalTitle className="wf-builder-title">
              {isNew ? "ワークフローを新規作成" : "ワークフローを編集"}
            </ModalTitle>
            <ModalDescription className="wf-builder-lead">
              スキルを追加し、実行する順番と設定を決めます。
            </ModalDescription>
          </div>
          <ModalClose asChild>
            <Button
              variant="plain"
              className="wf-builder-close"
              aria-label="閉じる"
            >
              <img src={closeIcon} alt="" />
            </Button>
          </ModalClose>
        </div>

        <div className="wf-fields">
          <div className="wf-field">
            <label htmlFor={`${fieldId}-name`}>ワークフロー名</label>
            <Input
              id={`${fieldId}-name`}
              classNames={{ wrapper: "wf-input" }}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="wf-field">
            <label htmlFor={`${fieldId}-description`}>説明（任意）</label>
            <Input
              id={`${fieldId}-description`}
              classNames={{ wrapper: "wf-input" }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <div className="wf-builder-columns">
          <section className="wf-order" aria-label="実行順">
            <h3>実行順</h3>
            {steps.length === 0 ? (
              <div className="wf-order-empty">
                <img src={flowIcon} alt="" />
                <p>スキルを追加して始める</p>
                <p>右の一覧からスキルを選択してください。</p>
              </div>
            ) : (
              <ol className="wf-steps" {...reorder.listProps}>
                {steps.map((step, index) => (
                  <li
                    key={step.key}
                    data-dragging={reorder.index === index || undefined}
                  >
                    <div className="wf-step">
                      <Grip
                        label={`${step.name}の順番を変更`}
                        onMove={(by) => move(index, index + by)}
                      />
                      <span className="wf-chip">{stepNumber(index)}</span>
                      <span className="wf-step-tile">
                        <img src={skillTileIcon} alt="" draggable={false} />
                      </span>
                      <div className="wf-step-text">
                        <p>{step.name}</p>
                        <p>{detailOf(step)}</p>
                      </div>
                      <Button
                        variant="plain"
                        className="wf-step-edit"
                        aria-label={`${step.name}の設定`}
                        aria-expanded={openKey === step.key}
                        onClick={() =>
                          setOpenKey(openKey === step.key ? null : step.key)
                        }
                      >
                        <img src={editIcon} alt="" />
                      </Button>
                      <Button
                        variant="plain"
                        className="wf-step-remove"
                        aria-label={`${step.name}を削除`}
                        title="この手順を削除"
                        onClick={() =>
                          setSteps((prev) =>
                            prev.filter((s) => s.key !== step.key),
                          )
                        }
                      >
                        <IconTrash />
                      </Button>
                    </div>
                    {openKey === step.key && (
                      <div className="wf-step-options">
                        <p>{step.name}の設定</p>
                        <label htmlFor={`${fieldId}-args`}>
                          スキルに渡す入力（任意）
                        </label>
                        <Input
                          id={`${fieldId}-args`}
                          classNames={{ wrapper: "wf-input" }}
                          value={step.args ?? ""}
                          onChange={(e) => {
                            const args = e.target.value;
                            setSteps((prev) =>
                              prev.map((s) =>
                                s.key === step.key ? { ...s, args } : s,
                              ),
                            );
                          }}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="wf-skills" aria-label="ダウンロード済みのスキル">
            <h3>ダウンロード済みのスキル</h3>
            {skills && skills.length > 0 ? (
              <ul>
                {skills.map((skill) => (
                  <li key={skill.name}>
                    <Button
                      variant="plain"
                      className="wf-skill"
                      aria-label={`${skill.name}を追加`}
                      title={skill.description ?? undefined}
                      onClick={() => addSkill(skill.name)}
                    >
                      <img src={skillIcon} alt="" />
                      <span>{skill.name}</span>
                      {steps.some((s) => s.name === skill.name) && (
                        <span className="wf-skill-added">追加済み</span>
                      )}
                      <img src={plusIcon} alt="" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="wf-message" role="status">
                {skillsState.status === "loading"
                  ? "読み込み中…"
                  : skillsState.status === "error"
                    ? "スキルを読み込めませんでした"
                    : "スキルはありません"}
              </p>
            )}
            <Button variant="plain" className="wf-button" onClick={onFindSkills}>
              <img src={downloadIcon} alt="" />
              スキルを探す
            </Button>
          </section>
        </div>

        <div className="wf-builder-footer">
          <p role={error ? "alert" : undefined}>{error ?? summary}</p>
          <div>
            {!isNew && (
              <Button
                variant="plain"
                className="wf-button wf-button-danger"
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
              >
                <IconTrash />
                削除
              </Button>
            )}
            <ModalClose asChild>
              <Button variant="plain" className="wf-button">
                キャンセル
              </Button>
            </ModalClose>
            <Button
              variant="plain"
              className="wf-button-primary"
              disabled={busy || name.trim() === ""}
              onClick={save}
            >
              <img src={checkIcon} alt="" />
              {isNew ? "下書きを保存" : "変更を保存"}
            </Button>
          </div>
        </div>

        {confirmingDelete && (
          <DeleteConfirm
            name={draft.name}
            onConfirm={() => draft.id !== null && remove(draft.id)}
            onCancel={() => setConfirmingDelete(false)}
          />
        )}
      </ModalContent>
    </Modal>
  );
}

type DeleteConfirmProps = {
  name: string;
  onConfirm: () => void;
  onCancel: () => void;
};

function DeleteConfirm({ name, onConfirm, onCancel }: DeleteConfirmProps) {
  return (
    <Modal open onOpenChange={(open) => !open && onCancel()}>
      <ModalContent size="small" className="wf-delete-confirm">
        <ModalHeader showCloseButton={false}>
          <ModalTitle>「{name}」を削除しますか？</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <ModalDescription>
            削除したワークフローは元に戻せません。スキルは残ります。
          </ModalDescription>
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            削除
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

/**
 * Reorders the items of a list by dragging their `.wf-step`. The list itself
 * captures the pointer, because an item loses it when React moves the item.
 */
function useStepDrag(onMove: (from: number, to: number) => void) {
  const listRef = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{
    index: number;
    // Where the pointer is, and where it holds the item.
    y: number;
    grabbedAt: number;
  } | null>(null);

  // Keeps the item under the pointer, wherever its place in the list is.
  useLayoutEffect(() => {
    const item = drag && listRef.current?.children[drag.index];
    if (!drag || !(item instanceof HTMLElement)) return;
    const top = item.getBoundingClientRect().top;
    item.style.transform = `translateY(${drag.y - drag.grabbedAt - top}px)`;
    return () => {
      item.style.transform = "";
    };
  }, [drag]);

  const start = (e: PointerEvent<HTMLOListElement>) => {
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const item = e.target.closest(".wf-step")?.parentElement;
    if (!item || e.target.closest("button:not(.wf-grip)")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      index: [...e.currentTarget.children].indexOf(item),
      y: e.clientY,
      grabbedAt: e.clientY - item.getBoundingClientRect().top,
    });
  };

  const follow = (e: PointerEvent<HTMLOListElement>) => {
    if (!drag) return;
    const list = e.currentTarget;
    const y = e.clientY;

    const scroller = list.parentElement;
    if (scroller) {
      const { top, bottom } = scroller.getBoundingClientRect();
      if (y < top + 30) scroller.scrollTop -= 12;
      else if (y > bottom - 30) scroller.scrollTop += 12;
    }

    // Its place is after every other item whose middle is above the pointer.
    const index = [...list.children].filter((item, i) => {
      const { top, height } = item.getBoundingClientRect();
      return i !== drag.index && top + height / 2 < y;
    }).length;
    if (index !== drag.index) onMove(drag.index, index);
    setDrag({ ...drag, index, y });
  };

  return {
    index: drag?.index ?? null,
    listProps: {
      ref: listRef,
      onPointerDown: start,
      onPointerMove: follow,
      // Also fires after the pointer is released or cancelled.
      onLostPointerCapture: () => setDrag(null),
    },
  };
}

type GripProps = {
  label: string;
  onMove: (by: -1 | 1) => void;
};

/** Shows that a step can be dragged, and moves it with the arrow keys. */
function Grip({ label, onMove }: GripProps) {
  const press = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    onMove(e.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <button
      type="button"
      className="wf-grip"
      aria-label={label}
      title="ドラッグ、または ↑↓ キーで並べ替え"
      onKeyDown={press}
    >
      <img src={gripIcon} alt="" draggable={false} />
    </button>
  );
}
