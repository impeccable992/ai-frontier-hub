import { useEffect, useMemo, useState } from 'react';
import { loadLocalDelta, saveLocalDelta } from '../lib/storage';
import type { ActivityEntry, ActivityMode } from '../lib/types';
import { dispatchHubDeltaUpdated } from './SyncControl';
import { showToast } from './Toast';

export interface ActivityHeatmapProps {
  entries: ActivityEntry[];
  today?: Date;
}

const WEEKS = 16;
const DAYS_PER_WEEK = 7;
const TOTAL_DAYS = WEEKS * DAYS_PER_WEEK;

type IntensityLevel = 'none' | ActivityMode;

const MODE_LABELS: Record<ActivityMode, string> = {
  minimal: '15m 保底',
  standard: '120m 标准',
  deep: '180m+ 深度',
};

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalMidnight(date: Date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function parseLocalDateString(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day);
}

export function getDeterministicFallbackDate(entries: ActivityEntry[]): Date {
  let latest = '';
  for (const entry of entries) {
    if (entry.date > latest) {
      latest = entry.date;
    }
  }
  const parsed = latest ? parseLocalDateString(latest) : null;
  return parsed ?? new Date(2026, 11, 26);
}

function addLocalDays(base: Date, offsetDays: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
}

function resolveIntensity(entry?: ActivityEntry): IntensityLevel {
  if (!entry || entry.minutes <= 0) {
    return 'none';
  }
  if (entry.mode === 'deep' || entry.mode === 'standard' || entry.mode === 'minimal') {
    return entry.mode;
  }
  if (entry.minutes >= 180) return 'deep';
  if (entry.minutes >= 60) return 'standard';
  return 'minimal';
}

function getCellClassName(level: IntensityLevel, isToday: boolean): string {
  const ring = isToday
    ? 'ring-1 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface)]'
    : '';

  switch (level) {
    case 'deep':
      return `bg-[var(--heat-3)] border-[var(--heat-3-border)] ${ring}`;
    case 'standard':
      return `bg-[var(--heat-2)] border-[var(--heat-2-border)] ${ring}`;
    case 'minimal':
      return `bg-[var(--heat-1)] border-[var(--heat-1-border)] ${ring}`;
    default:
      return `bg-[var(--heat-0)] border-[var(--heat-0-border)] ${ring}`;
  }
}

export function computeStreak(entries: ActivityEntry[], today: Date = new Date()): number {
  const activeDates = new Set(
    entries.filter((entry) => entry.minutes > 0).map((entry) => entry.date)
  );

  const todayStr = getLocalDateString(today);
  const yesterdayStr = getLocalDateString(addLocalDays(today, -1));

  let cursorOffset = 0;
  if (activeDates.has(todayStr)) {
    cursorOffset = 0;
  } else if (activeDates.has(yesterdayStr)) {
    cursorOffset = -1;
  } else {
    return 0;
  }

  let streak = 0;
  while (true) {
    const key = getLocalDateString(addLocalDays(today, cursorOffset));
    if (!activeDates.has(key)) {
      break;
    }
    streak += 1;
    cursorOffset -= 1;
  }

  return streak;
}

interface DayCell {
  dateStr: string;
  month: number;
  day: number;
  entry?: ActivityEntry;
  level: IntensityLevel;
  isToday: boolean;
}

export function ActivityHeatmap({ entries, today }: ActivityHeatmapProps) {
  const [internalToday, setInternalToday] = useState<Date>(() =>
    today ? getLocalMidnight(today) : getDeterministicFallbackDate(entries)
  );

  useEffect(() => {
    if (!today) {
      setInternalToday(getLocalMidnight());
    }
  }, [today]);

  const todayDate = useMemo(
    () => (today ? getLocalMidnight(today) : internalToday),
    [today, internalToday]
  );

  const todayStr = useMemo(() => getLocalDateString(todayDate), [todayDate]);

  const entryMap = useMemo(() => {
    const map = new Map<string, ActivityEntry>();
    for (const item of entries) {
      map.set(item.date, item);
    }
    return map;
  }, [entries]);

  const { columns, activeDaysCount, totalMinutesInWindow, monthMarkers } = useMemo(() => {
    const cols: DayCell[][] = [];
    let activeCount = 0;
    let minutesSum = 0;
    const markers: { colIndex: number; label: string }[] = [];
    let lastMonth = -1;

    for (let w = 0; w < WEEKS; w += 1) {
      const col: DayCell[] = [];
      for (let d = 0; d < DAYS_PER_WEEK; d += 1) {
        const index = w * DAYS_PER_WEEK + d;
        const offsetFromToday = index - (TOTAL_DAYS - 1);
        const cellDate = addLocalDays(todayDate, offsetFromToday);
        const dateStr = getLocalDateString(cellDate);
        const entry = entryMap.get(dateStr);
        const level = resolveIntensity(entry);

        if (level !== 'none' && entry) {
          activeCount += 1;
          minutesSum += entry.minutes;
        }

        if (d === 0) {
          const monthNum = cellDate.getMonth() + 1;
          if (monthNum !== lastMonth) {
            markers.push({ colIndex: w, label: `${monthNum}月` });
            lastMonth = monthNum;
          }
        }

        col.push({
          dateStr,
          month: cellDate.getMonth() + 1,
          day: cellDate.getDate(),
          entry,
          level,
          isToday: dateStr === todayStr,
        });
      }
      cols.push(col);
    }

    return {
      columns: cols,
      activeDaysCount: activeCount,
      totalMinutesInWindow: minutesSum,
      monthMarkers: markers,
    };
  }, [entryMap, todayDate, todayStr]);

  const streakDays = useMemo(() => computeStreak(entries, todayDate), [entries, todayDate]);
  const todayEntry = entryMap.get(todayStr);

  const handleCheckIn = (mode: 'minimal' | 'standard') => {
    const liveTodayStr = getLocalDateString();
    const minutes = mode === 'minimal' ? 15 : 120;
    const note =
      mode === 'minimal'
        ? '完成今日 15 分钟保底学习打卡。'
        : '完成今日 2 小时标准深度学习打卡。';

    const nextEntry: ActivityEntry = {
      date: liveTodayStr,
      minutes,
      mode,
      note,
    };

    const delta = loadLocalDelta();
    const filtered = delta.activity.filter((item) => item.date !== liveTodayStr);
    const nextDelta = {
      ...delta,
      activity: [...filtered, nextEntry],
    };

    saveLocalDelta(nextDelta);
    dispatchHubDeltaUpdated();

    if (mode === 'minimal') {
      showToast('已完成今日保底打卡，热力图已点亮！', 'success');
    } else {
      showToast('已完成今日 2 小时标准打卡，热力图已点亮！', 'success');
    }
  };

  return (
    <section className="surface-card p-5" aria-label="16 周学习热力图与每日打卡">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text)]">近 16 周学习热力图</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            持续点亮每日节奏：工作再忙也要用 15 分钟保底不断链
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text)]">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                streakDays > 0 ? 'bg-[var(--status-success)]' : 'bg-[var(--text-muted)]'
              }`}
            />
            连续学习 {streakDays} 天
          </span>
        </div>
      </div>

      {/* 16-week summary stats */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <div className="tabular-nums flex items-center gap-3">
          <span>
            16 周累计活跃 <strong className="font-semibold text-[var(--text)]">{activeDaysCount}</strong> / {TOTAL_DAYS} 天
          </span>
          <span className="text-[var(--border-strong)]">·</span>
          <span>
            累计投入 <strong className="font-semibold text-[var(--text)]">{(totalMinutesInWindow / 60).toFixed(1)}</strong> 小时
          </span>
        </div>

        {todayEntry && (
          <span className="tabular-nums rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-success)]">
            今日已打卡 · {todayEntry.minutes} 分钟
          </span>
        )}
      </div>

      {/* 16-week x 7-day heatmap grid */}
      <div className="mt-4 overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          {/* Month markers */}
          <div className="mb-1.5 grid grid-cols-16 gap-1 text-[10px] text-[var(--text-muted)]">
            {Array.from({ length: WEEKS }).map((_, colIdx) => {
              const marker = monthMarkers.find((m) => m.colIndex === colIdx);
              return (
                <div key={`m-${colIdx}`} className="tabular-nums h-3.5 truncate">
                  {marker ? marker.label : ''}
                </div>
              );
            })}
          </div>

          <div
            role="grid"
            aria-label="16 周每日学习打卡热力图"
            className="grid grid-cols-16 gap-1"
          >
            {columns.map((week, wIdx) => (
              <div key={`w-${wIdx}`} role="row" className="grid grid-rows-7 gap-1">
                {week.map((cell) => {
                  const tooltip = cell.entry
                    ? `${cell.dateStr} · ${cell.entry.minutes} 分钟（${MODE_LABELS[cell.entry.mode]}）${
                        cell.entry.note ? ` · ${cell.entry.note}` : ''
                      }`
                    : `${cell.dateStr} · 未打卡`;

                  return (
                    <div
                      key={cell.dateStr}
                      role="gridcell"
                      title={tooltip}
                      aria-label={tooltip}
                      className={`aspect-square w-full min-w-[12px] rounded-[3px] border transition-[background-color,border-color] duration-[140ms] [transition-timing-function:var(--ease-out)] ${getCellClassName(
                        cell.level,
                        cell.isToday
                      )}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <span className="tabular-nums">今日（本地）：{todayStr}</span>
        <div className="flex items-center gap-2">
          <span>低</span>
          <span
            title="未打卡"
            className="h-3 w-3 rounded-[2px] border border-[var(--heat-0-border)] bg-[var(--heat-0)]"
          />
          <span
            title="15m 保底"
            className="h-3 w-3 rounded-[2px] border border-[var(--heat-1-border)] bg-[var(--heat-1)]"
          />
          <span
            title="120m 标准"
            className="h-3 w-3 rounded-[2px] border border-[var(--heat-2-border)] bg-[var(--heat-2)]"
          />
          <span
            title="180m+ 深度"
            className="h-3 w-3 rounded-[2px] border border-[var(--heat-3-border)] bg-[var(--heat-3)]"
          />
          <span>高</span>
        </div>
      </div>

      {/* Tactile Daily Check-In Controls */}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => handleCheckIn('minimal')}
          className="btn-press inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full border border-[var(--heat-2-border)] bg-[var(--heat-2)]"
          />
          <span>今日 15 分钟保底打卡</span>
        </button>

        <button
          type="button"
          onClick={() => handleCheckIn('standard')}
          className="btn-press inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-foreground)]"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full border border-[var(--heat-3-border)] bg-[var(--heat-3)]"
          />
          <span>今日 2 小时标准打卡</span>
        </button>
      </div>
    </section>
  );
}

export default ActivityHeatmap;
