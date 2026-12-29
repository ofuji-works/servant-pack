import { Badge, Button, IconTrash } from "@sun-asterisk/nova";
import {
  parseFrontmatterField,
  withoutFrontmatter,
} from "../../lib/frontmatter";
import type { ExtensionDocument } from "../../types/extension";
import { Markdown } from "../Markdown";

type Props = {
  document: ExtensionDocument;
  onDelete: () => void;
};

/** What a skill or an agent says. */
export function ExtensionDetail({
  document: { name, content },
  onDelete,
}: Props) {
  const field = (key: string) => content && parseFrontmatterField(content, key);
  const version = field("version");
  const description = field("description");
  const body = content && withoutFrontmatter(content).trim();

  return (
    <section className="wf-panel ext-detail" aria-label={name}>
      <header className="ext-detail-header">
        <h3>{name}</h3>
        {version && (
          <Badge variant="label" className="count-badge">
            v{version.replace(/^v/i, "")}
          </Badge>
        )}
        <Button
          variant="plain"
          className="wf-button wf-button-danger"
          onClick={onDelete}
        >
          <IconTrash />
          削除
        </Button>
      </header>
      {/* Focusable so that the keyboard can scroll it. */}
      <div className="ext-detail-body" tabIndex={0}>
        {description && <p className="ext-description">{description}</p>}
        {body ? (
          <Markdown>{body}</Markdown>
        ) : (
          <p className="wf-message">
            {content === null
              ? "ファイルを読み込めませんでした"
              : "本文はありません"}
          </p>
        )}
      </div>
    </section>
  );
}
