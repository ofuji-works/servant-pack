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
          <ModalTitle>「{name}」を削除しますか？</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <ModalDescription>この操作は元に戻せません。</ModalDescription>
        </ModalBody>
        <ModalFooter>
          <Button variant="secondary" onClick={onCancel}>
            キャンセル
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            削除
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
