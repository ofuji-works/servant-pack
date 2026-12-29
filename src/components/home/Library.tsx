import type { ReactNode } from "react";
import { Badge, Button } from "@sun-asterisk/nova";
import { useSkills } from "../../lib/useSkills";
import type { SkillsState } from "../../lib/useSkills";
import type { Workflow, WorkflowsState } from "../../lib/workflows";
import type { SkillSummary } from "../../lib/skills";
import chartIcon from "../../assets/skillroom/chart.svg";
import flowTileIcon from "../../assets/skillroom/flow-tile.svg";
import skillIcon from "../../assets/skillroom/skill-doc.svg";

type WorkflowLibraryProps = {
  state: WorkflowsState;
  onRun: (workflow: Workflow) => void;
  onEdit: (workflow: Workflow) => void;
  onOpenWorkflows: () => void;
};

export function WorkflowLibrary({
  state: { status, workflows },
  onRun,
  onEdit,
  onOpenWorkflows,
}: WorkflowLibraryProps) {
  return (
    <>
      <LibraryHeading
        title="WORKFLOWS"
        count={status === "ready" ? workflows.length : undefined}
      />
      {workflows.length === 0 ? (
        <p className="library-message" role="status">
          {status === "loading"
            ? "読み込み中…"
            : status === "error"
              ? "ワークフローを読み込めませんでした"
              : "保存したワークフローはありません"}
        </p>
      ) : (
        <ul className="library-list">
          {workflows.map((workflow) => {
            const ready = workflow.steps.length > 0;
            return (
              <li
                key={workflow.id}
                className={
                  ready ? "library-row library-row-ready" : "library-row"
                }
              >
                <span
                  className={
                    ready ? "library-tile library-tile-ready" : "library-tile"
                  }
                >
                  <img src={ready ? chartIcon : flowTileIcon} alt="" />
                </span>
                <LibraryText
                  name={workflow.name}
                  detail={
                    ready
                      ? workflow.steps.map((s) => s.name).join("  →  ")
                      : "下書き  ·  スキル未設定"
                  }
                />
                <Button
                  variant={ready ? "primary" : "secondary"}
                  className="library-row-action"
                  aria-label={`${workflow.name}を${ready ? "実行" : "編集"}`}
                  onClick={() => (ready ? onRun(workflow) : onEdit(workflow))}
                >
                  {ready ? "実行" : "編集"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <LibraryLink onClick={onOpenWorkflows}>すべてのワークフロー</LibraryLink>
    </>
  );
}

type SkillLibraryProps = {
  onRunSkill: (name: string) => void;
  onOpenMarket: () => void;
};

export function SkillLibrary({ onRunSkill, onOpenMarket }: SkillLibraryProps) {
  const skillsState = useSkills();

  return (
    <>
      <LibraryHeading
        title="SKILLS"
        count={
          skillsState.status === "ready"
            ? skillsState.skills.length
            : undefined
        }
      />
      <SkillList state={skillsState} onRun={onRunSkill} />
      <LibraryLink onClick={onOpenMarket}>Marketでスキルを探す</LibraryLink>
    </>
  );
}

type SkillListProps = {
  state: SkillsState;
  onRun: (name: string) => void;
};

function SkillList({ state, onRun }: SkillListProps) {
  if (state.status !== "ready" || state.skills.length === 0) {
    const message =
      state.status === "loading"
        ? "読み込み中…"
        : state.status === "error"
          ? "スキルを読み込めませんでした"
          : "取得済みのスキルはありません";
    return (
      <p className="library-message" role="status">
        {message}
      </p>
    );
  }

  return (
    <ul className="library-list">
      {state.skills.map((skill) => (
        <li key={skill.name}>
          <Button
            variant="plain"
            className="library-row skill-row"
            aria-label={`${skill.name}を実行`}
            onClick={() => onRun(skill.name)}
          >
            <span className="library-tile library-tile-skill">
              <img src={skillIcon} alt="" />
            </span>
            <LibraryText name={skill.name} detail={skillDetail(skill)} />
            <span className="skill-run" aria-hidden>
              実行
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function skillDetail({ version, description }: SkillSummary): string {
  return [version && `v${version.replace(/^v/i, "")}`, description]
    .filter(Boolean)
    .join("  ·  ");
}

export function LibraryHeading({
  title,
  count,
}: {
  title: string;
  count?: number;
}) {
  return (
    <div className="library-heading">
      <h2 className="library-title">{title}</h2>
      {count !== undefined && (
        <Badge variant="label" className="count-badge">
          {count} 件
        </Badge>
      )}
    </div>
  );
}

function LibraryText({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="library-text">
      <span className="library-name" title={name}>
        {name}
      </span>
      {detail !== "" && (
        <span className="library-detail" title={detail}>
          {detail}
        </span>
      )}
    </span>
  );
}

function LibraryLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button variant="plain" className="library-link" onClick={onClick}>
      <span>{children}</span>
      <span className="library-link-arrow" aria-hidden>
        →
      </span>
    </Button>
  );
}
