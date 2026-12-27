import { Button, IconTrash, Switch } from "@sun-asterisk/nova";
import type { ExtensionEntry } from "../../types/extension";

type Props = {
  entries: ExtensionEntry[];
  emptyMessage: string;
  onToggle: (name: string) => void;
  onDelete: (name: string) => void;
  onSelect: (name: string) => void;
};

export function ExtensionList({
  entries,
  emptyMessage,
  onToggle,
  onDelete,
  onSelect,
}: Props) {
  if (entries.length === 0) {
    return <p className="extension-empty">{emptyMessage}</p>;
  }

  return (
    <ul className="extension-list">
      {entries.map((entry) => (
        <li key={entry.name} className="extension-row">
          <Button
            variant="plain"
            className="extension-name"
            onClick={() => onSelect(entry.name)}
            title={`View ${entry.name}`}
          >
            <span>{entry.name}</span>
          </Button>
          <label className="extension-toggle">
            <Switch
              checked={entry.enabled}
              onCheckedChange={() => onToggle(entry.name)}
              aria-label={`Enable ${entry.name}`}
            />
            <span>{entry.enabled ? "enabled" : "disabled"}</span>
          </label>
          <Button
            iconOnly
            variant="plain"
            onClick={() => onDelete(entry.name)}
            aria-label={`Delete ${entry.name}`}
          >
            <IconTrash />
          </Button>
        </li>
      ))}
    </ul>
  );
}
