/**
 * One confirmation surface for the whole app: a bar that comes down from the top, carrying the
 * question and its two answers. Asking is a function call, so no screen has to invent its own
 * inline version.
 */
export type ConfirmRequest = {
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
};

type Pending = ConfirmRequest & { id: number };

let pending: Pending | null = null;
let nextId = 1;
const listeners = new Set<(request: Pending | null) => void>();

const emit = () => listeners.forEach((fn) => fn(pending));

export function askConfirm(request: ConfirmRequest): void {
  pending = { ...request, id: nextId++ };
  emit();
}

export function watchConfirm(onChange: (request: Pending | null) => void): () => void {
  onChange(pending);
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** Answers the open question. Choosing nothing (a tap outside) is the same as saying no. */
export function answerConfirm(confirmed: boolean): void {
  const request = pending;
  pending = null;
  emit();
  if (confirmed && request) request.onConfirm();
}
