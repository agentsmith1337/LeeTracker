import { useSyncExternalStore } from "react";

export interface Toast {
  id: number;
  message: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function dismissToast(id: number) {
  toasts = toasts.filter((toast) => toast.id !== id);
  emit();
}

export function showToast(
  message: string,
  options: { tone?: Toast["tone"]; action?: Toast["action"]; duration?: number } = {},
): number {
  const id = nextId++;
  // Keep at most three on screen.
  toasts = [...toasts.slice(-2), { id, message, tone: options.tone ?? "info", action: options.action }];
  emit();
  window.setTimeout(() => dismissToast(id), options.duration ?? 4000);
  return id;
}

export function showError(message: string) {
  showToast(message, { tone: "error", duration: 6000 });
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    () => toasts,
  );
}
