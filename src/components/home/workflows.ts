export type Workflow = {
  id: string;
  name: string;
  detail: string;
  status: "ready" | "draft";
};

// Placeholder data taken from the design. Replace once workflows are persisted.
export const SAMPLE_WORKFLOWS: Workflow[] = [
  {
    id: "weekly-report",
    name: "週次レポートを生成",
    detail: "Data Cleaner  →  Report Builder",
    status: "ready",
  },
  {
    id: "untitled",
    name: "無題のワークフロー",
    detail: "下書き  ·  スキル未設定",
    status: "draft",
  },
];
