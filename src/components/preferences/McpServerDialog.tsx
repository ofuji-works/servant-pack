import { useId, useState } from "react";
import {
  Input,
  RadioGroup,
  RadioGroupItem,
  Textarea,
} from "@sun-asterisk/nova";
import {
  McpServerExistsError,
  formatPairs,
  joinCommandLine,
  mcpNameProblem,
  parsePairs,
  splitCommandLine,
} from "../../lib/mcpServers";
import type { McpConfig, McpServer } from "../../lib/mcpServers";
import { FormDialog } from "../FormDialog";

const TYPES: { value: McpConfig["type"]; label: string; hint: string }[] = [
  { value: "stdio", label: "コマンド", hint: "このPCで起動する" },
  { value: "http", label: "HTTP", hint: "URLに接続する" },
  { value: "sse", label: "SSE", hint: "HTTPに未対応の古いサーバー" },
];

type Props = {
  // Null to add one.
  server: McpServer | null;
  onSave: (name: string, config: McpConfig) => Promise<void>;
  onCancel: () => void;
};

/** Asks how to reach an MCP server. */
export function McpServerDialog({ server, onSave, onCancel }: Props) {
  const id = useId();
  const config = server?.config;
  const [nameInput, setNameInput] = useState(server?.name ?? "");
  const [type, setType] = useState<McpConfig["type"]>(config?.type ?? "stdio");
  const [command, setCommand] = useState(
    config?.type === "stdio"
      ? joinCommandLine([config.command, ...config.args])
      : "",
  );
  const [env, setEnv] = useState(
    config?.type === "stdio" ? formatPairs(config.env, "=") : "",
  );
  const [url, setUrl] = useState(
    config && config.type !== "stdio" ? config.url : "",
  );
  const [headers, setHeaders] = useState(
    config && config.type !== "stdio" ? formatPairs(config.headers, ":") : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = nameInput.trim();

  /** Returns what is wrong as a text. */
  const readConfig = (): McpConfig | string => {
    if (type === "stdio") {
      const words = splitCommandLine(command);
      if (words === null) return "コマンドの引用符が閉じていません";
      if (!words[0]) return "コマンドを入力してください";
      const result = parsePairs(env, "=");
      if ("badLine" in result) {
        return `環境変数は「名前=値」の形で書いてください: ${result.badLine}`;
      }
      return {
        type,
        command: words[0],
        args: words.slice(1),
        env: result.pairs,
      };
    }
    if (!/^https?:\/\/\S+$/.test(url.trim())) {
      return "URL は http:// か https:// で始めてください";
    }
    const result = parsePairs(headers, ":");
    if ("badLine" in result) {
      return `ヘッダーは「名前: 値」の形で書いてください: ${result.badLine}`;
    }
    return { type, url: url.trim(), headers: result.pairs };
  };

  const submit = async () => {
    const config = readConfig();
    const problem =
      mcpNameProblem(name) ?? (typeof config === "string" ? config : null);
    if (problem !== null || typeof config === "string") {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await onSave(name, config);
    } catch (e) {
      // Not the server itself, which may hold access tokens.
      console.error(`failed to save the MCP server ${name}`, e);
      setError(
        e instanceof McpServerExistsError
          ? "同じ名前のMCPサーバーがすでにあります"
          : `保存できませんでした: ${String(e)}`,
      );
      setBusy(false);
    }
  };

  /** Hides the error as soon as the user corrects something. */
  const edit =
    (set: (value: string) => void) => (e: { target: { value: string } }) => {
      set(e.target.value);
      setError(null);
    };

  return (
    <FormDialog
      eyebrow="MCP SERVER"
      title={server ? "MCPサーバーを編集" : "MCPサーバーを追加"}
      lead="接続方法は、使いたいMCPサーバーの説明書にあります。信頼できるものだけを登録してください。"
      summary="新しく始めるセッションから使えます。"
      error={error}
      action={server ? "保存" : "追加"}
      ready={name !== "" && (type === "stdio" ? command : url).trim() !== ""}
      busy={busy}
      onSubmit={submit}
      onCancel={onCancel}
    >
      <div className="wf-field">
        <label htmlFor={`${id}-name`}>
          名前（半角の英数字・ハイフン・アンダースコア）
        </label>
        <Input
          id={`${id}-name`}
          classNames={{ wrapper: "wf-input" }}
          placeholder="playwright"
          value={nameInput}
          onChange={edit(setNameInput)}
          autoFocus
        />
      </div>

      <RadioGroup
        className="mcp-types"
        aria-label="接続方法"
        value={type}
        onValueChange={(value) => {
          setType(value as McpConfig["type"]);
          setError(null);
        }}
      >
        {TYPES.map(({ value, label, hint }) => (
          <div key={value} className="request-option">
            <RadioGroupItem id={`${id}-${value}`} value={value} />
            <label htmlFor={`${id}-${value}`}>
              {label}
              <span>{hint}</span>
            </label>
          </div>
        ))}
      </RadioGroup>

      {type === "stdio" ? (
        <>
          <div className="wf-field">
            <label htmlFor={`${id}-command`}>コマンド（引数も続けて書く）</label>
            <Input
              id={`${id}-command`}
              classNames={{ wrapper: "wf-input" }}
              placeholder="npx -y @playwright/mcp@latest"
              value={command}
              onChange={edit(setCommand)}
            />
          </div>
          <div className="wf-field">
            <label htmlFor={`${id}-env`}>環境変数（任意・1行に1つ）</label>
            <Textarea
              id={`${id}-env`}
              className="form-dialog-textarea mcp-pairs"
              placeholder="API_KEY=xxxx"
              spellCheck={false}
              value={env}
              onChange={edit(setEnv)}
            />
          </div>
        </>
      ) : (
        <>
          <div className="wf-field">
            <label htmlFor={`${id}-url`}>URL</label>
            <Input
              id={`${id}-url`}
              classNames={{ wrapper: "wf-input" }}
              placeholder="https://example.com/mcp"
              value={url}
              onChange={edit(setUrl)}
            />
          </div>
          <div className="wf-field">
            <label htmlFor={`${id}-headers`}>ヘッダー（任意・1行に1つ）</label>
            <Textarea
              id={`${id}-headers`}
              className="form-dialog-textarea mcp-pairs"
              placeholder="Authorization: Bearer xxxx"
              spellCheck={false}
              value={headers}
              onChange={edit(setHeaders)}
            />
          </div>
        </>
      )}
    </FormDialog>
  );
}
