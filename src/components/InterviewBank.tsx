import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadLocalDelta, saveLocalDelta } from '../lib/storage';
import type { InterviewCategory, InterviewItem, MasteryStatus } from '../lib/types';
import { dispatchHubDeltaUpdated, HUB_DELTA_UPDATED_EVENT } from './SyncControl';
import { showToast } from './Toast';

export interface InterviewBankProps {
  items: InterviewItem[];
  noteTitleMap?: Record<string, string>;
}

type CategoryFilter = 'all' | InterviewCategory;

const CATEGORY_TABS: Array<{ key: CategoryFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'python', label: 'Python 工程' },
  { key: 'llm', label: 'LLM 原理' },
  { key: 'agent', label: 'Agent 架构' },
  { key: 'ai-engineering', label: 'AI 应用落地' },
];

const CATEGORY_LABEL_MAP: Record<InterviewCategory, string> = {
  python: 'Python 工程',
  llm: 'LLM 原理',
  agent: 'Agent 架构',
  'ai-engineering': 'AI 应用落地',
};

const MASTERY_META: Record<
  MasteryStatus,
  { label: string; badgeStyle: string; activeBtnStyle: string }
> = {
  unknown: {
    label: '不会',
    badgeStyle:
      'border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]',
    activeBtnStyle:
      'border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]',
  },
  fuzzy: {
    label: '模糊',
    badgeStyle:
      'border border-transparent bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
    activeBtnStyle:
      'border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
  },
  mastered: {
    label: '秒答',
    badgeStyle:
      'border border-transparent bg-[var(--status-success-bg)] text-[var(--status-success)]',
    activeBtnStyle:
      'border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]',
  },
};

const MASTERY_ORDER: MasteryStatus[] = ['unknown', 'fuzzy', 'mastered'];

/**
 * 渲染行内富文本：支持 **加粗**、`行内代码` 与 $行内公式$（去除原始 $ 符号并美化排版）
 */
function renderInlineText(text: string, keyPrefix: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-[var(--text)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--text)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return (
        <span
          key={key}
          className="inline-block rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[0.86em] italic text-[var(--text)]"
        >
          {part.slice(1, -1)}
        </span>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

/**
 * 渲染答案正文：支持代码块、段落与列表行
 */
function renderRichAnswer(answer: string, itemId: string): ReactNode {
  const segments = answer.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
      {segments.map((segment, segIdx) => {
        if (!segment.trim()) return null;

        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={`${itemId}-code-${segIdx}`}
              className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono text-xs leading-relaxed text-[var(--text)]"
            >
              <code>{inner.trim()}</code>
            </pre>
          );
        }

        const paragraphs = segment
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean);

        return paragraphs.map((paragraph, pIdx) => {
          const lines = paragraph
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);

          if (lines.length > 1) {
            return (
              <div key={`${itemId}-grp-${segIdx}-${pIdx}`} className="space-y-1.5">
                {lines.map((line, lIdx) => {
                  const isBullet = /^[-•]\s+/.test(line);
                  const content = isBullet ? line.replace(/^[-•]\s+/, '') : line;
                  return (
                    <p
                      key={`${itemId}-ln-${segIdx}-${pIdx}-${lIdx}`}
                      className={isBullet ? 'pl-3 relative' : undefined}
                    >
                      {isBullet && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 h-1 w-1 rounded-full bg-[var(--text-muted)]"
                        />
                      )}
                      {renderInlineText(content, `${itemId}-${segIdx}-${pIdx}-${lIdx}`)}
                    </p>
                  );
                })}
              </div>
            );
          }

          return (
            <p key={`${itemId}-p-${segIdx}-${pIdx}`}>
              {renderInlineText(paragraph, `${itemId}-p-${segIdx}-${pIdx}`)}
            </p>
          );
        });
      })}
    </div>
  );
}

export function InterviewBank({ items, noteTitleMap = {} }: InterviewBankProps) {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [onlyReview, setOnlyReview] = useState(false);
  const [query, setQuery] = useState('');
  const [masteryMap, setMasteryMap] = useState<Record<string, MasteryStatus>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    const syncFromStorage = () => {
      const delta = loadLocalDelta();
      setMasteryMap(delta.interviewMastery ?? {});
    };

    syncFromStorage();
    window.addEventListener(HUB_DELTA_UPDATED_EVENT, syncFromStorage);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(HUB_DELTA_UPDATED_EVENT, syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  useEffect(() => {
    const applyDeepLink = () => {
      const params = new URLSearchParams(window.location.search);
      const qParam = params.get('q');
      if (qParam !== null && qParam.trim()) {
        setQuery(qParam.trim());
      }

      const rawHash = window.location.hash.replace(/^#/, '').trim();
      if (!rawHash) return;

      const normalizedId = rawHash.replace(/^interview-/, '');
      const matched = items.find((item) => item.id === normalizedId || item.id === rawHash);
      if (!matched) return;

      setCategory('all');
      setOnlyReview(false);
      setExpandedIds((prev) => ({ ...prev, [matched.id]: true }));
      setHighlightedId(matched.id);

      window.requestAnimationFrame(() => {
        const el = document.getElementById(`interview-${matched.id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    };

    applyDeepLink();
    window.addEventListener('hashchange', applyDeepLink);
    return () => window.removeEventListener('hashchange', applyDeepLink);
  }, [items]);

  useEffect(() => {
    if (!highlightedId) return;
    const timer = window.setTimeout(() => setHighlightedId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightedId]);

  const getMastery = (id: string): MasteryStatus => masteryMap[id] ?? 'unknown';

  const handleSetMastery = (id: string, nextStatus: MasteryStatus) => {
    const delta = loadLocalDelta();
    const nextMastery = { ...delta.interviewMastery };

    if (nextStatus === 'unknown') {
      delete nextMastery[id];
    } else {
      nextMastery[id] = nextStatus;
    }

    saveLocalDelta({
      ...delta,
      interviewMastery: nextMastery,
    });
    setMasteryMap(nextMastery);
    dispatchHubDeltaUpdated();
    showToast(`已标记为「${MASTERY_META[nextStatus].label}」`, nextStatus === 'mastered' ? 'success' : 'default');
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const stats = useMemo(() => {
    let mastered = 0;
    let fuzzy = 0;
    let unknown = 0;
    for (const item of items) {
      const status = masteryMap[item.id] ?? 'unknown';
      if (status === 'mastered') mastered += 1;
      else if (status === 'fuzzy') fuzzy += 1;
      else unknown += 1;
    }
    const total = items.length;
    const percent = total > 0 ? Math.round((mastered / total) * 100) : 0;
    return { mastered, fuzzy, unknown, total, percent };
  }, [items, masteryMap]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: items.length,
      python: 0,
      llm: 0,
      agent: 0,
      'ai-engineering': 0,
    };
    for (const item of items) {
      counts[item.category] += 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'all' && item.category !== category) {
        return false;
      }
      if (onlyReview) {
        const status = masteryMap[item.id] ?? 'unknown';
        if (status === 'mastered') {
          return false;
        }
      }
      if (normalizedQuery) {
        const haystack = [
          item.question,
          ...item.keyPoints,
          item.answer,
          ...item.followUps,
          ...item.pitfalls,
          CATEGORY_LABEL_MAP[item.category],
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [items, category, onlyReview, query, masteryMap]);

  return (
    <div className="space-y-6">
      {/* Mastery Progress Banner */}
      <section className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-[var(--text-muted)]">自测掌握进度</div>
            <div className="mt-1 flex items-baseline gap-2.5">
              <span className="tabular-nums text-2xl font-semibold tracking-tight text-[var(--text)]">
                已秒答 {stats.mastered} / {stats.total}
              </span>
              <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
                ({stats.percent}%)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="tabular-nums rounded-full bg-[var(--status-success-bg)] px-2.5 py-1 font-medium text-[var(--status-success)]">
              秒答 {stats.mastered}
            </span>
            <span className="tabular-nums rounded-full bg-[var(--status-warning-bg)] px-2.5 py-1 font-medium text-[var(--status-warning)]">
              模糊 {stats.fuzzy}
            </span>
            <span className="tabular-nums rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">
              不会 {stats.unknown}
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={stats.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="面试题库已秒答进度"
          className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
        >
          <div
            style={{ width: `${stats.percent}%` }}
            className="h-full rounded-full bg-[var(--status-success)] transition-[width] duration-[220ms] [transition-timing-function:var(--ease-out)]"
          />
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="面试题分类筛选" className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(tab.key)}
                  className={`btn-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      active ? 'opacity-80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {categoryCounts[tab.key]}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={onlyReview}
            onClick={() => setOnlyReview((prev) => !prev)}
            className={`btn-press inline-flex items-center gap-2 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium ${
              onlyReview
                ? 'border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                onlyReview ? 'bg-[var(--status-warning)]' : 'bg-[var(--border-strong)]'
              }`}
            />
            <span>仅看待复习（不会/模糊）</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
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
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="实时搜索题目、关键词、得分点或追问（如 KV Cache、GIL、MCP、GRPO）..."
              aria-label="搜索面试题"
              className="w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="tabular-nums text-xs text-[var(--text-muted)]">
            当前显示 {filteredItems.length} / {items.length} 题
          </div>
        </div>
      </section>

      {/* Flashcard List */}
      {filteredItems.length === 0 ? (
        <div className="surface-card p-10 text-center">
          <p className="text-sm font-medium text-[var(--text)]">没有匹配当前筛选条件的题目</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            可尝试清空关键词、切换「全部」分类，或关闭「仅看待复习」开关。
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setOnlyReview(false);
              setQuery('');
            }}
            className="btn-press mt-4 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
          >
            重置全部筛选
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredItems.map((item) => {
            const mastery = getMastery(item.id);
            const isExpanded = Boolean(expandedIds[item.id]);
            const isHighlighted = highlightedId === item.id;

            return (
              <article
                key={item.id}
                id={`interview-${item.id}`}
                className={`surface-card p-5 ${
                  isHighlighted ? 'border-[var(--accent)] shadow-[var(--shadow-md)]' : ''
                }`}
              >
                {/* Collapsed / Header View */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[var(--text-secondary)]">
                        {CATEGORY_LABEL_MAP[item.category]}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          item.frequency === 'high'
                            ? 'bg-[var(--status-info-bg)] text-[var(--status-info)]'
                            : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]'
                        }`}
                      >
                        {item.frequency === 'high' ? '高频' : '中频'}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 ${MASTERY_META[mastery].badgeStyle}`}>
                        {MASTERY_META[mastery].label}
                      </span>
                      <span className="tabular-nums font-mono text-[11px] text-[var(--text-muted)]">
                        #{item.id}
                      </span>
                    </div>

                    <h2 className="text-base font-semibold leading-snug text-[var(--text)]">
                      {renderInlineText(item.question, `${item.id}-q`)}
                    </h2>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(item.id)}
                    className="btn-press inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
                  >
                    <span>{isExpanded ? '收起参考答案' : '展开参考答案与追问'}</span>
                    <svg
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 transition-transform duration-[160ms] [transition-timing-function:var(--ease-out)] ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </div>

                {/* Expanded Flashcard Details */}
                {isExpanded && (
                  <div className="animate-surface-enter mt-5 space-y-5 border-t border-[var(--border)] pt-5">
                    {/* 核心得分点 */}
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        核心得分点
                      </h3>
                      <ul className="mt-2.5 space-y-2 text-sm leading-relaxed text-[var(--text)]">
                        {item.keyPoints.map((point, idx) => (
                          <li key={`${item.id}-kp-${idx}`} className="flex items-start gap-2.5">
                            <span
                              aria-hidden="true"
                              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                            />
                            <span>{renderInlineText(point, `${item.id}-kp-${idx}`)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* 详细解析 */}
                    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-4">
                      <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        详细解析
                      </h3>
                      {renderRichAnswer(item.answer, item.id)}
                    </div>

                    {/* 连环追问 + 避坑指南 */}
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                        <h3 className="text-xs font-semibold text-[var(--text)]">面试官连环追问</h3>
                        <ol className="mt-2.5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.followUps.map((q, idx) => (
                            <li key={`${item.id}-fu-${idx}`} className="flex items-start gap-2">
                              <span className="tabular-nums font-semibold text-[var(--text-muted)]">
                                {idx + 1}.
                              </span>
                              <span>{renderInlineText(q, `${item.id}-fu-${idx}`)}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--status-danger-bg)]/45 p-4">
                        <h3 className="text-xs font-semibold text-[var(--status-danger)]">
                          常见避坑指南
                        </h3>
                        <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.pitfalls.map((pitfall, idx) => (
                            <li key={`${item.id}-pf-${idx}`} className="flex items-start gap-2">
                              <span
                                aria-hidden="true"
                                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-danger)]"
                              />
                              <span>{renderInlineText(pitfall, `${item.id}-pf-${idx}`)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* 关联知识花园笔记 */}
                    {item.relatedNotes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium text-[var(--text-muted)]">关联知识花园笔记：</span>
                        {item.relatedNotes.map((slug) => (
                          <a
                            key={slug}
                            href={`/garden/${slug}`}
                            className="btn-press inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[var(--text)] hover:border-[var(--border-strong)]"
                          >
                            <span>{noteTitleMap[slug] ?? slug}</span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">
                              →
                            </span>
                          </a>
                        ))}
                      </div>
                    )}

                    {/* 掌握度切换栏 */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                      <span className="text-xs text-[var(--text-muted)]">
                        自测掌握度（实时保存至本地增量，可在右上角数据同步导出）：
                      </span>
                      <div className="flex items-center gap-2">
                        {MASTERY_ORDER.map((status) => {
                          const isSelected = mastery === status;
                          return (
                            <button
                              key={status}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => handleSetMastery(item.id, status)}
                              className={`btn-press rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium ${
                                isSelected
                                  ? MASTERY_META[status].activeBtnStyle
                                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                              }`}
                            >
                              {MASTERY_META[status].label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default InterviewBank;
