import type { HtmlOutput } from "../../lib/runResults";
import { RunOutput } from "./RunOutput";

type Props = {
  files: HtmlOutput[];
  // Lets the color of a run that has just ended be seen first.
  delayed: boolean;
};

export function RunStage({ files, delayed }: Props) {
  return (
    <div className={delayed ? "run-stage run-stage-delayed" : "run-stage"}>
      <RunOutput files={files} />
    </div>
  );
}
