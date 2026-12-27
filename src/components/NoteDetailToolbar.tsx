import { useEffect, useState } from 'react';
import {
  loadNoteOverrides,
  NOTE_OVERRIDES_EVENT,
  renderSimpleMarkdown,
  type EditableNoteItem,
} from '../lib/note-overrides';
import { CopyMarkdownButton } from './CopyMarkdownButton';
import { NoteEditorModal } from './NoteEditorModal';

export interface NoteDetailToolbarProps {
  note: EditableNoteItem;
}

export function NoteDetailToolbar({ note }: NoteDetailToolbarProps) {
  const [editorOpen, setEditorOpen] = useState(false);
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setEditorOpen(true)}
          className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
        >
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          <span>编辑此文</span>
        </button>

        <CopyMarkdownButton markdown={currentNote.body} title={currentNote.title} />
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
    </>
  );
}
