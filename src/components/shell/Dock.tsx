import { Button } from "@sun-asterisk/nova";
import type { AppView } from "../../types/view";
import brandIcon from "../../assets/skillroom/brand.svg";
import workspaceIcon from "../../assets/skillroom/dock-workspace.svg";
import flowIcon from "../../assets/skillroom/dock-flow.svg";
import skillsIcon from "../../assets/skillroom/dock-skills.svg";
import marketIcon from "../../assets/skillroom/dock-market.svg";
import settingsIcon from "../../assets/skillroom/dock-settings.svg";
import filesIcon from "../../assets/skillroom/dock-files.svg";
import localRuntime from "../../assets/skillroom/local-runtime.svg";

type Props = {
  view: AppView;
  onNavigate: (view: AppView) => void;
  onUnavailable: (label: string) => void;
};

type DockItem = {
  label: string;
  icon: string;
  className: string;
  // Items without a view are designed but not implemented yet.
  view?: AppView;
};

const ITEMS: DockItem[] = [
  {
    label: "ワーク",
    icon: workspaceIcon,
    className: "dock-item-work",
    view: "home",
  },
  {
    label: "ワークフロー",
    icon: flowIcon,
    className: "dock-item-flow",
    view: "workspace",
  },
  {
    label: "スキル",
    icon: skillsIcon,
    className: "dock-item-skills",
    view: "extensions",
  },
  {
    label: "ファイル",
    icon: filesIcon,
    className: "dock-item-files",
    view: "files",
  },
  { label: "Market", icon: marketIcon, className: "dock-item-market" },
  {
    label: "設定",
    icon: settingsIcon,
    className: "dock-item-settings",
    view: "settings",
  },
];

export function Dock({ view, onNavigate, onUnavailable }: Props) {
  return (
    <nav className="dock" aria-label="メインナビゲーション">
      <span className="dock-brand">
        <img src={brandIcon} alt="" />
      </span>
      <div className="dock-items">
        {ITEMS.map((item) => {
          const target = item.view;
          return (
            <Button
              key={item.label}
              variant="plain"
              className={`dock-item ${item.className}`}
              aria-current={target === view ? "page" : undefined}
              onClick={() =>
                target ? onNavigate(target) : onUnavailable(item.label)
              }
            >
              <img src={item.icon} alt="" />
              <span>{item.label}</span>
            </Button>
          );
        })}
      </div>
      <img className="dock-runtime" src={localRuntime} alt="" />
    </nav>
  );
}
