import {
  Badge,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalTitle,
} from "@sun-asterisk/nova";
import type { ExtensionKind } from "../../types/extension";

type Props = {
  kind: ExtensionKind;
  name: string;
  content: string;
  onClose: () => void;
};

export function DetailDialog({ kind, name, content, onClose }: Props) {
  return (
    <Modal open onOpenChange={(open) => !open && onClose()}>
      <ModalContent size="large" aria-describedby={undefined}>
        <ModalHeader closeLabel="Close">
          <div className="modal-title-group">
            <Badge variant="label" className={`kind-badge kind-badge-${kind}`}>
              {kind}
            </Badge>
            <ModalTitle>{name}</ModalTitle>
          </div>
        </ModalHeader>
        <ModalBody>
          <pre className="detail-content">{content}</pre>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}
