import { useCallback, useEffect, useState } from "react";
import { Button, Tabs, TabsContent } from "@sun-asterisk/nova";
import { openPath } from "@tauri-apps/plugin-opener";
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
  writeAgent,
} from "../../lib/agents";
import {
  SkillExistsError,
  SkillMdMissingError,
  deleteSkill,
  importSkill,
  listSkills,
  readSkill,
  skillPath,
} from "../../lib/skills";
import {
  SKILL_MD,
  isWithin,
  movedPath,
  readSkillFile,
  useSkillFile,
  writeSkillFile,
} from "../../lib/skillFiles";
import { parseFrontmatterField } from "../../lib/frontmatter";
import {
  draftKey,
  fileContent,
  isChanged,
  newDraft,
} from "../../lib/drafts";
import type { Draft, Drafts } from "../../lib/drafts";
import { IconTabsList } from "../IconTabsList";
import type { IconTab } from "../IconTabsList";
import { LibraryHeading } from "../home/Library";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConflictDialog } from "./ConflictDialog";
import { ExtensionDetail } from "./ExtensionDetail";
import { ExtensionList } from "./ExtensionList";
import { FileTree } from "./FileTree";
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
  const [saving, setSaving] = useState(false);
  // What to ask about the draft on screen.
  const [question, setQuestion] = useState<"discard" | "overwrite" | null>(
    null,
  );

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
  const [skillFile, setSkillFile] = useSkillFile(skill, path, revision);
  const file =
    skill === null && selected
      ? { content: selected.content, problem: "ファイルを読み込めませんでした" }
      : skillFile;
  const key = selected && draftKey(kind, selected.name, path);
  const draft = key ? drafts[key] : undefined;

  const setDraft = (next: Draft | null) =>
    onDraftsChange(({ [key]: _, ...rest }) =>
      next ? { ...rest, [key]: next } : rest,
    );

  const hasUnsaved = (prefix: string) =>
    Object.entries(drafts).some(
      ([key, draft]) => key.startsWith(prefix) && isChanged(draft),
    );

  const save = async (overwrite: boolean) => {
    if (!draft) return;
    const { name } = selected;
    setSaving(true);
    try {
      // Claude or another editor may have changed the file in the meantime.
      const current =
        skill === null
          ? await readAgent(name)
          : (await readSkillFile(skill, path)).content;
      if (!overwrite && current !== draft.base) {
        setQuestion("overwrite");
        return;
      }
      const content = fileContent(draft);
      if (skill === null) await writeAgent(name, content);
      else {
        await writeSkillFile(skill, path, content);
        setSkillFile({ content });
      }
      await load(kind);
      setDraft(null);
      showToast("success", `「${path}」を保存しました`);
    } catch (e) {
      showToast("error", `「${path}」を保存できませんでした: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const openInBrowser = async () => {
    if (skill === null) return;
    try {
      await openPath(await skillPath(skill, path));
    } catch (e) {
      console.error("openPath failed", e);
      showToast("error", "ブラウザで開けませんでした");
    }
  };

  const stopEditing = () => {
    if (!draft) return;
    if (isChanged(draft)) setQuestion("discard");
    else setDraft(null);
  };

  const select = (name: string) =>
    setSelectedName((prev) => ({ ...prev, [kind]: name }));

  const confirmDelete = async () => {
    if (deleting === null) return;
    setDeleting(null);
    try {
      await (kind === "agent" ? deleteAgent(deleting) : deleteSkill(deleting));
      const prefix = draftKey(kind, deleting);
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
      const { content } = await readSkillFile(name, SKILL_MD);
      if (content !== null) {
        onDraftsChange((drafts) => ({
          ...drafts,
          [draftKey("skill", name, SKILL_MD)]: newDraft(content),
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
                isUnsaved={(name) => hasUnsaved(draftKey(kind, name))}
                disabled={saving}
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
          <ExtensionDetail
            key={`${kind}/${selected.name}`}
            name={selected.name}
            version={
              selected.content &&
              parseFrontmatterField(selected.content, "version")
            }
            tree={
              skill !== null && (
                <FileTree
                  skill={skill}
                  revision={revision}
                  openFile={path}
                  isUnsaved={(path) => {
                    const draft = drafts[draftKey(kind, skill, path)];
                    return draft !== undefined && isChanged(draft);
                  }}
                  disabled={saving}
                  onOpen={(path) =>
                    setOpenFiles((prev) => ({ ...prev, [skill]: path }))
                  }
                  onCreated={(path, isDirectory) => {
                    setRevision((n) => n + 1);
                    if (isDirectory) return;
                    // An empty file has nothing to show: start writing.
                    onDraftsChange((drafts) => ({
                      [draftKey(kind, skill, path)]: newDraft(""),
                      ...drafts,
                    }));
                    setOpenFiles((prev) => ({ ...prev, [skill]: path }));
                  }}
                  onRenamed={(from, to) => {
                    setRevision((n) => n + 1);
                    // Unsaved text moves along with its file.
                    const [old, next] = [from, to].map((path) =>
                      draftKey(kind, skill, path),
                    );
                    onDraftsChange((drafts) =>
                      Object.fromEntries(
                        Object.entries(drafts).map(([key, draft]) => [
                          movedPath(key, old, next),
                          draft,
                        ]),
                      ),
                    );
                    setOpenFiles((prev) => ({
                      ...prev,
                      [skill]: movedPath(path, from, to),
                    }));
                  }}
                  onDeleted={(deleted) => {
                    setRevision((n) => n + 1);
                    const old = draftKey(kind, skill, deleted);
                    onDraftsChange((drafts) =>
                      Object.fromEntries(
                        Object.entries(drafts).filter(
                          ([key]) => !isWithin(key, old),
                        ),
                      ),
                    );
                    if (isWithin(path, deleted)) {
                      setOpenFiles(({ [skill]: _, ...rest }) => rest);
                    }
                  }}
                />
              )
            }
            path={path}
            file={file}
            draft={draft ?? null}
            locked={saving || question !== null}
            onEdit={() =>
              file &&
              file.content !== null &&
              setDraft(newDraft(file.content))
            }
            onChange={(text) => draft && setDraft({ ...draft, text })}
            onSave={() => save(false)}
            onCancel={stopEditing}
            onOpenInBrowser={openInBrowser}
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

      {question === "discard" && (
        <ConfirmDialog
          title="編集内容を破棄しますか？"
          description="保存していない変更は失われます。"
          action="破棄"
          onConfirm={() => {
            setQuestion(null);
            setDraft(null);
          }}
          onCancel={() => setQuestion(null)}
        />
      )}

      {question === "overwrite" && (
        <ConfirmDialog
          title="ファイルが別の場所で変更されています"
          description="編集を始めた後に、アプリの外か Claude が変更しました。上書きすると、その変更は失われます。"
          action="上書き"
          onConfirm={() => {
            setQuestion(null);
            void save(true);
          }}
          onCancel={() => setQuestion(null)}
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
