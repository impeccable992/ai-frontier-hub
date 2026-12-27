import { useEffect, useState } from 'react';
import {
  loadNoteOverrides,
  markNoteDeleted,
  NOTE_OVERRIDES_EVENT,
  renderSimpleMarkdown,
  saveNoteOverride,
  type EditableNoteItem,
} from '../lib/note-overrides';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { CopyMarkdownButton } from './CopyMarkdownButton';
import { NoteEditorModal } from './NoteEditorModal';
import { showToast } from './Toast';

export interface NoteDetailToolbarProps {
  note: EditableNoteItem;
}

export function NoteDetailToolbar({ note }: NoteDetailToolbarProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [currentNote, setCurrentNote] = useState<EditableNoteItem>(note);
  const [hasLocalOverride, setHasLocalOverride] = useState(false);

  useEffect(() => {
    const syncOverride = () => {
      const overrides = loadNoteOverrides();
      const found = overrides[note.id];
      if (found) {
        setCurrentNote(found);
        setHasLocalOverride(true);
      }
    };
    syncOverride();
    window.addEventListener(NOTE_OVERRIDES_EVENT, syncOverride);
    return () => window.removeEventListener(NOTE_OVERRIDES_EVENT, syncOverride);
  }, [note.id]);

  const handleTogglePublish = async () => {
    const nextPublished = !currentNote.published;
    setTogglingPublish(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...currentNote,
          published: nextPublished,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        note?: EditableNoteItem;
      };
      if (!res.ok || !data.note) {
        showToast(data.error ?? '切换发布状态失败，请先在花园页解锁口令', 'error');
        return;
      }
      saveNoteOverride(data.note);
      setCurrentNote(data.note);
      setHasLocalOverride(true);
      showToast(
        nextPublished ? '已发布到「个人博客 (/blog)」' : '已从个人博客撤回',
        'success'
      );
    } catch {
      showToast('请求失败，请检查服务端状态', 'error');
    } finally {
      setTogglingPublish(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: currentNote.id }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        showToast(data.error ?? '删除失败，请先输入管理员口令解锁', 'error');
        return;
      }
      markNoteDeleted(currentNote.id);
      showToast('文章已删除，正在返回情报花园…', 'success');
      window.location.href = '/garden';
    } catch {
      showToast('删除请求失败，请检查网络连接', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={togglingPublish}
          onClick={() => void handleTogglePublish()}
          className={`btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
            currentNote.published
              ? 'border-[var(--status-info)] bg-[var(--status-info-bg)] text-[var(--status-info)]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
          }`}
        >
          <span>
            {togglingPublish
              ? '处理中…'
              : currentNote.published
                ? '已发布至个人博客（点击撤回）'
                : '发布到个人博客'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setEditorOpen(true)}
          className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
        >
          <span>编辑此文</span>
        </button>

        <CopyMarkdownButton markdown={currentNote.body} title={currentNote.title} />

        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)]"
        >
          <span>删除</span>
        </button>
      </div>

      {hasLocalOverride && (
        <div className="mt-4 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5 text-xs">
            <span className="font-medium text-[var(--status-success)]">
              已显示你刚刚保存的最新版本（若在 Vercel 云端，约 30 秒后静态页将同步重建）
            </span>
            <span className="tabular-nums text-[var(--text-muted)]">{currentNote.date}</span>
          </div>
          <h2 className="text-lg font-semibold text-[var(--text)]">{currentNote.title}</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{currentNote.summary}</p>
          <div
            className="mt-4 border-t border-[var(--border)] pt-3"
            dangerouslySetInnerHTML={{ __html: renderSimpleMarkdown(currentNote.body) }}
          />
        </div>
      )}

      <NoteEditorModal
        open={editorOpen}
        initialNote={currentNote}
        onClose={() => setEditorOpen(false)}
        onSaved={(saved) => {
          setCurrentNote(saved);
          setHasLocalOverride(true);
        }}
      />

      <ConfirmDeleteModal
        open={deleteOpen}
        title={currentNote.title}
        deleting={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
