import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  IconTrash,
  Tabs,
  TabsContent,
} from "@sun-asterisk/nova";
import type {
  ExtensionDocument,
  ExtensionKind,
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
import { SKILL_MD, agentStore, skillStore } from "../../lib/extensionFiles";
import { parseFrontmatterField } from "../../lib/frontmatter";
import { draftKey, isChanged, newDraft } from "../../lib/drafts";
import type { Drafts } from "../../lib/drafts";
import { IconTabsList } from "../IconTabsList";
import type { IconTab } from "../IconTabsList";
import { FileBrowser } from "../files/FileBrowser";
import { LibraryHeading } from "../home/Library";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConflictDialog } from "./ConflictDialog";
import { ExtensionList } from "./ExtensionList";
import { ImportModal } from "./ImportModal";
import { NewSkillDialog } from "./NewSkillDialog";
import agentsOff from "../../assets/skillroom/agent-toggle.svg";
import agentsOn from "../../assets/skillroom/agent-toggle-on.svg";
import skillsOff from "../../assets/skillroom/skills-toggle.svg";
import skillsOn from "../../assets/skillroom/skills-toggle-on.svg";
import plusIcon from "../../assets/skillroom/wf-plus.svg";

const KINDS: ExtensionKind[] = ["skill", "agent"];

const LABELS: Record<ExtensionKind, string> = {
  skill: "スキル",
  agent: "エージェント",
};

const TABS: IconTab<ExtensionKind>[] = [
  { value: "skill", label: LABELS.skill, iconOn: skillsOn, iconOff: skillsOff },
  { value: "agent", label: LABELS.agent, iconOn: agentsOn, iconOff: agentsOff },
];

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

type Props = {
  // Kept by the owner, so that they survive a visit to another view.
  drafts: Drafts;
  onDraftsChange: (update: (drafts: Drafts) => Drafts) => void;
};

/** The skills and agents of the app: a list, and what the chosen one says. */
export function SettingsPane({ drafts, onDraftsChange }: Props) {
  const { showToast } = useToast();
  const [kind, setKind] = useState<ExtensionKind>("skill");
  const [loaded, setLoaded] = useState<Record<ExtensionKind, Documents>>({
    skill: LOADING,
    agent: LOADING,
  });
  const [selectedName, setSelectedName] = useState<
    Record<ExtensionKind, string | null>
  >({ skill: null, agent: null });
  // The open file of each skill, unless that is its SKILL.md.
  const [openFiles, setOpenFiles] = useState<Record<string, string>>({});
  // Counts how often the files were loaded.
  const [revision, setRevision] = useState(0);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [newSkillOpen, setNewSkillOpen] = useState(false);

  const load = useCallback(async (kind: ExtensionKind) => {
    let next: Documents;
    try {
      next = { status: "ready", documents: await loadDocuments(kind) };
    } catch (e) {
      console.error(`failed to list ${kind}s`, e);
      next = { status: "error", documents: [] };
    }
    setLoaded((prev) => ({ ...prev, [kind]: next }));
    setRevision((n) => n + 1);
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
  const skill = kind === "skill" && selected ? selected.name : null;
  const path =
    skill === null
      ? `${selected?.name}.md`
      : (openFiles[skill] ?? SKILL_MD);
  const version =
    selected?.content && parseFrontmatterField(selected.content, "version");

  const hasUnsaved = (prefix: string) =>
    Object.entries(drafts).some(
      ([key, draft]) => key.startsWith(prefix) && isChanged(draft),
    );

  const select = (name: string) =>
    setSelectedName((prev) => ({ ...prev, [kind]: name }));

  const confirmDelete = async () => {
    if (deleting === null) return;
    setDeleting(null);
    try {
      await (kind === "agent" ? deleteAgent(deleting) : deleteSkill(deleting));
      const prefix = draftKey(`${kind}/${deleting}`);
      onDraftsChange((drafts) =>
        Object.fromEntries(
          Object.entries(drafts).filter(([key]) => !key.startsWith(prefix)),
        ),
      );
      setOpenFiles(({ [deleting]: _, ...rest }) => rest);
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

  const openNewSkill = async (name: string) => {
    setNewSkillOpen(false);
    await load("skill");
    select(name);
    try {
      // There is hardly anything in it: start writing.
      const store = skillStore(name);
      const { content } = await store.read(SKILL_MD);
      if (content !== null) {
        onDraftsChange((drafts) => ({
          ...drafts,
          [draftKey(store.key, SKILL_MD)]: newDraft(content),
        }));
      }
    } catch (e) {
      console.error(`failed to read the new skill ${name}`, e);
    }
    showToast("success", `「${name}」を作成しました`);
  };

  return (
    <div className="ext-view" role="region" aria-label="スキル">
      <Tabs
        className="ext-columns"
        value={kind}
        onValueChange={(value) => setKind(value as ExtensionKind)}
      >
        <div className="wf-panel ext-side">
          <IconTabsList label="種類" tabs={TABS} value={kind} />
          <LibraryHeading
            title={kind === "skill" ? "SKILLS" : "AGENTS"}
            count={status === "ready" ? documents.length : undefined}
          />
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
                isUnsaved={(name) => hasUnsaved(draftKey(`${kind}/${name}`))}
                selected={selected.name}
                onSelect={select}
              />
            )}
          </TabsContent>
          <div className="ext-add">
            <Button
              variant="plain"
              className={kind === "skill" ? "wf-button" : "wf-button-primary"}
              onClick={() => setImportOpen(true)}
            >
              {kind === "agent" && <img src={plusIcon} alt="" />}
              {label}を取り込む
            </Button>
            {kind === "skill" && (
              <Button
                variant="plain"
                className="wf-button-primary"
                onClick={() => setNewSkillOpen(true)}
              >
                <img src={plusIcon} alt="" />
                スキルを作成
              </Button>
            )}
          </div>
        </div>

        {selected ? (
          <FileBrowser
            key={`${kind}/${selected.name}`}
            label={selected.name}
            title={
              <>
                <h3>{selected.name}</h3>
                {version && (
                  <Badge variant="label" className="count-badge">
                    v{version.replace(/^v/i, "")}
                  </Badge>
                )}
              </>
            }
            actions={
              <Button
                variant="plain"
                className="wf-button wf-button-danger"
                onClick={() => setDeleting(selected.name)}
              >
                <IconTrash />
                削除
              </Button>
            }
            store={
              skill === null ? agentStore(selected.name) : skillStore(skill)
            }
            path={path}
            onOpen={(path) =>
              skill !== null &&
              setOpenFiles(({ [skill]: _, ...rest }) =>
                path === null ? rest : { ...rest, [skill]: path },
              )
            }
            revision={revision}
            // Also reads the list again, which shows the descriptions.
            onFilesChange={() => load(kind)}
            drafts={drafts}
            onDraftsChange={onDraftsChange}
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
          kind={kind}
          name={conflict.existingName}
          onOverwrite={() =>
            importFrom(conflict.srcPath, { mode: "overwrite" })
          }
          onRename={(newName) =>
            importFrom(conflict.srcPath, { mode: "rename", newName })
          }
          onCancel={() => setConflict(null)}
        />
      )}

      {deleting !== null && (
        <ConfirmDialog
          title={`「${deleting}」を削除しますか？`}
          description="この操作は元に戻せません。"
          action="削除"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}

      {newSkillOpen && (
        <NewSkillDialog
          onCreated={openNewSkill}
          onCancel={() => setNewSkillOpen(false)}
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
