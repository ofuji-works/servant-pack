import { useId, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  IconTrash,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@sun-asterisk/nova";
import { useToast } from "../../context/ToastContext";
import type { Todo, TodosState } from "../../lib/todos";
import { RulesPanel } from "./RulesPanel";

type Filter = "open" | "done";

const FILTERS: { value: Filter; label: string; empty: string }[] = [
  {
    value: "open",
    label: "未完了",
    empty: "未完了のTodoはありません。条件に当てはまる通知が届くと、ここに追加されます。",
  },
  { value: "done", label: "完了", empty: "完了したTodoはありません" },
];

type Props = {
  state: TodosState;
};

/** The notifications to deal with, and the rules that pick them. */
export function NotificationsView({ state }: Props) {
  const { status, todos, setDone, remove } = state;
  const { showToast } = useToast();
  const [filter, setFilter] = useState<Filter>("open");
  const lists: Record<Filter, Todo[]> = {
    open: todos.filter((todo) => todo.doneAt === null),
    done: todos.filter((todo) => todo.doneAt !== null),
  };

  const change = async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (e) {
      console.error("failed to change a todo", e);
      showToast("error", "Todoを変更できませんでした");
    }
  };

  return (
    <div className="wf-view" role="region" aria-label="通知">
      <div className="notice-columns">
        <Tabs
          className="wf-panel"
          value={filter}
          onValueChange={(value) => setFilter(value as Filter)}
        >
          <div className="wf-panel-heading">
            <h3>通知のTodo</h3>
            <TabsList className="library-toggle" aria-label="表示するTodo">
              {FILTERS.map(({ value, label }) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="library-toggle-item notice-tab"
                >
                  {label} {lists[value].length}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {FILTERS.map(({ value, empty }) => (
            <TabsContent key={value} value={value} className="notice-list">
              {lists[value].length === 0 ? (
                <p className="mcp-empty" role="status">
                  {status === "loading"
                    ? "読み込み中…"
                    : status === "error"
                      ? "Todoを読み込めませんでした"
                      : empty}
                </p>
              ) : (
                <ul className="mcp-list">
                  {lists[value].map((todo) => (
                    <TodoItem
                      key={todo.id}
                      todo={todo}
                      onDone={(done) => change(() => setDone(todo.id, done))}
                      onDelete={() => change(() => remove(todo.id))}
                    />
                  ))}
                </ul>
              )}
            </TabsContent>
          ))}
        </Tabs>
        <RulesPanel />
      </div>
    </div>
  );
}

type TodoItemProps = {
  todo: Todo;
  onDone: (done: boolean) => void;
  onDelete: () => void;
};

function TodoItem({ todo, onDone, onDelete }: TodoItemProps) {
  const id = useId();
  const received = new Date(todo.receivedAt);
  const title = todo.title || todo.body;
  return (
    <li className="notice-todo">
      <Checkbox
        id={id}
        checked={todo.doneAt !== null}
        onCheckedChange={(checked) => onDone(checked === true)}
      />
      <div className="notice-todo-text">
        <label htmlFor={id}>{title}</label>
        {todo.title && todo.body && <p>{todo.body}</p>}
        <div className="notice-todo-source">
          {todo.app && (
            <Badge variant="label" className="count-badge">
              {todo.app}
            </Badge>
          )}
          <time dateTime={received.toISOString()}>
            {received.toLocaleString("ja-JP", {
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        </div>
      </div>
      <Button
        variant="plain"
        className="wf-button wf-button-danger"
        aria-label={`「${title}」を削除`}
        title="削除"
        onClick={onDelete}
      >
        <IconTrash />
      </Button>
    </li>
  );
}
