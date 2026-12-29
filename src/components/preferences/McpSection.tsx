import { useState } from "react";
import { Badge, Button, IconTrash, Switch } from "@sun-asterisk/nova";
import { useToast } from "../../context/ToastContext";
import { joinCommandLine, useMcpServers } from "../../lib/mcpServers";
import type { McpConfig, McpServer } from "../../lib/mcpServers";
import { ConfirmDialog } from "../settings/ConfirmDialog";
import { McpServerDialog } from "./McpServerDialog";
import plusIcon from "../../assets/skillroom/wf-plus.svg";

const TYPE_LABELS: Record<McpConfig["type"], string> = {
  stdio: "コマンド",
  http: "HTTP",
  sse: "SSE",
};

type Props = {
  // Called once new sessions get other servers.
  onChange: () => void;
};

/** The MCP servers that Claude Code can use in the sessions of the app. */
export function McpSection({ onChange }: Props) {
  const { showToast } = useToast();
  const { status, servers, create, update, remove } = useMcpServers();
  // The server in the dialog, or "new" to add one.
  const [editing, setEditing] = useState<McpServer | "new" | null>(null);
  const [deleting, setDeleting] = useState<McpServer | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (name: string, config: McpConfig) => {
    if (editing === null) return;
    if (editing === "new") await create(name, config);
    else await update({ ...editing, name, config });
    setEditing(null);
    onChange();
    showToast(
      "success",
      editing === "new"
        ? `「${name}」を追加しました`
        : `「${name}」を保存しました`,
    );
  };

  const toggle = async (server: McpServer, enabled: boolean) => {
    setBusy(true);
    try {
      await update({ ...server, enabled });
      onChange();
    } catch (e) {
      console.error(`failed to switch the MCP server ${server.name}`, e);
      showToast("error", `「${server.name}」を切り替えられませんでした`);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (deleting === null) return;
    const { id, name } = deleting;
    setDeleting(null);
    try {
      await remove(id);
      onChange();
      showToast("success", `「${name}」を削除しました`);
    } catch (e) {
      console.error(`failed to delete the MCP server ${name}`, e);
      showToast("error", `「${name}」を削除できませんでした`);
    }
  };

  return (
    <section className="wf-panel" aria-label="MCPサーバー">
      <div className="wf-panel-heading">
        <h3>MCPサーバー</h3>
        <Button
          variant="plain"
          className="wf-button-primary"
          onClick={() => setEditing("new")}
        >
          <img src={plusIcon} alt="" />
          追加
        </Button>
      </div>
      <p className="wf-message">
        Claude Code に、外部のサービスやツールを使わせるための接続先です。
      </p>
      {servers.length === 0 ? (
        <p className="mcp-empty" role="status">
          {status === "loading"
            ? "読み込み中…"
            : status === "error"
              ? "MCPサーバーを読み込めませんでした"
              : "このアプリで追加したMCPサーバーはまだありません"}
        </p>
      ) : (
        <ul className="mcp-list">
          {servers.map((server) => (
            <li key={server.id} className="mcp-server">
              <Switch
                aria-label={`「${server.name}」を使う`}
                checked={server.enabled}
                disabled={busy}
                onCheckedChange={(enabled) => toggle(server, enabled)}
              />
              <div className="mcp-server-text">
                <p>
                  {server.name}
                  <Badge variant="label" className="count-badge">
                    {TYPE_LABELS[server.config.type]}
                  </Badge>
                </p>
                <p>
                  {server.config.type === "stdio"
                    ? joinCommandLine([
                        server.config.command,
                        ...server.config.args,
                      ])
                    : server.config.url}
                </p>
              </div>
              <Button
                variant="plain"
                className="wf-button"
                aria-label={`「${server.name}」を編集`}
                onClick={() => setEditing(server)}
              >
                編集
              </Button>
              <Button
                variant="plain"
                className="wf-button wf-button-danger"
                aria-label={`「${server.name}」を削除`}
                onClick={() => setDeleting(server)}
              >
                <IconTrash />
                削除
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ul className="pref-notes">
        <li>
          まだ使っていないセッションと、これから開くセッションに反映されます。
        </li>
        <li>
          接続の状態を見るときや、サービスへのログインが必要なときは、ワークのターミナルで
          /mcp と入力してください。
        </li>
        <li>
          Claude Code
          に登録済みのMCPサーバーも、ここに追加しなくてもそのまま使えます。
        </li>
        <li>
          環境変数とヘッダーの値は、暗号化せずにこのPCに保存します。
        </li>
      </ul>

      {editing !== null && (
        <McpServerDialog
          server={editing === "new" ? null : editing}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
      {deleting !== null && (
        <ConfirmDialog
          title={`「${deleting.name}」を削除しますか？`}
          description="接続の設定を削除します。この操作は元に戻せません。"
          action="削除"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
