import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@sun-asterisk/nova";

type Props = {
  name: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function DeleteConfirmDialog({ name, onConfirm, onCancel }: Props) {
  return (
    <Modal open onOpenChange={(open) => !open && onCancel()}>
      <ModalContent size="small">
        <ModalHeader showCloseButton={false}>
          <ModalTitle>Delete "{name}"?</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <ModalDescription>This action cannot be undone.</ModalDescription>
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            Delete
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
