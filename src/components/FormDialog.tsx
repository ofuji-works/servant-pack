import type { FormEvent, ReactNode } from "react";
import {
  Button,
  Modal,
  ModalClose,
  ModalContent,
  ModalDescription,
  ModalTitle,
} from "@sun-asterisk/nova";
import checkIcon from "../assets/skillroom/wf-check.svg";
import closeIcon from "../assets/skillroom/wf-close.svg";

type Props = {
  eyebrow: string;
  title: string;
  lead: string;
  // What happens on submit; an error takes its place.
  summary: string;
  error: string | null;
  // What the button that submits says.
  action: string;
  ready: boolean;
  busy: boolean;
  // What the button that closes the dialog says.
  cancelLabel?: string;
  className?: string;
  // For a dialog that opens by itself: what the user is typing just then must
  // not press or fill in anything.
  unexpected?: boolean;
  // Another way to go ahead, before the usual buttons.
  extraAction?: ReactNode;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
};

/** A dialog to fill in, in the style of the workflow builder. */
export function FormDialog({
  eyebrow,
  title,
  lead,
  summary,
  error,
  action,
  ready,
  busy,
  cancelLabel = "キャンセル",
  className = "",
  unexpected = false,
  extraAction,
  onSubmit,
  onCancel,
  children,
}: Props) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !busy) onSubmit();
  };

  return (
    <Modal open onOpenChange={(open) => !open && !busy && onCancel()}>
      <ModalContent
        className={`wf-builder form-dialog ${className}`}
        // A stray click must not throw the input away.
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => {
          if (!unexpected) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onEscapeKeyDown={(e) => e.isComposing && e.preventDefault()}
      >
        <form onSubmit={submit}>
          <div className="wf-builder-heading">
            <div>
              <p className="wf-eyebrow">{eyebrow}</p>
              <ModalTitle className="wf-builder-title">{title}</ModalTitle>
              <ModalDescription className="wf-builder-lead">
                {lead}
              </ModalDescription>
            </div>
            <ModalClose asChild>
              <Button
                type="button"
                variant="plain"
                className="wf-builder-close"
                aria-label="閉じる"
              >
                <img src={closeIcon} alt="" />
              </Button>
            </ModalClose>
          </div>

          <div className="form-dialog-fields">{children}</div>

          <div className="wf-builder-footer">
            <p role={error ? "alert" : undefined}>{error ?? summary}</p>
            <div>
              {extraAction}
              <ModalClose asChild>
                <Button
                  type="button"
                  variant="plain"
                  className="wf-button"
                  disabled={busy}
                >
                  {cancelLabel}
                </Button>
              </ModalClose>
              <Button
                type="submit"
                variant="plain"
                className="wf-button-primary"
                disabled={!ready || busy}
              >
                <img src={checkIcon} alt="" />
                {action}
              </Button>
            </div>
          </div>
        </form>
      </ModalContent>
    </Modal>
  );
}
