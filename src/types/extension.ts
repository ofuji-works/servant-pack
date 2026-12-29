export type ExtensionKind = "skill" | "agent";

export type ExtensionEntry = {
  kind: ExtensionKind;
  name: string;
};

export type ExtensionDocument = {
  name: string;
  // Null when the file could not be read.
  content: string | null;
};

export type ResolveMode = "overwrite" | "skip" | "rename";
