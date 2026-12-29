import { useId } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import {
  Button,
  Checkbox,
  RadioGroup,
  RadioGroupItem,
  Textarea,
} from "@sun-asterisk/nova";
import {
  answerPermission,
  answerQuestions,
  noChoices,
  requestFields,
} from "../../lib/claudeRequest";
import type {
  Answer,
  AnswerDraft,
  Choice,
  ClaudeRequest,
  Question,
} from "../../lib/claudeRequest";
import { toolLabel } from "../../lib/claudeRun";

const OTHER = "other";

type Props = {
  request: ClaudeRequest;
  // How many more requests wait behind this one.
  waiting: number;
  draft: AnswerDraft | null;
  onDraftChange: (draft: AnswerDraft) => void;
  onAnswer: (answer: Answer) => void;
  onInterrupt: () => void;
};

/** Lets the user answer what Claude Code asks, instead of in the terminal. */
export function RequestCard({
  request,
  waiting,
  draft,
  onDraftChange,
  onAnswer,
  onInterrupt,
}: Props) {
  const note = waiting > 0 ? `ほかに${waiting}件` : null;

  if (request.kind === "permission") {
    const { description } = request.input;
    const what = toolLabel(request.toolName);
    return (
      <Frame
        title="Claude が許可を求めています"
        note={note}
        onSubmit={() => onAnswer(answerPermission(true, what))}
        actions={
          <>
            <Button
              type="button"
              variant="plain"
              className="wf-button wf-button-danger"
              onClick={() => onAnswer(answerPermission(false, what))}
            >
              許可しない
            </Button>
            <Button
              type="submit"
              variant="plain"
              className="wf-button-primary"
            >
              許可
            </Button>
          </>
        }
      >
        <p className="chat-request-question">{what}</p>
        {typeof description === "string" && <p>{description}</p>}
        {requestFields(request.input).map(({ key, label, value }) => (
          <div key={key} className="chat-request-field">
            <p>{label}</p>
            <pre>{value}</pre>
          </div>
        ))}
      </Frame>
    );
  }

  const { questions } = request;
  const choices =
    draft?.requestId === request.id ? draft.choices : noChoices(questions);
  const answer = answerQuestions(request, choices);
  return (
    <Frame
      title="Claude からの質問"
      note={note}
      onSubmit={() => answer && onAnswer(answer)}
      actions={
        <>
          <Button
            type="button"
            variant="plain"
            className="wf-button"
            onClick={onInterrupt}
          >
            中断
          </Button>
          <Button
            type="submit"
            variant="plain"
            className="wf-button-primary"
            disabled={!answer}
          >
            回答する
          </Button>
        </>
      }
    >
      {questions.map((question, index) => (
        <QuestionField
          key={index}
          question={question}
          choice={choices[index]}
          onChange={(choice) =>
            onDraftChange({
              requestId: request.id,
              choices: choices.map((c, i) => (i === index ? choice : c)),
            })
          }
        />
      ))}
    </Frame>
  );
}

type FrameProps = {
  title: string;
  note: string | null;
  onSubmit: () => void;
  actions: ReactNode;
  children: ReactNode;
};

function Frame({ title, note, onSubmit, actions, children }: FrameProps) {
  const titleId = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form
      className="chat-request"
      aria-labelledby={titleId}
      onSubmit={submit}
    >
      <header>
        <h3 id={titleId}>{title}</h3>
        {note && <span>{note}</span>}
      </header>
      <div className="chat-request-body" tabIndex={0}>
        {children}
      </div>
      <footer>{actions}</footer>
    </form>
  );
}

/** A field that has just appeared may be below the visible part. */
const showWhole = (field: HTMLTextAreaElement | null) =>
  field?.parentElement?.scrollIntoView({ block: "nearest" });

type QuestionFieldProps = {
  question: Question;
  choice: Choice;
  onChange: (choice: Choice) => void;
};

function QuestionField({ question, choice, onChange }: QuestionFieldProps) {
  const id = useId();
  const { options, multiSelect } = question;

  const toggle = (index: number, on: boolean) =>
    onChange({
      ...choice,
      picked: on
        ? [...choice.picked, index]
        : choice.picked.filter((i) => i !== index),
    });
  const select = (value: string) =>
    onChange({
      ...choice,
      picked: value === OTHER ? [] : [Number(value)],
      other: value === OTHER,
    });

  // Enter alone only breaks the line, as in the message field.
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    if (e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  };

  const rows = (
    <>
      {options.map(({ label, description }, index) => {
        const inputId = `${id}-${index}`;
        return (
          <div key={index} className="chat-option">
            {multiSelect ? (
              <Checkbox
                id={inputId}
                checked={choice.picked.includes(index)}
                onCheckedChange={(on) => toggle(index, on === true)}
              />
            ) : (
              <RadioGroupItem id={inputId} value={`${index}`} />
            )}
            <label htmlFor={inputId}>
              {label}
              {description && <span>{description}</span>}
            </label>
          </div>
        );
      })}
      <div className="chat-option">
        {multiSelect ? (
          <Checkbox
            id={`${id}-other`}
            checked={choice.other}
            onCheckedChange={(on) => onChange({ ...choice, other: on === true })}
          />
        ) : (
          <RadioGroupItem id={`${id}-other`} value={OTHER} />
        )}
        <label htmlFor={`${id}-other`}>その他（自由に入力）</label>
        {choice.other && (
          <Textarea
            ref={showWhole}
            className="chat-input"
            aria-label={`${question.question}への回答`}
            rows={2}
            value={choice.text}
            onChange={(e) => onChange({ ...choice, text: e.target.value })}
            onKeyDown={onKeyDown}
          />
        )}
      </div>
    </>
  );

  return (
    <section className="chat-question" aria-labelledby={`${id}-question`}>
      <p id={`${id}-question`} className="chat-request-question">
        <span>
          {[question.header, multiSelect && "複数選択可"]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {question.question}
      </p>
      {multiSelect ? (
        <div
          className="chat-options"
          role="group"
          aria-labelledby={`${id}-question`}
        >
          {rows}
        </div>
      ) : (
        <RadioGroup
          className="chat-options"
          aria-labelledby={`${id}-question`}
          value={choice.other ? OTHER : `${choice.picked[0] ?? ""}`}
          onValueChange={select}
        >
          {rows}
        </RadioGroup>
      )}
    </section>
  );
}
