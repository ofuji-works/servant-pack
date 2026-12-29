import { useRef } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sun-asterisk/nova";
import { SKILL_MD } from "../../lib/skillFiles";
import type { SkillEntry } from "../../lib/skillFiles";

export type MenuTarget = {
  // Null for the skill itself.
  entry: SkillEntry | null;
  x: number;
  y: number;
};

export type MenuAction = "file" | "directory" | "rename" | "delete";

type Props = {
  target: MenuTarget;
  onSelect: (action: MenuAction) => void;
  onClose: () => void;
};

/** What a right click on the file tree offers, at the pointer. */
export function FileTreeMenu({
  target: { entry, x, y },
  onSelect,
  onClose,
}: Props) {
  // What had the focus, to give it back.
  const previous = useRef(document.activeElement);
  const selected = useRef(false);

  const item = (action: MenuAction, label: string) => (
    <DropdownMenuItem
      // A skill is none without this file.
      disabled={
        entry?.path === SKILL_MD && (action === "rename" || action === "delete")
      }
      onSelect={() => {
        selected.current = true;
        onSelect(action);
      }}
    >
      {label}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu open modal={false} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span className="file-tree-menu-anchor" style={{ left: x, top: y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="file-tree-menu"
        align="start"
        aria-label={entry?.name ?? "スキル"}
        onContextMenu={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // A dialog that was opened from here keeps the focus.
          if (!selected.current && previous.current instanceof HTMLElement) {
            previous.current.focus();
          }
        }}
      >
        {item("file", "ファイルを追加")}
        {item("directory", "フォルダを追加")}
        {entry && (
          <>
            <DropdownMenuSeparator />
            {item("rename", "名前を変更")}
            {item("delete", "削除")}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
