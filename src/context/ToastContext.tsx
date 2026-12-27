import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { SnackbarContainer, showSnackbar } from "@sun-asterisk/nova";

export type ToastKind = "info" | "success" | "error";

type ToastContextValue = {
  showToast: (kind: ToastKind, message: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const toastValue: ToastContextValue = {
  showToast: (kind, message) => {
    showSnackbar({ variant: kind, message });
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <ToastContext.Provider value={toastValue}>
      {children}
      <SnackbarContainer />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (ctx === null) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
