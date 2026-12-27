import type { MaturityLevel, NoteType, TrackKey } from './types';

export interface EditableNoteItem {
  id: string;
  title: string;
  date: string;
  type: NoteType;
  maturity: MaturityLevel;
  track: TrackKey;
  labs: string[];
  tags: string[];
  summary: string;
  sourceUrl?: string;
  published: boolean;
  relatedSkills?: string[];
  body: string;
  updatedAt?: number;
}

const NOTE_OVERRIDES_KEY = 'ai-frontier-hub:note-overrides:v1';
export const NOTE_OVERRIDES_EVENT = 'hub-note-overrides-updated';

export function loadNoteOverrides(): Record<string, EditableNoteItem> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(NOTE_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, EditableNoteItem>;
  } catch {
    return {};
  }
}

export function saveNoteOverride(note: EditableNoteItem): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadNoteOverrides();
    current[note.id] = { ...note, updatedAt: Date.now() };
    window.localStorage.setItem(NOTE_OVERRIDES_KEY, JSON.stringify(current));
    window.dispatchEvent(new CustomEvent(NOTE_OVERRIDES_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function mergeNotesWithOverrides(
  staticNotes: EditableNoteItem[],
  overrides: Record<string, EditableNoteItem>
): EditableNoteItem[] {
  const byId = new Map<string, EditableNoteItem>();
  for (const n of staticNotes) {
    byId.set(n.id, n);
  }
  for (const [id, override] of Object.entries(overrides)) {
    byId.set(id, override);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInline(line: string): string {
  let out = escapeHtml(line);
  out = out.replace(/`([^`]+)`/g, '<code class="rounded bg-[var(--surface-subtle)] px-1 py-0.5 font-mono text-[0.88em]">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" class="underline underline-offset-2">$1</a>'
  );
  return out;
}

/**
 * 轻量、XSS 安全的 Markdown 实时预览渲染器
 */
export function renderSimpleMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeList();
      if (inCodeBlock) {
        html.push(
          `<pre class="my-3 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono text-xs leading-relaxed"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    if (/^###\s+/.test(trimmed)) {
      closeList();
      html.push(`<h3 class="mt-5 mb-2 text-base font-semibold text-[var(--text)]">${renderInline(trimmed.replace(/^###\s+/, ''))}</h3>`);
      continue;
    }
    if (/^##\s+/.test(trimmed)) {
      closeList();
      html.push(`<h2 class="mt-6 mb-2.5 border-b border-[var(--border)] pb-1.5 text-lg font-semibold text-[var(--text)]">${renderInline(trimmed.replace(/^##\s+/, ''))}</h2>`);
      continue;
    }
    if (/^#\s+/.test(trimmed)) {
      closeList();
      html.push(`<h1 class="mt-4 mb-3 text-xl font-semibold text-[var(--text)]">${renderInline(trimmed.replace(/^#\s+/, ''))}</h1>`);
      continue;
    }
    if (/^>\s?/.test(trimmed)) {
      closeList();
      html.push(`<blockquote class="my-3 border-l-2 border-[var(--border-strong)] pl-3 text-sm text-[var(--text-secondary)]">${renderInline(trimmed.replace(/^>\s?/, ''))}</blockquote>`);
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      if (!inList) {
        html.push('<ul class="my-2 list-disc space-y-1.5 pl-5 text-sm text-[var(--text-secondary)]">');
        inList = true;
      }
      const itemText = trimmed.replace(/^([-*+]|\d+\.)\s+/, '');
      html.push(`<li>${renderInline(itemText)}</li>`);
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeList();
      html.push('<hr class="my-4 border-[var(--border)]" />');
      continue;
    }

    closeList();
    html.push(`<p class="my-2.5 text-sm leading-7 text-[var(--text-secondary)]">${renderInline(trimmed)}</p>`);
  }

  closeList();
  if (inCodeBlock && codeLines.length > 0) {
    html.push(
      `<pre class="my-3 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono text-xs leading-relaxed"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`
    );
  }

  return html.join('\n');
}
