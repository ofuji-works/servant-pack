import { useEffect, useState } from "react";
import {
  parseFrontmatterField,
  withoutFrontmatter,
} from "../../lib/frontmatter";
import { imageType, isHtml, isMarkdown, isPdf } from "../../lib/files";
import type { FileContent } from "../../lib/files";
import { Markdown } from "../Markdown";

type Props = {
  path: string;
  file: FileContent;
};

/** Shows a file the way it is meant to be seen, as far as the app can. */
export function FilePreview({ path, file }: Props) {
  const { content, bytes, problem } = file;
  if (bytes) return <Media path={path} bytes={bytes} />;
  if (content === null) {
    return <p className="wf-message ext-loading">{problem}</p>;
  }
  if (isHtml(path)) {
    return (
      // The page may run scripts, but without this app's origin.
      <div className="run-preview">
        <iframe
          title={path}
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={content}
        />
      </div>
    );
  }
  if (!isMarkdown(path)) {
    return (
      <pre className="ext-detail-body ext-source" tabIndex={0}>
        {content}
      </pre>
    );
  }
  const description = parseFrontmatterField(content, "description");
  const body = withoutFrontmatter(content).trim();
  return (
    // Focusable so that the keyboard can scroll it.
    <div className="ext-detail-body" tabIndex={0}>
      {description && <p className="ext-description">{description}</p>}
      {body ? (
        <Markdown>{body}</Markdown>
      ) : (
        <p className="wf-message">本文はありません</p>
      )}
    </div>
  );
}

type MediaProps = {
  path: string;
  bytes: Uint8Array<ArrayBuffer>;
};

/** A picture or a PDF, which the web view shows by itself. */
function Media({ path, bytes }: MediaProps) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const type = isPdf(path) ? "application/pdf" : (imageType(path) ?? "");
    const next = URL.createObjectURL(new Blob([bytes], { type }));
    setUrl(next);
    setFailed(false);
    return () => URL.revokeObjectURL(next);
  }, [path, bytes]);

  if (!url) return null;
  if (isPdf(path)) {
    return (
      <div className="run-preview">
        <iframe title={path} src={url} />
      </div>
    );
  }
  if (failed) {
    return (
      <p className="wf-message ext-loading">画像を表示できませんでした</p>
    );
  }
  return (
    <div className="file-image" tabIndex={0}>
      <img src={url} alt={path} onError={() => setFailed(true)} />
    </div>
  );
}
