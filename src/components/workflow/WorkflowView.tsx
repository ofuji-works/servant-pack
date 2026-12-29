import type { ReactNode } from "react";
import { Badge, Button } from "@sun-asterisk/nova";
import type { WorkflowExecution } from "../../lib/workflowExecution";
import { isActive } from "../../lib/workflowExecution";
import type { Workflow, WorkflowsState } from "../../lib/workflows";
import arrowIcon from "../../assets/skillroom/wf-arrow.svg";
import chartTileIcon from "../../assets/skillroom/wf-chart-tile.svg";
import editIcon from "../../assets/skillroom/wf-edit.svg";
import flowTileIcon from "../../assets/skillroom/wf-flow-tile.svg";
import playOffIcon from "../../assets/skillroom/wf-play-off.svg";
import playIcon from "../../assets/skillroom/wf-play.svg";
import plusIcon from "../../assets/skillroom/wf-plus.svg";
import shopIcon from "../../assets/skillroom/wf-shop.svg";

type Props = {
  state: WorkflowsState;
  // Newest first.
  executions: WorkflowExecution[];
  onRun: (workflow: Workflow) => void;
  onEdit: (workflow: Workflow) => void;
  onCreate: () => void;
  onOpenMarket: () => void;
  onOpenSkills: () => void;
};

/** The saved workflows, and what was run lately. */
export function WorkflowView({
  state: { status, workflows },
  executions,
  onRun,
  onEdit,
  onCreate,
  onOpenMarket,
  onOpenSkills,
}: Props) {
  return (
    <div className="wf-view">
      <header className="wf-intro">
        <div>
          <p className="wf-eyebrow">WORKFLOW LIBRARY</p>
          <h2 className="wf-title">マイワークフロー</h2>
          <p className="wf-lead">
            保存したワークフローをクリックするだけで、組み合わせたスキルが順に動きます。
          </p>
        </div>
        <div className="wf-intro-actions">
          <Button variant="plain" className="wf-button-primary" onClick={onCreate}>
            <img src={plusIcon} alt="" />
            新規作成
          </Button>
          <Button variant="plain" className="wf-button" onClick={onOpenMarket}>
            <img src={shopIcon} alt="" />
            マーケットを見る
          </Button>
        </div>
      </header>

      <div className="wf-columns">
        <div className="wf-main">
          <section className="wf-panel wf-recent" aria-label="最近の実行">
            <div className="wf-panel-heading">
              <h3>最近の実行</h3>
              <span>同じ手順で再実行できます</span>
            </div>
            {executions.length === 0 ? (
              <p className="wf-message">まだ実行していません</p>
            ) : (
              <ul className="wf-runs">
                {executions.map((execution) => (
                  <li key={execution.id} className="wf-run">
                    <Badge
                      variant="label"
                      className="wf-run-status"
                      data-status={execution.status}
                    >
                      {statusLabel(execution)}
                    </Badge>
                    <div className="wf-run-text">
                      <p>{execution.workflow.name}</p>
                      <p>{execution.workflow.steps.length}個のスキル</p>
                    </div>
                    <time dateTime={new Date(execution.startedAt).toISOString()}>
                      {formatTime(execution.startedAt)}
                    </time>
                    <Button
                      variant="plain"
                      className="wf-rerun"
                      aria-label={`${execution.workflow.name}を再実行`}
                      disabled={isActive(execution)}
                      onClick={() => onRun(execution.workflow)}
                    >
                      ↻&nbsp; 再実行
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="wf-panel" aria-label="保存済みワークフロー">
            <div className="wf-panel-heading">
              <h3>保存済みワークフロー</h3>
              {status === "ready" && <span>{workflows.length} 件</span>}
            </div>
            {workflows.length === 0 ? (
              <p className="wf-message" role="status">
                {status === "loading"
                  ? "読み込み中…"
                  : status === "error"
                    ? "ワークフローを読み込めませんでした"
                    : "まだありません。「新規作成」から始めてください。"}
              </p>
            ) : (
              <ul className="wf-cards">
                {workflows.map((workflow) => (
                  <WorkflowCard
                    key={workflow.id}
                    workflow={workflow}
                    onRun={() => onRun(workflow)}
                    onEdit={() => onEdit(workflow)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="wf-side">
          <Guide
            eyebrow="MARKETPLACE"
            title="できあがったフローを取得"
            action="ワークフローを探す"
            onAction={onOpenMarket}
          >
            ワークフローごとダウンロードし、必要に応じて手順や設定を変更できます。
          </Guide>
          <Guide
            eyebrow="SKILL LIBRARY"
            title="スキルを集めて組み合わせる"
            action="スキルをひらく"
            onAction={onOpenSkills}
          >
            サーバーから取得したスキルを、複数のワークフローで使い回せます。
          </Guide>
        </aside>
      </div>
    </div>
  );
}

type WorkflowCardProps = {
  workflow: Workflow;
  onRun: () => void;
  onEdit: () => void;
};

function WorkflowCard({ workflow, onRun, onEdit }: WorkflowCardProps) {
  const { name, description, steps } = workflow;
  const ready = steps.length > 0;
  return (
    // The run button offers the same to the keyboard.
    <li
      className={ready ? "wf-card wf-card-ready" : "wf-card"}
      onClick={ready ? onRun : undefined}
    >
      <div className="wf-card-summary">
        <div className="wf-card-identity">
          <span className="wf-card-tile">
            <img src={ready ? chartTileIcon : flowTileIcon} alt="" />
          </span>
          <Badge variant="label" className="wf-card-status">
            {ready ? "実行可能" : "下書き"}
          </Badge>
        </div>
        <h4>{name}</h4>
        <p className="wf-card-description">
          {description ||
            (ready
              ? `${steps.length}個のスキルを順に実行します。`
              : "スキルを追加すると実行できるようになります。")}
        </p>
      </div>
      <div className="wf-card-actions">
        <Button
          variant="plain"
          className="wf-button"
          aria-label={`${name}を編集`}
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        >
          <img src={editIcon} alt="" />
          編集
        </Button>
        <Button
          variant="plain"
          className="wf-button-primary"
          aria-label={`${name}を実行`}
          disabled={!ready}
          onClick={(e) => {
            e.stopPropagation();
            onRun();
          }}
        >
          <img src={ready ? playIcon : playOffIcon} alt="" />
          実行
        </Button>
      </div>
    </li>
  );
}

type GuideProps = {
  eyebrow: string;
  title: string;
  children: ReactNode;
  action: string;
  onAction: () => void;
};

function Guide({ eyebrow, title, children, action, onAction }: GuideProps) {
  return (
    <section className="wf-panel wf-guide">
      <p className="wf-eyebrow">{eyebrow}</p>
      <h3>{title}</h3>
      <p className="wf-guide-text">{children}</p>
      <Button variant="plain" className="wf-button" onClick={onAction}>
        <img src={arrowIcon} alt="" />
        {action}
      </Button>
    </section>
  );
}

/** 0 → "01" */
export function stepNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function statusLabel({ status, step, workflow }: WorkflowExecution): string {
  switch (status) {
    case "running":
      return `実行中 ${step + 1}/${workflow.steps.length}`;
    case "done":
      return "完了";
    case "failed":
      return "失敗";
    case "cancelled":
      return "中断";
  }
}

function formatTime(at: number): string {
  return new Date(at).toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
