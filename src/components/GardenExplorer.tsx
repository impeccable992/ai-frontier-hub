import { useEffect, useMemo, useState } from 'react';
import {
  loadDeletedNoteIds,
  loadNoteOverrides,
  markNoteDeleted,
  mergeNotesWithOverrides,
  NOTE_OVERRIDES_EVENT,
  saveNoteOverride,
  type EditableNoteItem,
} from '../lib/note-overrides';
import { loadLocalDelta, saveLocalDelta } from '../lib/storage';
import type { InboxItem, MaturityLevel, NoteType, TrackKey } from '../lib/types';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { NoteEditorModal } from './NoteEditorModal';
import { dispatchHubDeltaUpdated, HUB_DELTA_UPDATED_EVENT } from './SyncControl';
import { showToast } from './Toast';

export type GardenNoteItem = EditableNoteItem;

export interface GardenExplorerProps {
  notes: GardenNoteItem[];
  inboxItems: InboxItem[];
  githubActionsUrl?: string;
}

interface ServerStatus {
  authorized: boolean;
  requiresPasscode: boolean;
  llmConfigured: boolean;
  llmModel: string;
  baiduTranslateConfigured?: boolean;
  persistenceMode: 'local-fs' | 'github';
}

const TYPE_OPTIONS: Array<{ value: 'all' | NoteType; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'intel', label: '情报' },
  { value: 'note', label: '学习笔记' },
  { value: 'blog', label: '精选博客' },
];

const MATURITY_OPTIONS: Array<{ value: 'all' | MaturityLevel; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'seedling', label: '🌱 观察' },
  { value: 'budding', label: '🌿 拆解' },
  { value: 'evergreen', label: '🌳 沉淀' },
];

const TRACK_OPTIONS: Array<{ value: 'all' | TrackKey; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'frontier', label: '前沿边界' },
  { value: 'domain', label: '博弈与本体' },
  { value: 'architecture', label: '系统架构' },
  { value: 'coding', label: '核心编码' },
];

const MATURITY_LABEL: Record<MaturityLevel, string> = {
  seedling: '🌱 观察',
  budding: '🌿 拆解',
  evergreen: '🌳 沉淀',
};

const TYPE_LABEL: Record<NoteType, string> = {
  intel: '情报',
  note: '学习笔记',
  blog: '精选博客',
};

const TRACK_LABEL: Record<TrackKey, string> = {
  frontier: '前沿边界',
  domain: '博弈与本体',
  architecture: '系统架构',
  coding: '核心编码',
};

const INBOX_STATUS_META: Record<
  InboxItem['status'],
  { label: string; badgeClass: string; order: number }
> = {
  unread: {
    label: '待审核',
    badgeClass: 'bg-[var(--status-info-bg)] text-[var(--status-info)]',
    order: 0,
  },
  promoted: {
    label: '已收录',
    badgeClass: 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
    order: 1,
  },
  dismissed: {
    label: '已忽略',
    badgeClass: 'bg-[var(--surface-subtle)] text-[var(--text-muted)]',
    order: 2,
  },
};

const AI_SNIFF_PROMPT = `请帮我执行一次「中美一线 AI 实验室前沿深度嗅探」任务：
1. 优先检索过去 7 天内 Anthropic、OpenAI、Meta、Google DeepMind、DeepSeek、Qwen、ByteDance Seed、智谱、Kimi 的一手官方博客、技术报告与 GitHub Releases。
2. 挑选最具价值的一手文章，在 src/content/notes/ 下生成一篇包含「原文完整中文翻译」和文末「AI 深度思考与工程点评」的简体中文 Markdown 笔记。`;

export function GardenExplorer({
  notes,
  inboxItems,
  githubActionsUrl = '/plan#sniffer-workflow',
}: GardenExplorerProps) {
  const [inboxOpen, setInboxOpen] = useState(true);
  const [liveInboxItems, setLiveInboxItems] = useState<InboxItem[]>(inboxItems);
  const [inboxOverrides, setInboxOverrides] = useState<Record<string, InboxItem['status']>>({});
  const [noteOverrides, setNoteOverrides] = useState<Record<string, EditableNoteItem>>({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  // Card action states (publish toggle & delete modal)
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EditableNoteItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Server auth & LLM status
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Live sniffing & LLM translation state
  const [sniffing, setSniffing] = useState(false);
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [customUrl, setCustomUrl] = useState('');
  const [customLab, setCustomLab] = useState('Anthropic');
  const [translatingCustom, setTranslatingCustom] = useState(false);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<EditableNoteItem | null>(null);

  // Filter state
  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | NoteType>('all');
  const [selectedMaturity, setSelectedMaturity] = useState<'all' | MaturityLevel>('all');
  const [selectedTrack, setSelectedTrack] = useState<'all' | TrackKey>('all');
  const [selectedLab, setSelectedLab] = useState<string>('all');

  const staticNoteIds = useMemo(() => new Set(notes.map((n) => n.id)), [notes]);

  const refreshServerStatus = async () => {
    try {
      const res = await fetch('/api/auth');
      if (res.ok) {
        const data = (await res.json()) as ServerStatus;
        setServerStatus(data);
      }
    } catch {
      // Static-only preview without SSR server
    }
  };

  useEffect(() => {
    const syncOverrides = () => {
      const delta = loadLocalDelta();
      setInboxOverrides(delta.inboxStatusOverrides);
    };
    const syncNoteOverrides = () => {
      setNoteOverrides(loadNoteOverrides());
      setDeletedIds(loadDeletedNoteIds());
    };

    syncOverrides();
    syncNoteOverrides();
    refreshServerStatus();

    window.addEventListener(HUB_DELTA_UPDATED_EVENT, syncOverrides);
    window.addEventListener(NOTE_OVERRIDES_EVENT, syncNoteOverrides);
    window.addEventListener('storage', syncOverrides);
    window.addEventListener('storage', syncNoteOverrides);
    return () => {
      window.removeEventListener(HUB_DELTA_UPDATED_EVENT, syncOverrides);
      window.removeEventListener(NOTE_OVERRIDES_EVENT, syncNoteOverrides);
      window.removeEventListener('storage', syncOverrides);
      window.removeEventListener('storage', syncNoteOverrides);
    };
  }, []);

  const mergedNotes = useMemo(
    () => mergeNotesWithOverrides(notes, noteOverrides, deletedIds),
    [notes, noteOverrides, deletedIds]
  );

  const mergedInbox = useMemo(() => {
    return liveInboxItems
      .map((item) => ({
        ...item,
        status: inboxOverrides[item.id] ?? item.status,
      }))
      .sort((a, b) => {
        const orderDiff = INBOX_STATUS_META[a.status].order - INBOX_STATUS_META[b.status].order;
        if (orderDiff !== 0) return orderDiff;
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [liveInboxItems, inboxOverrides]);

  const unreadCount = useMemo(
    () => mergedInbox.filter((item) => item.status === 'unread').length,
    [mergedInbox]
  );

  const allLabs = useMemo(() => {
    const set = new Set<string>();
    for (const note of mergedNotes) {
      for (const lab of note.labs) {
        if (lab.trim()) set.add(lab.trim());
      }
    }
    return Array.from(set);
  }, [mergedNotes]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mergedNotes.filter((note) => {
      if (selectedType !== 'all' && note.type !== selectedType) return false;
      if (selectedMaturity !== 'all' && note.maturity !== selectedMaturity) return false;
      if (selectedTrack !== 'all' && note.track !== selectedTrack) return false;
      if (selectedLab !== 'all' && !note.labs.includes(selectedLab)) return false;
      if (q) {
        const haystack = [note.title, note.summary, ...note.tags, ...note.labs]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [mergedNotes, query, selectedType, selectedMaturity, selectedTrack, selectedLab]);

  const hasActiveFilters =
    query.trim() !== '' ||
    selectedType !== 'all' ||
    selectedMaturity !== 'all' ||
    selectedTrack !== 'all' ||
    selectedLab !== 'all';

  const resetFilters = () => {
    setQuery('');
    setSelectedType('all');
    setSelectedMaturity('all');
    setSelectedTrack('all');
    setSelectedLab('all');
  };

  const setInboxItemStatus = (item: InboxItem, nextStatus: InboxItem['status']) => {
    const delta = loadLocalDelta();
    const baseItem = liveInboxItems.find((raw) => raw.id === item.id);
    const currentStatus = delta.inboxStatusOverrides[item.id] ?? baseItem?.status ?? 'unread';
    const targetStatus: InboxItem['status'] = currentStatus === nextStatus ? 'unread' : nextStatus;

    const nextOverrides = { ...delta.inboxStatusOverrides };
    if (baseItem && targetStatus === baseItem.status) {
      delete nextOverrides[item.id];
    } else {
      nextOverrides[item.id] = targetStatus;
    }

    saveLocalDelta({ ...delta, inboxStatusOverrides: nextOverrides });
    setInboxOverrides(nextOverrides);
    dispatchHubDeltaUpdated();
  };

  const handleUnlock = async () => {
    if (!passcodeInput.trim()) return;
    setUnlocking(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        showToast(data.error ?? '口令验证失败', 'error');
        return;
      }
      setPasscodeInput('');
      showToast('已解锁管理员编辑与前端 AI 嗅探权限', 'success');
      await refreshServerStatus();
    } catch {
      showToast('无法连接认证接口', 'error');
    } finally {
      setUnlocking(false);
    }
  };

  const handleLiveSniff = async () => {
    setSniffing(true);
    try {
      const res = await fetch('/api/sniff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ existingItems: liveInboxItems }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        addedCount?: number;
        warnings?: string[];
        items?: InboxItem[];
      };
      if (!res.ok) {
        showToast(data.error ?? '前端嗅探失败', 'error');
        return;
      }
      if (Array.isArray(data.items)) {
        setLiveInboxItems(data.items);
      }
      setInboxOpen(true);
      const added = data.addedCount ?? 0;
      const warnSuffix =
        data.warnings && data.warnings.length > 0
          ? `（${data.warnings.length} 个信源暂时不可达已自动跳过）`
          : '';
      showToast(
        added > 0
          ? `嗅探完成：新增 ${added} 条一手候选情报${warnSuffix}`
          : `嗅探完成：当前已是最新，暂无新增条目${warnSuffix}`,
        'success'
      );
    } catch {
      showToast('请求嗅探接口失败，请确认已启动服务', 'error');
    } finally {
      setSniffing(false);
    }
  };

  const handleTranslateArticle = async (payload: {
    url: string;
    title?: string;
    lab?: string;
    rawSummary?: string;
    inboxItem?: InboxItem;
  }) => {
    const isCustom = !payload.inboxItem;
    if (isCustom) {
      setTranslatingCustom(true);
    } else if (payload.inboxItem) {
      setTranslatingId(payload.inboxItem.id);
    }

    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: payload.url,
          title: payload.title,
          lab: payload.lab,
          rawSummary: payload.rawSummary,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        translator?: 'llm' | 'baidu';
        fallbackReason?: string;
        storage?: 'local-fs' | 'github';
        note?: EditableNoteItem;
      };

      if (!res.ok || !data.note) {
        showToast(data.error ?? '翻译收录失败，请检查 .env 中的 LLM 或百度翻译配置', 'error');
        return;
      }

      saveNoteOverride(data.note);
      setNoteOverrides(loadNoteOverrides());
      if (payload.inboxItem) {
        setInboxItemStatus(payload.inboxItem, 'promoted');
      } else {
        setCustomUrl('');
      }

      const modeHint =
        data.storage === 'github'
          ? '已自动 Commit 到 GitHub（30s 重建）'
          : '已写入本地 src/content/notes/';
      if (data.translator === 'baidu') {
        showToast(`LLM 暂不可用，已自动切换百度翻译完成全文收录（${modeHint}）`, 'success');
      } else {
        showToast(`已生成「原文中文翻译 + AI 深度点评」卡片，${modeHint}`, 'success');
      }

      // Open editor directly so user can inspect/refine the translated note immediately
      setEditingNote(data.note);
      setEditorOpen(true);
    } catch {
      showToast('调用翻译接口失败，请检查网络连接或服务端状态', 'error');
    } finally {
      setTranslatingCustom(false);
      setTranslatingId(null);
    }
  };

  const handleTogglePublish = async (note: EditableNoteItem) => {
    const nextPublished = !note.published;
    setPublishingId(note.id);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: note.id,
          title: note.title,
          date: note.date,
          type: note.type,
          maturity: note.maturity,
          track: note.track,
          labs: note.labs,
          tags: note.tags,
          summary: note.summary,
          sourceUrl: note.sourceUrl,
          published: nextPublished,
          relatedSkills: note.relatedSkills ?? [],
          body: note.body,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        note?: EditableNoteItem;
      };
      if (!res.ok || !data.note) {
        showToast(data.error ?? '更新博客发布状态失败，请先输入口令解锁', 'error');
        return;
      }
      saveNoteOverride(data.note);
      setNoteOverrides(loadNoteOverrides());
      showToast(
        nextPublished ? '已发布到「个人博客 (/blog)」' : '已从个人博客撤回（仍保留在情报花园）',
        'success'
      );
    } catch {
      showToast('请求失败，请确认服务端运行正常', 'error');
    } finally {
      setPublishingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deleteTarget.id }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        storage?: 'local-fs' | 'github';
      };
      if (!res.ok) {
        showToast(data.error ?? '删除失败，请先输入管理员口令解锁', 'error');
        return;
      }
      markNoteDeleted(deleteTarget.id);
      setNoteOverrides(loadNoteOverrides());
      setDeletedIds(loadDeletedNoteIds());
      showToast(
        data.storage === 'github'
          ? '已删除并提交至 GitHub（约 30 秒完成重建，当前列表已即时移除）'
          : '已从本地删除该卡片文章',
        'success'
      );
      setDeleteTarget(null);
    } catch {
      showToast('删除请求失败，请检查网络连接', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyAiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_SNIFF_PROMPT);
      showToast('已复制 AI 深度嗅探指令，可直接粘贴发给 AI 助手', 'success');
    } catch {
      showToast('剪贴板复制失败，请检查浏览器权限', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Strip: Create New Card + Server Status / Admin Unlock */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEditingNote(null);
              setEditorOpen(true);
            }}
            className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
          >
            <svg
              aria-hidden="true"
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
            <span>新建卡片文章</span>
          </button>

          <button
            type="button"
            onClick={handleLiveSniff}
            disabled={sniffing}
            className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)] disabled:opacity-60"
          >
            <span>{sniffing ? '正在嗅探一手信源…' : '立即前端嗅探'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {serverStatus && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
              {serverStatus.llmConfigured
                ? `LLM: ${serverStatus.llmModel}`
                : 'LLM 未配置'}
              {serverStatus.baiduTranslateConfigured ? ' · 百度翻译兜底已就绪' : ''}
              {' · '}
              {serverStatus.persistenceMode === 'github' ? '云端 GitHub 自动提交' : '本地磁盘直写'}
            </span>
          )}

          {serverStatus?.requiresPasscode && !serverStatus.authorized && (
            <div className="flex items-center gap-1.5">
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                placeholder="输入管理员口令解锁"
                className="w-36 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
              />
              <button
                type="button"
                onClick={handleUnlock}
                disabled={unlocking}
                className="btn-press rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90"
              >
                {unlocking ? '验证中' : '解锁'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Sniffer Inbox Panel */}
      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <button
            type="button"
            onClick={() => setInboxOpen((prev) => !prev)}
            aria-expanded={inboxOpen}
            className="btn-press flex items-center gap-2.5 text-left"
          >
            <svg
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
              style={{
                transform: inboxOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                transition: 'transform 180ms var(--ease-out)',
              }}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
            <span className="text-sm font-semibold text-[var(--text)]">
              前沿嗅探收件箱（Inbox）
            </span>
            <span className="tabular-nums rounded-full bg-[var(--status-info-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-info)]">
              待审核 {unreadCount}
            </span>
            <span className="tabular-nums hidden text-xs text-[var(--text-muted)] sm:inline">
              共 {mergedInbox.length} 条候选情报
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAiPrompt}
              className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
            >
              复制 AI 指令
            </button>
            <a
              href={githubActionsUrl}
              className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
            >
              定时嗅探配置
            </a>
          </div>
        </div>

        {inboxOpen && (
          <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] p-4 sm:p-5">
            {/* Custom URL -> LLM Translate & Comment Bar */}
            <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="mb-2 text-xs font-medium text-[var(--text)]">
                粘贴任意前沿博客 / 论文网页链接 → 一键调用 LLM 生成「原文完整中文翻译 + 文末深度点评」卡片
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://www.anthropic.com/engineering/..."
                  className="flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)]"
                />
                <input
                  type="text"
                  value={customLab}
                  onChange={(e) => setCustomLab(e.target.value)}
                  placeholder="实验室（如 Anthropic）"
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--border-strong)] sm:w-36"
                />
                <button
                  type="button"
                  disabled={translatingCustom || !customUrl.trim()}
                  onClick={() =>
                    handleTranslateArticle({
                      url: customUrl.trim(),
                      lab: customLab.trim() || '综合',
                    })
                  }
                  className="btn-press inline-flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-50"
                >
                  {translatingCustom ? '抓取并翻译点评中…' : 'AI 翻译并收录'}
                </button>
              </div>
            </div>

            {mergedInbox.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                收件箱暂无候选情报，点击上方「立即前端嗅探」拉取最新一手动态。
              </p>
            ) : (
              <div className="space-y-2.5">
                {mergedInbox.map((item) => {
                  const statusMeta = INBOX_STATUS_META[item.status];
                  const isTranslatingThis = translatingId === item.id;

                  return (
                    <article
                      key={item.id}
                      className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={`rounded-full px-2 py-0.5 font-medium ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-medium text-[var(--text)]">
                              {item.lab}
                            </span>
                            <span className="text-[var(--text-muted)]">{item.sourceName}</span>
                            <span aria-hidden="true" className="text-[var(--border-strong)]">
                              ·
                            </span>
                            <time
                              dateTime={item.publishedAt}
                              className="tabular-nums text-[var(--text-muted)]"
                            >
                              {item.publishedAt}
                            </time>
                          </div>

                          <div className="space-y-0.5 pt-0.5">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block text-sm font-semibold leading-snug text-[var(--text)] hover:underline"
                            >
                              {item.titleZh || item.title}
                            </a>
                            {item.titleZh && item.titleZh !== item.title && (
                              <div className="text-xs leading-snug text-[var(--text-muted)]">
                                {item.title}
                              </div>
                            )}
                          </div>

                          <p className="pt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {item.summary}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isTranslatingThis || translatingId !== null}
                            onClick={() =>
                              handleTranslateArticle({
                                url: item.url,
                                title: item.title,
                                lab: item.lab,
                                rawSummary: item.summary,
                                inboxItem: item,
                              })
                            }
                            className="btn-press rounded-[var(--radius-sm)] border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-50"
                          >
                            {isTranslatingThis ? 'AI 翻译点评中…' : 'AI 翻译并收录'}
                          </button>

                          <button
                            type="button"
                            onClick={() => setInboxItemStatus(item, 'promoted')}
                            className={`btn-press rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium ${
                              item.status === 'promoted'
                                ? 'border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]'
                                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                            }`}
                          >
                            {item.status === 'promoted' ? '已收录' : '仅标记收录'}
                          </button>

                          <button
                            type="button"
                            onClick={() => setInboxItemStatus(item, 'dismissed')}
                            className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                          >
                            {item.status === 'dismissed' ? '恢复' : '忽略'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Multi-Dimensional Filter Bar */}
      <section className="surface-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按标题、摘要、标签或实验室筛选（支持中英文）…"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
              共 {filteredNotes.length} 篇
              {filteredNotes.length !== mergedNotes.length ? ` / 总计 ${mergedNotes.length} 篇` : ''}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
              >
                重置筛选
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-[var(--border)] pt-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-14 shrink-0 text-[var(--text-muted)]">类型</span>
            {TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedType(opt.value)}
                className={`btn-press rounded-full border px-2.5 py-1 font-medium ${
                  selectedType === opt.value
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-14 shrink-0 text-[var(--text-muted)]">成熟度</span>
            {MATURITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedMaturity(opt.value)}
                className={`btn-press rounded-full border px-2.5 py-1 font-medium ${
                  selectedMaturity === opt.value
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-14 shrink-0 text-[var(--text-muted)]">主线</span>
            {TRACK_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedTrack(opt.value)}
                className={`btn-press rounded-full border px-2.5 py-1 font-medium ${
                  selectedTrack === opt.value
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {allLabs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-14 shrink-0 text-[var(--text-muted)]">实验室</span>
              <button
                type="button"
                onClick={() => setSelectedLab('all')}
                className={`btn-press rounded-full border px-2.5 py-1 font-medium ${
                  selectedLab === 'all'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                }`}
              >
                全部
              </button>
              {allLabs.map((lab) => (
                <button
                  key={lab}
                  type="button"
                  onClick={() => setSelectedLab(lab)}
                  className={`btn-press rounded-full border px-2.5 py-1 font-medium ${
                    selectedLab === lab
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {lab}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Notes Card Grid */}
      {filteredNotes.length === 0 ? (
        <div className="surface-card flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
          <p className="text-sm font-medium text-[var(--text)]">没有找到符合条件的笔记</p>
          <button
            type="button"
            onClick={resetFilters}
            className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
          >
            重置全部筛选
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredNotes.map((note) => {
            const isLocalOnlyNew = !staticNoteIds.has(note.id);
            return (
              <article
                key={note.id}
                className="surface-card hover-lift group flex flex-col justify-between p-5"
              >
                <div className="space-y-3">
                  {/* Top meta + Edit button */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--text)]">
                        {MATURITY_LABEL[note.maturity]}
                      </span>
                      <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {TYPE_LABEL[note.type]}
                      </span>
                      <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
                        {TRACK_LABEL[note.track]}
                      </span>
                      {isLocalOnlyNew && (
                        <span className="rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 font-medium text-[var(--status-success)]">
                          新保存
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <time dateTime={note.date} className="tabular-nums text-[var(--text-muted)]">
                        {note.date}
                      </time>
                      <button
                        type="button"
                        disabled={publishingId === note.id}
                        onClick={() => void handleTogglePublish(note)}
                        className={`btn-press rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] font-medium disabled:opacity-50 ${
                          note.published
                            ? 'border-[var(--status-info)] bg-[var(--status-info-bg)] text-[var(--status-info)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                        }`}
                      >
                        {publishingId === note.id
                          ? '处理中…'
                          : note.published
                            ? '已发博客'
                            : '发至博客'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(note);
                          setEditorOpen(true);
                        }}
                        className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(note)}
                        className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)]"
                      >
                        删除
                      </button>
                    </div>
                  </div>

                  {/* Title + Summary */}
                  <div>
                    {isLocalOnlyNew ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNote(note);
                          setEditorOpen(true);
                        }}
                        className="text-left text-base font-semibold leading-snug text-[var(--text)] hover:underline"
                      >
                        {note.title}
                      </button>
                    ) : (
                      <a
                        href={`/garden/${note.id}`}
                        className="block text-base font-semibold leading-snug text-[var(--text)] hover:underline"
                      >
                        {note.title}
                      </a>
                    )}
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {note.summary}
                    </p>
                  </div>
                </div>

                {/* Footer: Labs + Tags + Open */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {note.labs.map((lab) => (
                      <span
                        key={lab}
                        className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text)]"
                      >
                        {lab}
                      </span>
                    ))}
                    {note.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="text-[11px] text-[var(--text-muted)]">
                        #{tag}
                      </span>
                    ))}
                  </div>

                  {!isLocalOnlyNew ? (
                    <a
                      href={`/garden/${note.id}`}
                      className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
                    >
                      阅读全文 →
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNote(note);
                        setEditorOpen(true);
                      }}
                      className="text-xs font-medium text-[var(--status-info)] hover:underline"
                    >
                      打开预览 / 编辑 →
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Split-Pane Immersive Markdown Editor Modal */}
      <NoteEditorModal
        open={editorOpen}
        initialNote={editingNote}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setNoteOverrides(loadNoteOverrides());
          setDeletedIds(loadDeletedNoteIds());
        }}
      />

      {/* Safe Delete Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={deleteTarget?.title ?? ''}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
