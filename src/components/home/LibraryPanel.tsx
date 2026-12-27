import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Badge,
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@sun-asterisk/nova";
import { listSkillSummaries } from "../../lib/skills";
import type { SkillSummary } from "../../lib/skills";
import { SAMPLE_WORKFLOWS } from "./workflows";
import flowOn from "../../assets/skillroom/flow-toggle.svg";
import flowOff from "../../assets/skillroom/flow-toggle-off.svg";
import skillsOn from "../../assets/skillroom/skills-toggle-on.svg";
import skillsOff from "../../assets/skillroom/skills-toggle.svg";
import chartIcon from "../../assets/skillroom/chart.svg";
import flowTileIcon from "../../assets/skillroom/flow-tile.svg";
import skillIcon from "../../assets/skillroom/skill-doc.svg";

type Tab = "workflows" | "skills";

type Props = {
  onOpenChat: () => void;
  onRunWorkflow: () => void;
  onOpenWorkspace: () => void;
  onOpenMarket: () => void;
};

type SkillsState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; skills: SkillSummary[] };

export function LibraryPanel({
  onOpenChat,
  onRunWorkflow,
  onOpenWorkspace,
  onOpenMarket,
}: Props) {
  const [tab, setTab] = useState<Tab>("workflows");
  const [skillsState, setSkillsState] = useState<SkillsState>({
    status: "loading",
  });

  useEffect(() => {
    let cancelled = false;
    listSkillSummaries()
      .then((skills) => {
        if (!cancelled) setSkillsState({ status: "ready", skills });
      })
      .catch((e) => {
        console.error("failed to list skills", e);
        if (!cancelled) setSkillsState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Tabs
      className="library-panel"
      value={tab}
      onValueChange={(value) => setTab(value as Tab)}
    >
      <TabsList className="library-toggle" aria-label="一覧の切り替え">
        <TabsTrigger
          value="workflows"
          className="library-toggle-item"
          aria-label="ワークフロー"
        >
          <img src={tab === "workflows" ? flowOn : flowOff} alt="" />
        </TabsTrigger>
        <TabsTrigger
          value="skills"
          className="library-toggle-item"
          aria-label="スキル"
        >
          <img src={tab === "skills" ? skillsOn : skillsOff} alt="" />
        </TabsTrigger>
      </TabsList>
      <Button
        variant="plain"
        className="header-button library-chat"
        onClick={onOpenChat}
      >
        チャットを開く
      </Button>

      <TabsContent value="workflows" className="library-content">
        <LibraryHeading title="WORKFLOWS" count={SAMPLE_WORKFLOWS.length} />
        <ul className="library-list">
          {SAMPLE_WORKFLOWS.map((workflow) => {
            const ready = workflow.status === "ready";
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
                <LibraryText name={workflow.name} detail={workflow.detail} />
                <Button
                  variant={ready ? "primary" : "secondary"}
                  className="library-row-action"
                  aria-label={`${workflow.name}を${ready ? "実行" : "編集"}`}
                  onClick={ready ? onRunWorkflow : onOpenWorkspace}
                >
                  {ready ? "実行" : "編集"}
                </Button>
              </li>
            );
          })}
        </ul>
        <LibraryLink onClick={onOpenWorkspace}>すべてのワークフロー</LibraryLink>
      </TabsContent>

      <TabsContent value="skills" className="library-content">
        <LibraryHeading
          title="SKILLS"
          count={
            skillsState.status === "ready"
              ? skillsState.skills.length
              : undefined
          }
        />
        <SkillList state={skillsState} />
        <LibraryLink onClick={onOpenMarket}>Marketでスキルを探す</LibraryLink>
      </TabsContent>
    </Tabs>
  );
}

function SkillList({ state }: { state: SkillsState }) {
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
        <li key={skill.name} className="library-row">
          <span className="library-tile library-tile-skill">
            <img src={skillIcon} alt="" />
          </span>
          <LibraryText name={skill.name} detail={skillDetail(skill)} />
          <Badge variant="label" className="skill-badge">
            取得済み
          </Badge>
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

function LibraryHeading({ title, count }: { title: string; count?: number }) {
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
    <div className="library-text">
      <p className="library-name" title={name}>
        {name}
      </p>
      {detail !== "" && (
        <p className="library-detail" title={detail}>
          {detail}
        </p>
      )}
    </div>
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
