import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  open,
  title,
  deleting = false,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, deleting, onCancel]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="确认删除卡片文章"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="animate-surface-enter w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl">
        <h3 className="text-base font-semibold text-[var(--text)]">确认删除这张卡片文章？</h3>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          即将删除 <strong className="text-[var(--text)]">「{title}」</strong>。本地开发模式将删除磁盘中的
          Markdown 文件；公网环境将通过 GitHub API 提交删除 Commit（若已发布到个人博客也会同步移除）。
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text)] disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="btn-press rounded-[var(--radius-sm)] border border-[var(--status-danger)] bg-[var(--status-danger)] px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {deleting ? '删除中…' : '确认删除'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
