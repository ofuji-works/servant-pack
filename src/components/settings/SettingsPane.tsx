import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@sun-asterisk/nova";
import type {
  ExtensionDocument,
  ExtensionKind,
  ResolveMode,
} from "../../types/extension";
import { useToast } from "../../context/ToastContext";
import {
  AgentExistsError,
  deleteAgent,
  importAgent,
  listAgents,
  readAgent,
} from "../../lib/agents";
import {
  SkillExistsError,
  SkillMdMissingError,
  deleteSkill,
  importSkill,
  listSkills,
  readSkill,
} from "../../lib/skills";
import { ConflictDialog } from "./ConflictDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { ExtensionDetail } from "./ExtensionDetail";
import { ExtensionList } from "./ExtensionList";
import { ImportModal } from "./ImportModal";
import plusIcon from "../../assets/skillroom/wf-plus.svg";

const KINDS: ExtensionKind[] = ["skill", "agent"];

const LABELS: Record<ExtensionKind, string> = {
  skill: "スキル",
  agent: "エージェント",
};

type Documents = {
  status: "loading" | "error" | "ready";
  documents: ExtensionDocument[];
};

const LOADING: Documents = { status: "loading", documents: [] };

type Conflict = {
  existingName: string;
  srcPath: string;
};

async function loadDocuments(
  kind: ExtensionKind,
): Promise<ExtensionDocument[]> {
  const [entries, read] =
    kind === "skill"
      ? [await listSkills(), readSkill]
      : [await listAgents(), readAgent];
  return Promise.all(
    entries.map(async ({ name }) => ({
      name,
      // An unreadable file should still be listed, and can be deleted.
      content: await read(name).catch((e) => {
        console.error(`failed to read ${kind} ${name}`, e);
        return null;
      }),
    })),
  );
}

/** The skills and agents of the app: a list, and what the chosen one says. */
export function SettingsPane() {
  const { showToast } = useToast();
  const [kind, setKind] = useState<ExtensionKind>("skill");
  const [loaded, setLoaded] = useState<Record<ExtensionKind, Documents>>({
    skill: LOADING,
    agent: LOADING,
  });
  const [selectedName, setSelectedName] = useState<
    Record<ExtensionKind, string | null>
  >({ skill: null, agent: null });
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async (kind: ExtensionKind) => {
    let next: Documents;
    try {
      next = { status: "ready", documents: await loadDocuments(kind) };
    } catch (e) {
      console.error(`failed to list ${kind}s`, e);
      next = { status: "error", documents: [] };
    }
    setLoaded((prev) => ({ ...prev, [kind]: next }));
  }, []);

  useEffect(() => {
    const loadAll = () => KINDS.forEach((kind) => void load(kind));
    loadAll();
    // The files may have been changed outside the app in the meantime.
    window.addEventListener("focus", loadAll);
    return () => window.removeEventListener("focus", loadAll);
  }, [load]);

  const { status, documents } = loaded[kind];
  const selected =
    documents.find((d) => d.name === selectedName[kind]) ?? documents[0];
  const label = LABELS[kind];

  const select = (name: string) =>
    setSelectedName((prev) => ({ ...prev, [kind]: name }));

  const confirmDelete = async () => {
    if (deleting === null) return;
    setDeleting(null);
    try {
      await (kind === "agent" ? deleteAgent(deleting) : deleteSkill(deleting));
      showToast("success", `「${deleting}」を削除しました`);
    } catch (e) {
      showToast("error", `「${deleting}」を削除できませんでした: ${String(e)}`);
    }
    await load(kind);
  };

  const importFrom = async (
    srcPath: string,
    mode: Parameters<typeof importSkill>[1],
  ) => {
    try {
      const { name } = await (kind === "agent"
        ? importAgent(srcPath, mode)
        : importSkill(srcPath, mode));
      setConflict(null);
      await load(kind);
      select(name);
      showToast("success", `「${name}」を取り込みました`);
    } catch (e) {
      if (e instanceof AgentExistsError || e instanceof SkillExistsError) {
        const existingName =
          e instanceof AgentExistsError ? e.name : e.skillName;
        setConflict({ existingName, srcPath });
        return;
      }
      showToast(
        "error",
        e instanceof SkillMdMissingError
          ? "取り込めませんでした: SKILL.md が見つかりません"
          : `取り込めませんでした: ${String(e)}`,
      );
    }
  };

  const resolveConflict = async (mode: ResolveMode, newName = "") => {
    if (conflict === null) return;
    if (mode === "skip") setConflict(null);
    else if (mode === "rename") {
      await importFrom(conflict.srcPath, { mode, newName });
    } else await importFrom(conflict.srcPath, { mode });
  };

  return (
    <div className="ext-view">
      <header className="wf-intro">
        <div>
          <p className="wf-eyebrow">SKILL LIBRARY</p>
          <h2 className="wf-title">スキル</h2>
        </div>
        <Button
          variant="plain"
          className="wf-button-primary"
          onClick={() => setImportOpen(true)}
        >
          <img src={plusIcon} alt="" />
          {label}を取り込む
        </Button>
      </header>

      <Tabs
        className="ext-columns"
        value={kind}
        onValueChange={(value) => setKind(value as ExtensionKind)}
      >
        <div className="wf-panel ext-side">
          <TabsList className="ext-tabs" aria-label="種類">
            {KINDS.map((k) => (
              <TabsTrigger key={k} value={k}>
                {LABELS[k]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={kind} className="ext-list-area">
            {documents.length === 0 ? (
              <p className="wf-message" role="status">
                {status === "loading"
                  ? "読み込み中…"
                  : status === "error"
                    ? `${label}を読み込めませんでした`
                    : `${label}はまだありません`}
              </p>
            ) : (
              <ExtensionList
                documents={documents}
                selected={selected.name}
                onSelect={select}
              />
            )}
          </TabsContent>
        </div>

        {selected ? (
          <ExtensionDetail
            // Starts every document at its top.
            key={`${kind}/${selected.name}`}
            document={selected}
            onDelete={() => setDeleting(selected.name)}
          />
        ) : (
          <section className="wf-panel ext-detail ext-detail-empty">
            {status === "ready" && (
              <p className="wf-message">
                {label}を取り込むと、ここに内容が表示されます。
              </p>
            )}
          </section>
        )}
      </Tabs>

      {conflict !== null && (
        <ConflictDialog
          name={conflict.existingName}
          onResolve={resolveConflict}
          onCancel={() => setConflict(null)}
        />
      )}

      {deleting !== null && (
        <DeleteConfirmDialog
          name={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}

      {importOpen && (
        <ImportModal
          kind={kind}
          onImport={(srcPath) => importFrom(srcPath, { mode: "fail" })}
          onClose={() => setImportOpen(false)}
        />
      )}
    </div>
  );
}
