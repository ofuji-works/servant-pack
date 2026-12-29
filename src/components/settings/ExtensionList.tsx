import { Button } from "@sun-asterisk/nova";
import { parseFrontmatterField } from "../../lib/frontmatter";
import type { ExtensionDocument } from "../../types/extension";
import docIcon from "../../assets/skillroom/skill-doc.svg";

type Props = {
  documents: ExtensionDocument[];
  isUnsaved: (name: string) => boolean;
  disabled: boolean;
  selected: string;
  onSelect: (name: string) => void;
};

export function ExtensionList({
  documents,
  isUnsaved,
  disabled,
  selected,
  onSelect,
}: Props) {
  return (
    <ul className="ext-list">
      {documents.map(({ name, content }) => {
        const description =
          content && parseFrontmatterField(content, "description");
        return (
          <li key={name}>
            <Button
              variant="plain"
              className="library-row skill-row"
              disabled={disabled}
              aria-current={name === selected || undefined}
              onClick={() => onSelect(name)}
            >
              <span className="library-tile library-tile-skill">
                <img src={docIcon} alt="" />
              </span>
              <span className="library-text">
                <span className="library-name" title={name}>
                  {name}
                </span>
                {description && (
                  <span className="library-detail">{description}</span>
                )}
              </span>
              {isUnsaved(name) && <span className="ext-unsaved">未保存</span>}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
