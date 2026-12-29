import type { ExtensionKind } from "../types/extension";

/** A file of a skill or an agent while it is being edited. */
export type Draft = {
  // The file as it was when the editing began.
  base: string;
  // Always with "\n" as the line break, as the editor has it.
  text: string;
};

export type Drafts = Record<string, Draft>;

/** Without a `path`, what the keys of all files of the extension start with. */
export function draftKey(
  kind: ExtensionKind,
  name: string,
  path = "",
): string {
  return `${kind}/${name}/${path}`;
}

export function newDraft(content: string): Draft {
  return { base: content, text: normalize(content) };
}

export function isChanged({ base, text }: Draft): boolean {
  return text !== normalize(base);
}

/** What to write to the file, with the line breaks that it had before. */
export function fileContent({ base, text }: Draft): string {
  return base.includes("\r\n") ? text.replace(/\n/g, "\r\n") : text;
}

function normalize(content: string): string {
  return content.replace(/\r\n/g, "\n");
}
