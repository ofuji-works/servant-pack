import { useState } from "react";
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  TextField,
} from "@sun-asterisk/nova";
import type { ResolveMode } from "../../types/extension";

type Props = {
  name: string;
  onResolve: (mode: ResolveMode, newName?: string) => void;
  onCancel: () => void;
};

export function ConflictDialog({ name, onResolve, onCancel }: Props) {
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");

  const handleRenameConfirm = () => {
    const trimmed = newName.trim();
    if (trimmed === "") {
      return;
    }
    onResolve("rename", trimmed);
  };

  return (
    <Modal open onOpenChange={(open) => !open && onCancel()}>
      <ModalContent size="small">
        <ModalHeader showCloseButton={false}>
          <ModalTitle>「{name}」はすでにあります</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <ModalDescription>どのように取り込みますか？</ModalDescription>
          {renaming && (
            <TextField
              label="新しい名前"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              autoFocus
            />
          )}
        </ModalBody>
        <ModalFooter>
          {renaming ? (
            <>
              <Button variant="secondary" onClick={() => setRenaming(false)}>
                戻る
              </Button>
              <Button
                onClick={handleRenameConfirm}
                disabled={newName.trim() === ""}
              >
                取り込む
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                onClick={() => onResolve("overwrite")}
              >
                上書き
              </Button>
              <Button variant="secondary" onClick={() => onResolve("skip")}>
                取り込まない
              </Button>
              <Button variant="secondary" onClick={() => setRenaming(true)}>
                名前を変える
              </Button>
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
