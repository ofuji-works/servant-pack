/** Splits a Markdown file into its YAML frontmatter and the text below. */
function split(content: string): { frontmatter: string[]; body: string } {
  const lines = content.split(/\r?\n/);
  const end = lines.findIndex((line, i) => i > 0 && line.trim() === "---");
  if (lines[0]?.trim() !== "---" || end < 0) {
    return { frontmatter: [], body: content };
  }
  return {
    frontmatter: lines.slice(1, end),
    body: lines.slice(end + 1).join("\n"),
  };
}

export function withoutFrontmatter(content: string): string {
  return split(content).body;
}

export function parseFrontmatterField(
  content: string,
  field: string,
): string | null {
  const lines = split(content).frontmatter;
  const prefix = `${field}:`;
  const start = lines.findIndex((line) => line.startsWith(prefix));
  if (start < 0) return null;

  const value = lines[start].slice(prefix.length).trim();
  // YAML block scalar (`>` / `|`): the value is the indented lines below.
  if (/^[>|][+-]?$/.test(value)) {
    const block: string[] = [];
    for (const line of lines.slice(start + 1)) {
      if (!/^(\s+|$)/.test(line)) break;
      block.push(line.trim());
    }
    return block.join(" ").trim() || null;
  }
  return value.replace(/^["']|["']$/g, "") || null;
}
