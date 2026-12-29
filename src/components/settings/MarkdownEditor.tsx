import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { markdown as markdownLanguage } from "@codemirror/lang-markdown";
import { oneDark } from "@codemirror/theme-one-dark";

const PLAIN = [EditorView.lineWrapping];
const MARKDOWN = [markdownLanguage(), ...PLAIN];
const SETUP = { foldGutter: false, highlightActiveLine: false };

type Props = {
  label: string;
  // Whether to highlight it as Markdown.
  markdown: boolean;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
};

export default function MarkdownEditor({
  label,
  markdown,
  value,
  readOnly,
  onChange,
}: Props) {
  return (
    <CodeMirror
      aria-label={label}
      className="ext-editor"
      value={value}
      onChange={onChange}
      readOnly={readOnly}
      // Otherwise WebKit keeps typing into it behind an open dialog.
      editable={!readOnly}
      extensions={markdown ? MARKDOWN : PLAIN}
      basicSetup={SETUP}
      theme={oneDark}
      height="100%"
      autoFocus
    />
  );
}
