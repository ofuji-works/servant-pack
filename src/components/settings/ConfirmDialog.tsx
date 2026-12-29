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
  title: string;
  description: string;
  // What the button that goes ahead says.
  action: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Asks before something is lost. */
export function ConfirmDialog({
  title,
  description,
  action,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal open onOpenChange={(open) => !open && onCancel()}>
      <ModalContent size="small">
        <ModalHeader showCloseButton={false}>
          <ModalTitle>{title}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <ModalDescription>{description}</ModalDescription>
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {action}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
