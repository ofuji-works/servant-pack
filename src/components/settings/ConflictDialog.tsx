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
          <ModalTitle>"{name}" already exists</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <ModalDescription>How do you want to resolve this?</ModalDescription>
          {renaming && (
            <TextField
              label="New name"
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
                Back
              </Button>
              <Button
                onClick={handleRenameConfirm}
                disabled={newName.trim() === ""}
              >
                Confirm
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                onClick={() => onResolve("overwrite")}
              >
                Overwrite
              </Button>
              <Button variant="secondary" onClick={() => onResolve("skip")}>
                Skip
              </Button>
              <Button variant="secondary" onClick={() => setRenaming(true)}>
                Rename
              </Button>
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
