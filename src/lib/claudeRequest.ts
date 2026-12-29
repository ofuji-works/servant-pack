/** Something that Claude Code waits for the user to decide. */
export type ClaudeRequest = { id: number; toolName: string | null } & (
  | { kind: "questions"; questions: Question[]; input: ToolInput }
  | { kind: "permission"; input: ToolInput }
);

type ToolInput = Record<string, unknown>;

export type Question = {
  question: string;
  header: string;
  multiSelect: boolean;
  options: QuestionOption[];
};

type QuestionOption = {
  label: string;
  description: string;
};

/** What the user has picked for one question so far. */
export type Choice = {
  // Indexes of the options.
  picked: number[];
  // Whether the user answers in their own words, possibly besides the options.
  other: boolean;
  text: string;
};

/** Answers that were not given to Claude Code yet. */
export type AnswerDraft = { requestId: number; choices: Choice[] };

/** The decision of a PermissionRequest hook of Claude Code. */
export type Decision =
  | { behavior: "allow"; updatedInput?: ToolInput }
  | { behavior: "deny"; message: string };

/** An answer, and how to put it in the history of the run. */
export type Answer = { decision: Decision; label: string; detail: string };

const DENIED_MESSAGE =
  "The user did not allow this. Do not try to get the same result in another " +
  "way. If you cannot go on without it, stop and ask the user what to do.";

const FIELD_LABELS: Record<string, string> = {
  command: "コマンド",
  file_path: "ファイル",
  notebook_path: "ノートブック",
  path: "場所",
  content: "内容",
  old_string: "変更前",
  new_string: "変更後",
  url: "URL",
  query: "検索する語",
  pattern: "パターン",
  prompt: "指示",
  skill: "スキル",
  args: "スキルに渡す入力",
};

/** Returns null for a request that only the terminal can show. */
export function parseRequest(
  id: number,
  toolName: string | null,
  input: unknown,
): ClaudeRequest | null {
  if (!isObject(input)) return null;
  if (toolName !== "AskUserQuestion") {
    return { id, toolName, kind: "permission", input };
  }
  const questions = parseQuestions(input.questions);
  return questions && { id, toolName, kind: "questions", questions, input };
}

function parseQuestions(value: unknown): Question[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const questions: Question[] = [];
  for (const item of value) {
    if (!isObject(item) || typeof item.question !== "string") return null;
    if (!Array.isArray(item.options)) return null;
    const options: QuestionOption[] = [];
    for (const option of item.options) {
      if (!isObject(option) || typeof option.label !== "string") return null;
      const description = textOf(option.description);
      options.push({ label: option.label, description });
    }
    questions.push({
      question: item.question,
      header: textOf(item.header),
      multiSelect: item.multiSelect === true,
      options,
    });
  }
  return questions;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function noChoices(questions: Question[]): Choice[] {
  return questions.map(() => ({ picked: [], other: false, text: "" }));
}

/** The answer in the form of Claude Code, empty until there is one. */
function answerTo(question: Question, choice: Choice): string {
  const labels = question.options
    .filter((_, index) => choice.picked.includes(index))
    .map((option) => option.label);
  if (choice.other) labels.push(choice.text.trim());
  // "Other" without any text is not an answer yet.
  return labels.includes("") ? "" : labels.join(", ");
}

/** Returns null until every question has an answer. */
export function answerQuestions(
  { questions, input }: Extract<ClaudeRequest, { kind: "questions" }>,
  choices: Choice[],
): Answer | null {
  const answers = questions.map((q, index) => answerTo(q, choices[index]));
  if (answers.includes("")) return null;
  return {
    decision: {
      behavior: "allow",
      updatedInput: {
        ...input,
        answers: Object.fromEntries(
          questions.map((q, index) => [q.question, answers[index]]),
        ),
      },
    },
    label: "回答",
    detail: answers.join(" / "),
  };
}

export function answerPermission(allowed: boolean, what: string): Answer {
  return allowed
    ? { decision: { behavior: "allow" }, label: "許可", detail: what }
    : {
        decision: { behavior: "deny", message: DENIED_MESSAGE },
        label: "許可しない",
        detail: what,
      };
}

/** Everything the tool would get, so that nothing is allowed unseen. */
export function requestFields(
  input: ToolInput,
): { key: string; label: string; value: string }[] {
  return Object.entries(input)
    .filter(([key]) => key !== "description")
    .map(([key, value]) => ({
      key,
      label: FIELD_LABELS[key] ?? key,
      value:
        typeof value === "string" ? value : JSON.stringify(value, null, 2),
    }));
}
