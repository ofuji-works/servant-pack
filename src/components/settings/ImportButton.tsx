import { Button } from "@sun-asterisk/nova";
import type { ExtensionKind } from "../../types/extension";

type Props = {
  kind: ExtensionKind;
  onClick: () => void;
};

export function ImportButton({ kind, onClick }: Props) {
  return (
    <Button variant="secondary" onClick={onClick}>
      Import {kind}
    </Button>
  );
}
