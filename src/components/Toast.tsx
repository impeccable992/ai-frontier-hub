import { useEffect, useRef, useState } from 'react';

export type ToastTone = 'default' | 'success' | 'error';

interface ToastPayload {
  id: string;
  message: string;
  tone: ToastTone;
}

const TOAST_EVENT_NAME = 'ai-frontier-hub:toast';
const TOAST_DURATION_MS = 3200;

export function showToast(message: string, tone: ToastTone = 'default'): void {
  if (typeof window === 'undefined') {
    return;
  }

  const detail: ToastPayload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    message,
    tone,
  };

  window.dispatchEvent(new CustomEvent<ToastPayload>(TOAST_EVENT_NAME, { detail }));
}

function getToneIndicatorStyle(tone: ToastTone): string {
  if (tone === 'success') {
    return 'bg-[var(--status-success)]';
  }
  if (tone === 'error') {
    return 'bg-[var(--status-danger)]';
  }
  return 'bg-[var(--text-secondary)]';
}

export function ToastViewport() {
  const [toasts, setToasts] = useState<ToastPayload[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;

    const handleToast = (event: Event) => {
      const customEvent = event as CustomEvent<ToastPayload>;
      const payload = customEvent.detail;
      if (!payload || !payload.message) {
        return;
      }

      setToasts((prev) => [...prev.slice(-3), payload]);

      const timerId = window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== payload.id));
        timers.delete(payload.id);
      }, TOAST_DURATION_MS);

      timers.set(payload.id, timerId);
    };

    window.addEventListener(TOAST_EVENT_NAME, handleToast);
    return () => {
      window.removeEventListener(TOAST_EVENT_NAME, handleToast);
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const dismiss = (id: string) => {
    const timerId = timersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      aria-label="系统通知"
      className="fixed bottom-5 right-4 left-4 sm:left-auto sm:right-5 sm:w-full max-w-sm z-50 flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="animate-surface-enter pointer-events-auto flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--text)] shadow-[var(--shadow-md)]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${getToneIndicatorStyle(toast.tone)}`}
            />
            <span className="truncate">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            aria-label="关闭通知"
            className="btn-press shrink-0 rounded px-1.5 py-0.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
          >
            关闭
          </button>
        </div>
      ))}
    </div>
  );
}

export default ToastViewport;
