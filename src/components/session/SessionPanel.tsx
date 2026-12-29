import type { ReactNode } from "react";
import { Button, Tabs, TabsContent } from "@sun-asterisk/nova";
import type { SessionTab } from "../../lib/sessions";
import { IconTabsList } from "../IconTabsList";
import type { IconTab } from "../IconTabsList";
import flowOn from "../../assets/skillroom/flow-toggle.svg";
import flowOff from "../../assets/skillroom/flow-toggle-off.svg";
import skillsOn from "../../assets/skillroom/skills-toggle-on.svg";
import skillsOff from "../../assets/skillroom/skills-toggle.svg";
import chatOn from "../../assets/skillroom/chat-toggle.svg";
import chatOff from "../../assets/skillroom/chat-toggle-off.svg";
import terminalIcon from "../../assets/skillroom/terminal.svg";

const TABS: IconTab<SessionTab>[] = [
  {
    value: "workflows",
    label: "ワークフロー",
    iconOn: flowOn,
    iconOff: flowOff,
  },
  { value: "skills", label: "スキル", iconOn: skillsOn, iconOff: skillsOff },
  { value: "chat", label: "チャット", iconOn: chatOn, iconOff: chatOff },
];

type Props = {
  title: string;
  // Where it works, unless that is the app's own directory.
  directory: string | null;
  tab: SessionTab;
  onTabChange: (tab: SessionTab) => void;
  terminalOpen: boolean;
  onToggleTerminal: () => void;
  contents: Record<SessionTab, ReactNode>;
};

/** The left side of home: everything that belongs to the current session. */
export function SessionPanel({
  title,
  directory,
  tab,
  onTabChange,
  terminalOpen,
  onToggleTerminal,
  contents,
}: Props) {
  return (
    <section className="session-panel" aria-label={title}>
      <header className="session-header">
        <div>
          <h2>{title}</h2>
          {directory && (
            <p title={directory}>
              {directory.split(/[\\/]/).filter(Boolean).pop() ?? directory}
            </p>
          )}
        </div>
        <Button
          variant="plain"
          className="header-button terminal-toggle"
          aria-pressed={terminalOpen}
          onClick={onToggleTerminal}
        >
          <img src={terminalIcon} alt="" />
          <span>ターミナル</span>
        </Button>
      </header>
      <Tabs
        className="session-tabs"
        value={tab}
        onValueChange={(value) => onTabChange(value as SessionTab)}
      >
        <IconTabsList label="表示の切り替え" tabs={TABS} value={tab} />
        {TABS.map(({ value }) => (
          <TabsContent key={value} value={value} className="library-content">
            {contents[value]}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
