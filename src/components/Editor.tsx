import { useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { oneDark } from "@codemirror/theme-one-dark";
import { vim } from "@replit/codemirror-vim";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sun-asterisk/nova";

type Mode = "source" | "preview";

const INITIAL_MD = "# Untitled\n\n";

export function Editor() {
  const [content, setContent] = useState<string>(INITIAL_MD);
  const [mode, setMode] = useState<Mode>("preview");

  return (
    <Tabs
      className="editor"
      value={mode}
      onValueChange={(value) => setMode(value as Mode)}
    >
      <TabsList className="editor-tabs">
        <TabsTrigger value="source">Edit</TabsTrigger>
        <TabsTrigger value="preview">Preview</TabsTrigger>
      </TabsList>
      <TabsContent value="source" className="editor-body">
        <CodeMirror
          value={content}
          onChange={setContent}
          extensions={[vim(), markdown()]}
          theme={oneDark}
          height="100%"
          style={{ height: "100%" }}
        />
      </TabsContent>
      <TabsContent value="preview" className="editor-body editor-preview markdown">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
      </TabsContent>
    </Tabs>
  );
}
