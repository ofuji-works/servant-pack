import type { RunPhase } from "../../lib/claudeRun";

export const RUN_TITLES: Record<RunPhase, string> = {
  thinking: "思考中",
  awaiting: "確認待ち",
  done: "完了",
  failed: "エラー",
  cancelled: "中断しました",
};
