import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  renderSimpleMarkdown,
  saveNoteOverride,
  type EditableNoteItem,
} from '../lib/note-overrides';
import type { MaturityLevel, NoteType, TrackKey } from '../lib/types';
import { showToast } from './Toast';

export interface NoteEditorModalProps {
  open: boolean;
  initialNote?: EditableNoteItem | null;
  onClose: () => void;
  onSaved?: (note: EditableNoteItem, storage: 'local-fs' | 'github', commitUrl?: string) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function NoteEditorModal({
  open,
  initialNote,
  onClose,
  onSaved,
}: NoteEditorModalProps) {
  const isEditing = Boolean(initialNote?.id);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [type, setType] = useState<NoteType>('note');
  const [maturity, setMaturity] = useState<MaturityLevel>('seedling');
  const [track, setTrack] = useState<TrackKey>('frontier');
  const [labsInput, setLabsInput] = useState('Anthropic');
  const [tagsInput, setTagsInput] = useState('Agent, 前沿观察');
  const [summary, setSummary] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [published, setPublished] = useState(false);
  const [body, setBody] = useState('');

  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialNote) {
      setTitle(initialNote.title);
      setDate(initialNote.date || getTodayIso());
      setType(initialNote.type);
      setMaturity(initialNote.maturity);
      setTrack(initialNote.track);
      setLabsInput(initialNote.labs.join(', '));
      setTagsInput(initialNote.tags.join(', '));
      setSummary(initialNote.summary);
      setSourceUrl(initialNote.sourceUrl ?? '');
      setPublished(Boolean(initialNote.published));
      setBody(initialNote.body ?? '');
    } else {
      setTitle('');
      setDate(getTodayIso());
      setType('note');
      setMaturity('seedling');
      setTrack('frontier');
      setLabsInput('Anthropic');
      setTagsInput('Agent, 系统架构');
      setSummary('');
      setSourceUrl('');
      setPublished(false);
      setBody('## 核心观点与事实\n\n- \n\n## 工程拆解与个人思考\n\n');
    }
    setErrorMsg('');
    setNeedsUnlock(false);
    setMobileTab('edit');
  }, [open, initialNote]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  const previewHtml = useMemo(() => renderSimpleMarkdown(body), [body]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleUnlock = async () => {
    if (!passcode.trim()) return;
    setUnlocking(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? '口令校验失败。');
        return;
      }
      setNeedsUnlock(false);
      setPasscode('');
      showToast('已解锁管理员权限，现在可以保存文章了', 'success');
    } catch {
      setErrorMsg('网络请求失败，无法验证口令。');
    } finally {
      setUnlocking(false);
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      setErrorMsg('请填写文章标题。');
      return;
    }
    if (!body.trim()) {
      setErrorMsg('请填写 Markdown 正文内容。');
      return;
    }

    setSaving(true);
    setErrorMsg('');

    const labs = labsInput
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = tagsInput
      .split(/[,，、]/)
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean);

    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: initialNote?.id,
          title: title.trim(),
          date: date.trim() || getTodayIso(),
          type,
          maturity,
          track,
          labs: labs.length > 0 ? labs : ['综合'],
          tags: tags.length > 0 ? tags : ['前沿观察'],
          summary: summary.trim(),
          sourceUrl: sourceUrl.trim() || undefined,
          published,
          relatedSkills: initialNote?.relatedSkills ?? [],
          body: body.trim(),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        storage?: 'local-fs' | 'github';
        commitUrl?: string;
        note?: EditableNoteItem;
      };

      if (res.status === 401) {
        setNeedsUnlock(true);
        setErrorMsg(data.error ?? '需要输入管理员口令后才能保存。');
        return;
      }

      if (!res.ok || !data.note) {
        setErrorMsg(data.error ?? '保存失败，请检查服务端配置。');
        return;
      }

      saveNoteOverride(data.note);
      const storageMsg =
        data.storage === 'github'
          ? '已保存并自动 Commit 至 GitHub（约 30 秒完成云端重建，当前页面已即时更新）'
          : '已保存至本地 src/content/notes/，页面已即时更新';
      showToast(storageMsg, 'success');
      onSaved?.(data.note, data.storage ?? 'local-fs', data.commitUrl);
      onClose();
    } catch {
      setErrorMsg('请求保存接口失败，请确认当前运行在开发模式或 Vercel 服务端环境。');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? '编辑卡片文章' : '新建卡片文章'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="animate-surface-enter flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--bg)] shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              {isEditing ? '编辑卡片文章' : '新建卡片文章'}
            </h2>
            {initialNote?.id && (
              <span className="hidden rounded bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)] sm:inline">
                {initialNote.id}.md
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-60"
            >
              {saving ? '保存中…' : '保存文章'}
            </button>
          </div>
        </div>

        {/* Auth / Error Banner */}
        {(errorMsg || needsUnlock) && (
          <div className="border-b border-[var(--border)] bg-[var(--status-danger-bg)] px-4 py-2.5 text-xs text-[var(--status-danger)] sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{errorMsg}</span>
              {needsUnlock && (
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                    placeholder="输入 ADMIN_PASSCODE"
                    className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                  />
                  <button
                    type="button"
                    onClick={handleUnlock}
                    disabled={unlocking}
                    className="btn-press rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
                  >
                    {unlocking ? '验证中…' : '解锁'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Frontmatter Metadata Bar */}
        <div className="grid grid-cols-1 gap-2.5 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 sm:grid-cols-12 sm:px-5">
          <div className="sm:col-span-6">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              文章标题 *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：Anthropic 上下文工程核心架构拆解"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              类型
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as NoteType)}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)] outline-none"
            >
              <option value="intel">情报</option>
              <option value="note">学习笔记</option>
              <option value="blog">精选博客</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              成熟度
            </label>
            <select
              value={maturity}
              onChange={(e) => setMaturity(e.target.value as MaturityLevel)}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)] outline-none"
            >
              <option value="seedling">🌱 观察</option>
              <option value="budding">🌿 拆解</option>
              <option value="evergreen">🌳 沉淀</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              学习主线
            </label>
            <select
              value={track}
              onChange={(e) => setTrack(e.target.value as TrackKey)}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)] outline-none"
            >
              <option value="frontier">前沿边界</option>
              <option value="domain">博弈与本体</option>
              <option value="architecture">系统架构</option>
              <option value="coding">核心编码</option>
            </select>
          </div>

          <div className="sm:col-span-6">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              核心摘要
            </label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="1–2 句话提炼本文核心结论与工程启发"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              实验室（逗号分隔）
            </label>
            <input
              type="text"
              value={labsInput}
              onChange={(e) => setLabsInput(e.target.value)}
              placeholder="Anthropic, DeepSeek"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              标签（逗号分隔）
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Agent, 动态本体"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="sm:col-span-6">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              一手来源链接（可选）
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
              日期
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="tabular-nums w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)] outline-none"
            />
          </div>

          <div className="flex items-end pb-1 sm:col-span-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[var(--border)]"
              />
              <span>标记为可公开博客</span>
            </label>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('edit')}
            className={`rounded-[var(--radius-sm)] px-3 py-1 text-xs font-medium ${
              mobileTab === 'edit'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Markdown 编辑
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('preview')}
            className={`rounded-[var(--radius-sm)] px-3 py-1 text-xs font-medium ${
              mobileTab === 'preview'
                ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            实时预览
          </button>
        </div>

        {/* Split-Pane Editor & Preview */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
          {/* Left: Editor */}
          <div
            className={`flex min-h-0 flex-col border-r border-[var(--border)] ${
              mobileTab === 'preview' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-[11px] text-[var(--text-muted)]">
              <span>Markdown 正文</span>
              <span className="tabular-nums">{body.length} 字符</span>
            </div>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="在这里撰写或编辑 Markdown 正文（支持标题、列表、引用、代码块与链接）..."
              className="min-h-0 flex-1 resize-none bg-[var(--bg)] p-4 font-mono text-xs leading-6 text-[var(--text)] outline-none sm:text-[13px]"
            />
          </div>

          {/* Right: Live Preview */}
          <div
            className={`flex min-h-0 flex-col bg-[var(--surface)] ${
              mobileTab === 'edit' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-1.5 text-[11px] text-[var(--text-muted)]">
              <span>实时预览</span>
              <span>简体中文排版</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {body.trim() ? (
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  左侧输入 Markdown 后，此处将实时渲染预览效果。
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
