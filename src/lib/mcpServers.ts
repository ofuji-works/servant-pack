import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Mirrors `McpConfig` in src-tauri/src/core/mcp.rs. */
export type McpConfig =
  | {
      type: "stdio";
      command: string;
      args: string[];
      env: Record<string, string>;
    }
  | { type: "http" | "sse"; url: string; headers: Record<string, string> };

/** Mirrors `McpServer` in src-tauri/src/core/mcp.rs. */
export type McpServer = {
  id: string;
  name: string;
  enabled: boolean;
  config: McpConfig;
};

export class McpServerExistsError extends Error {}

// Claude Code silently ignores servers with these names.
const RESERVED_NAMES = ["workspace", "claude-in-chrome", "computer-use"];

/** Says what is wrong with the name of a server, if anything. */
export function mcpNameProblem(name: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) {
    return "名前には半角の英数字・ハイフン・アンダースコアだけを使えます";
  }
  if (RESERVED_NAMES.includes(name)) {
    return `「${name}」は Claude Code が使う名前なので、登録できません`;
  }
  return null;
}

/**
 * Splits a command line at its spaces, except for those in quotes. Returns null
 * if a quote is not closed. A backslash only escapes a quote, a space or another
 * backslash, so that Windows paths can be written as they are.
 */
export function splitCommandLine(line: string): string[] | null {
  const words: string[] = [];
  let word: string | null = null;
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === "\\" && quote !== "'" && /["'\\\s]/.test(line[i + 1] ?? "")) {
      word = (word ?? "") + line[++i];
    } else if (quote !== null) {
      if (char === quote) quote = null;
      else word += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      word ??= "";
    } else if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else {
      word = (word ?? "") + char;
    }
  }
  if (quote !== null) return null;
  if (word !== null) words.push(word);
  return words;
}

/** The opposite of `splitCommandLine`. */
export function joinCommandLine(words: string[]): string {
  return words
    .map((word) =>
      word !== "" && !/[\s"'\\]/.test(word)
        ? word
        : `"${word.replace(/[\\"]/g, "\\$&")}"`,
    )
    .join(" ");
}

/** Reads one `name<separator>value` per line, or returns the first bad line. */
export function parsePairs(
  text: string,
  separator: "=" | ":",
): { pairs: Record<string, string> } | { badLine: string } {
  const pairs: [string, string][] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const at = line.indexOf(separator);
    const name = line.slice(0, Math.max(at, 0)).trim();
    if (name === "" || /\s/.test(name)) return { badLine: line.trim() };
    pairs.push([name, line.slice(at + 1).trim()]);
  }
  return { pairs: Object.fromEntries(pairs) };
}

/** The opposite of `parsePairs`. */
export function formatPairs(
  pairs: Record<string, string>,
  separator: "=" | ":",
): string {
  return Object.entries(pairs)
    .map(([name, value]) =>
      separator === "=" ? `${name}=${value}` : `${name}: ${value}`,
    )
    .join("\n");
}

export type McpServersState = {
  status: "loading" | "error" | "ready";
  // Oldest first.
  servers: McpServer[];
};

/** The MCP servers that the app gives to Claude Code. */
export function useMcpServers() {
  const [state, setState] = useState<McpServersState>({
    status: "loading",
    servers: [],
  });

  const load = useCallback(async () => {
    try {
      const servers = await invoke<McpServer[]>("mcp_list");
      setState({ status: "ready", servers });
    } catch (e) {
      console.error("failed to list the MCP servers", e);
      setState((prev) => ({ ...prev, status: "error" }));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const change = async (command: string, args: Record<string, unknown>) => {
    try {
      await invoke(command, args);
    } catch (e) {
      throw e === "exists" ? new McpServerExistsError() : e;
    } finally {
      await load();
    }
  };

  return {
    ...state,
    create: (name: string, config: McpConfig) =>
      change("mcp_create", { name, config }),
    update: (server: McpServer) => change("mcp_update", { server }),
    remove: (id: string) => change("mcp_delete", { id }),
  };
}
