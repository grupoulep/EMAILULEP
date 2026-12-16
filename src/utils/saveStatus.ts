import { formatUserFriendlyFirestoreError } from './firebase';

export type SaveStatusState = 'idle' | 'saving' | 'saved' | 'error';

export interface SaveStatusSnapshot {
  state: SaveStatusState;
  message: string;
  updatedAt: number;
}

type Listener = (snapshot: SaveStatusSnapshot) => void;

let current: SaveStatusSnapshot = {
  state: 'idle',
  message: '',
  updatedAt: 0,
};

let pendingCount = 0;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

function emit(next: SaveStatusSnapshot): void {
  current = next;
  for (const listener of listeners) {
    listener(current);
  }
}

function clearHideTimer(): void {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

export function hasPendingCloudWrites(): boolean {
  return pendingCount > 0;
}

export function subscribeSaveStatus(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissSaveStatus(): void {
  clearHideTimer();
  emit({ state: 'idle', message: '', updatedAt: Date.now() });
}

export function reportSaveSuccess(message = 'Guardado en la nube'): void {
  clearHideTimer();
  emit({ state: 'saved', message, updatedAt: Date.now() });
  hideTimer = setTimeout(() => {
    if (pendingCount === 0 && current.state === 'saved') {
      emit({ state: 'idle', message: '', updatedAt: Date.now() });
    }
  }, 3200);
}

export function reportSaveError(message = 'No se pudo guardar en la nube'): void {
  clearHideTimer();
  emit({ state: 'error', message, updatedAt: Date.now() });
}

export async function trackSave<T>(
  operation: () => Promise<T>,
  labels?: { saving?: string; saved?: string; error?: string },
): Promise<T> {
  pendingCount += 1;
  clearHideTimer();
  emit({
    state: 'saving',
    message: labels?.saving ?? 'Guardando en la nube...',
    updatedAt: Date.now(),
  });

  try {
    const result = await operation();
    pendingCount = Math.max(0, pendingCount - 1);
    if (pendingCount === 0) {
      reportSaveSuccess(labels?.saved ?? 'Guardado en la nube');
    }
    return result;
  } catch (err) {
    pendingCount = Math.max(0, pendingCount - 1);
    const friendly = formatUserFriendlyFirestoreError(
      err,
      labels?.error ?? 'No se pudo guardar en la nube',
    );
    const prefix = labels?.error;
    const message =
      prefix && !friendly.toLowerCase().includes(prefix.toLowerCase())
        ? `${prefix}: ${friendly}`
        : friendly;
    reportSaveError(message);
    throw err;
  }
}
