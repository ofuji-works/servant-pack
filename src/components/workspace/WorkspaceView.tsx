import type { ReactNode } from "react";
import { Editor } from "../Editor";
import { SplitPane } from "../SplitPane";

type Props = {
  terminal: ReactNode;
};

export function WorkspaceView({ terminal }: Props) {
  return (
    <SplitPane left={<Editor />} right={terminal} defaultRightPercent={50} />
  );
}
