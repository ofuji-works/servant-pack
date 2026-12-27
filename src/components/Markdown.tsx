import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { openUrl } from "@tauri-apps/plugin-opener";

const COMPONENTS: Components = {
  // Following a link in place would replace the app itself.
  a: ({ href, children }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        if (href && /^(https?|mailto):/i.test(href)) {
          openUrl(href).catch((err) => console.error("openUrl failed", err));
        }
      }}
    >
      {children}
    </a>
  ),
  // Replies are not trusted to load remote images.
  img: ({ alt }) => <span>[画像: {alt || "説明なし"}]</span>,
};

type Props = {
  children: string;
};

/** Renders text written by Claude. */
export function Markdown({ children }: Props) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
