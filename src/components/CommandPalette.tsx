import { useEffect, useMemo, useRef, useState } from 'react';
import { searchDocuments, type SearchResult } from '../lib/search';
import type { SearchDocument } from '../lib/types';

export const OPEN_COMMAND_PALETTE_EVENT = 'open-command-palette';

interface QuickLink {
  id: string;
  title: string;
  description: string;
  url: string;
  shortcut: string;
}

const QUICK_LINKS: QuickLink[] = [
  { id: 'nav-home', title: '控制台', description: '能力雷达、每日打卡与近期情报总览', url: '/', shortcut: '首页' },
  { id: 'nav-garden', title: '情报花园', description: '前沿追踪、深度笔记与长文博客', url: '/garden', shortcut: '花园' },
  { id: 'nav-eval', title: '实战评测', description: '系统设计与编码挑战及 AI 评分 Rubric', url: '/eval', shortcut: '评测' },
  { id: 'nav-skills', title: '能力图谱', description: '四维能力树与学习状态跟踪', url: '/skills', shortcut: '图谱' },
  { id: 'nav-interview', title: '面试八股', description: 'Python、Agent、LLM 与 AI 工程高频题库', url: '/interview', shortcut: '面试' },
  { id: 'nav-plan', title: '计划与信源', description: '学习节奏、预测校准与实验室信源管理', url: '/plan', shortcut: '计划' },
];

const KIND_LABELS: Record<SearchDocument['kind'], string> = {
  note: '情报/笔记/博客',
  interview: '面试八股',
  challenge: '实战评测',
  skill: '技能节点',
};

let cachedIndex: SearchDocument[] | null = null;
let pendingFetch: Promise<SearchDocument[]> | null = null;

async function fetchSearchIndex(): Promise<SearchDocument[]> {
  if (cachedIndex) {
    return cachedIndex;
  }
  if (!pendingFetch) {
    pendingFetch = fetch('/search-index.json')
      .then((res) => {
        if (!res.ok) {
          throw new Error(`索引加载失败 (${res.status})`);
        }
        return res.json() as Promise<SearchDocument[]>;
      })
      .then((data) => {
        cachedIndex = Array.isArray(data) ? data : [];
        return cachedIndex;
      })
      .finally(() => {
        pendingFetch = null;
      });
  }
  return pendingFetch;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  if (tokens.length === 0 || !text) {
    return <>{text}</>;
  }

  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);

  return (
    <>
      {parts.map((part, index) => {
        const isMatch = tokens.some((token) => part.toLowerCase() === token.toLowerCase());
        if (!isMatch) {
          return <span key={index}>{part}</span>;
        }
        return (
          <mark
            key={index}
            className="rounded-sm bg-[var(--accent-soft)] px-0.5 font-medium text-[var(--text)] underline decoration-[var(--border-strong)] underline-offset-2"
          >
            {part}
          </mark>
        );
      })}
    </>
  );
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [docs, setDocs] = useState<SearchDocument[]>(cachedIndex ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const ensureIndexLoaded = () => {
    if (cachedIndex) {
      setDocs(cachedIndex);
      return;
    }
    setLoading(true);
    setError(null);
    fetchSearchIndex()
      .then((loaded) => {
        setDocs(loaded);
      })
      .catch(() => {
        setError('搜索索引加载失败，请刷新页面后重试。');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            ensureIndexLoaded();
          }
          return next;
        });
      } else if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleOpenEvent = () => {
      ensureIndexLoaded();
      setOpen(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      inputRef.current?.focus();
    } else {
      setQuery('');
    }
  }, [open]);

  const results: SearchResult[] = useMemo(() => {
    return searchDocuments(docs, query, 14);
  }, [docs, query]);

  const hasQuery = query.trim().length > 0;
  const totalItems = hasQuery ? results.length : QUICK_LINKS.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open || !listRef.current) {
      return;
    }
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const navigateTo = (url: string) => {
    setOpen(false);
    window.location.href = url;
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (totalItems > 0) {
        setActiveIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (totalItems > 0) {
        setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (hasQuery) {
        const selected = results[activeIndex];
        if (selected) {
          navigateTo(selected.doc.url);
        }
      } else {
        const selected = QUICK_LINKS[activeIndex];
        if (selected) {
          navigateTo(selected.url);
        }
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全局快捷搜索"
      className="instant-overlay fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          setOpen(false);
        }
      }}
    >
      <div className="instant-overlay w-full max-w-2xl overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-elevated)] shadow-[var(--shadow-md)]">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
          <svg
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="搜索情报笔记、面试八股、实战评测、技能节点..."
            className="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="btn-press shrink-0 rounded px-1.5 py-0.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
            >
              清空
            </button>
          )}
          <kbd className="hidden shrink-0 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] sm:inline-block">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-2">
          {loading && (
            <div className="px-3 py-8 text-center text-sm text-[var(--text-muted)]">
              正在加载全文搜索索引...
            </div>
          )}

          {!loading && error && (
            <div className="px-3 py-8 text-center text-sm text-[var(--status-danger)]">
              {error}
            </div>
          )}

          {!loading && !error && !hasQuery && (
            <div>
              <div className="px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)]">
                快捷导航
              </div>
              <div className="flex flex-col gap-0.5">
                {QUICK_LINKS.map((item, index) => {
                  const isActive = index === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-active={isActive ? 'true' : 'false'}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => navigateTo(item.url)}
                      className={`instant-overlay flex w-full items-center justify-between rounded-[var(--radius-sm)] px-3 py-2.5 text-left ${
                        isActive
                          ? 'bg-[var(--surface-subtle)] text-[var(--text)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--text)]">{item.title}</div>
                        <div className="truncate text-xs text-[var(--text-muted)]">
                          {item.description}
                        </div>
                      </div>
                      <span className="ml-3 shrink-0 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                        {item.shortcut}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!loading && !error && hasQuery && results.length === 0 && (
            <div className="px-3 py-10 text-center text-sm text-[var(--text-muted)]">
              未找到与「{query.trim()}」匹配的内容，试试更短的关键词或英文术语。
            </div>
          )}

          {!loading && !error && hasQuery && results.length > 0 && (
            <div className="flex flex-col gap-1">
              {results.map((item, index) => {
                const isActive = index === activeIndex;
                return (
                  <button
                    key={item.doc.id}
                    type="button"
                    data-active={isActive ? 'true' : 'false'}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => navigateTo(item.doc.url)}
                    className={`instant-overlay flex w-full flex-col gap-1 rounded-[var(--radius-sm)] px-3 py-2.5 text-left ${
                      isActive
                        ? 'bg-[var(--surface-subtle)] text-[var(--text)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text)]">
                        <HighlightText text={item.doc.title} query={query} />
                      </span>
                      <span className="shrink-0 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                        {KIND_LABELS[item.doc.kind]}
                      </span>
                    </div>
                    {item.snippet && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                        <HighlightText text={item.snippet} query={query} />
                      </p>
                    )}
                    {item.doc.meta && (
                      <div className="text-[11px] text-[var(--text-muted)]">{item.doc.meta}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-3">
            <span>↑↓ 选择</span>
            <span>Enter 跳转</span>
            <span>ESC 关闭</span>
          </div>
          <span className="tabular-nums">
            {hasQuery ? `命中 ${results.length} 条` : `索引共 ${docs.length} 条`}
          </span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
