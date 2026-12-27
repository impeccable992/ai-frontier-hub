import { useEffect, useMemo, useState } from 'react';
import { computeDimensionScores, findWeakestDimension } from '../lib/scoring';
import {
  createEmptyLocalDelta,
  loadLocalDelta,
  mergeActivity,
  mergeRecords,
  mergeSkills,
} from '../lib/storage';
import {
  DIMENSION_KEYS,
  DIMENSION_LABELS,
  type ActivityEntry,
  type Challenge,
  type LocalDeltaState,
  type ProfileData,
  type SkillNode,
} from '../lib/types';
import {
  ActivityHeatmap,
  computeStreak,
  getDeterministicFallbackDate,
  getLocalDateString,
  getLocalMidnight,
} from './ActivityHeatmap';
import { RadarChart } from './RadarChart';
import { HUB_DELTA_UPDATED_EVENT } from './SyncControl';

export interface DashboardWidgetsProps {
  profile: ProfileData;
  activity: ActivityEntry[];
  skills: SkillNode[];
  challenges: Challenge[];
}

export function DashboardWidgets({
  profile,
  activity,
  skills,
  challenges,
}: DashboardWidgetsProps) {
  const [delta, setDelta] = useState<LocalDeltaState>(() => createEmptyLocalDelta());
  const [todayDate, setTodayDate] = useState<Date>(() => getDeterministicFallbackDate(activity));

  useEffect(() => {
    setTodayDate(getLocalMidnight());
    const sync = () => setDelta(loadLocalDelta());
    sync();

    window.addEventListener(HUB_DELTA_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(HUB_DELTA_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const mergedRecords = useMemo(
    () => mergeRecords(profile.records, delta.evalRecords),
    [profile.records, delta.evalRecords]
  );

  const mergedActivity = useMemo(
    () => mergeActivity(activity, delta.activity),
    [activity, delta.activity]
  );

  const mergedSkills = useMemo(
    () => mergeSkills(skills, delta.skillOverrides),
    [skills, delta.skillOverrides]
  );

  const scores = useMemo(
    () => computeDimensionScores(profile.baseline, mergedRecords),
    [profile.baseline, mergedRecords]
  );

  const weakestDim = useMemo(() => findWeakestDimension(scores), [scores]);

  const avgScore = useMemo(() => {
    const sum = DIMENSION_KEYS.reduce((acc, key) => acc + scores[key], 0);
    return sum / DIMENSION_KEYS.length;
  }, [scores]);

  const baselineAvg = useMemo(() => {
    const sum = DIMENSION_KEYS.reduce((acc, key) => acc + profile.baseline[key], 0);
    return sum / DIMENSION_KEYS.length;
  }, [profile.baseline]);

  const streakDays = useMemo(
    () => computeStreak(mergedActivity, todayDate),
    [mergedActivity, todayDate]
  );
  const todayCheckedIn = useMemo(() => {
    const todayStr = getLocalDateString(todayDate);
    return mergedActivity.some((entry) => entry.date === todayStr && entry.minutes > 0);
  }, [mergedActivity, todayDate]);

  const masteredSkillsCount = useMemo(
    () => mergedSkills.filter((node) => node.status === 'mastered').length,
    [mergedSkills]
  );

  const learningSkillsCount = useMemo(
    () => mergedSkills.filter((node) => node.status === 'learning').length,
    [mergedSkills]
  );

  const completedChallengeIds = useMemo(
    () => new Set(mergedRecords.map((record) => record.challengeId)),
    [mergedRecords]
  );

  const recommendedChallenge = useMemo(() => {
    const matching = challenges.filter((item) => item.dimension === weakestDim);
    const uncompleted = matching.find((item) => !completedChallengeIds.has(item.id));
    if (uncompleted) return uncompleted;
    if (matching.length > 0) return matching[0];
    return challenges[0] ?? null;
  }, [challenges, weakestDim, completedChallengeIds]);

  const avgDiff = Math.round((avgScore - baselineAvg) * 100) / 100;

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card px-4 py-3.5">
          <div className="text-xs text-[var(--text-muted)]">综合能力均值</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-[var(--text)]">
              {avgScore.toFixed(2)}
            </span>
            <span className="tabular-nums text-xs text-[var(--text-muted)]">/ 5.0</span>
          </div>
          <div className="mt-1 tabular-nums text-[11px] text-[var(--text-secondary)]">
            {avgDiff > 0
              ? `较初始基线 +${avgDiff.toFixed(2)}`
              : avgDiff < 0
                ? `较初始基线 ${avgDiff.toFixed(2)}`
                : `初始基线 ${baselineAvg.toFixed(2)}`}
          </div>
        </div>

        <div className="surface-card px-4 py-3.5">
          <div className="text-xs text-[var(--text-muted)]">当前连续打卡</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-[var(--text)]">
              {streakDays}
            </span>
            <span className="text-xs text-[var(--text-muted)]">天</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {todayCheckedIn ? '今日已完成打卡' : '今日尚未打卡，建议 15 分钟保底'}
          </div>
        </div>

        <div className="surface-card px-4 py-3.5">
          <div className="text-xs text-[var(--text-muted)]">技能树掌握进度</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-[var(--text)]">
              {masteredSkillsCount}
            </span>
            <span className="tabular-nums text-xs text-[var(--text-muted)]">
              / {mergedSkills.length}
            </span>
          </div>
          <div className="mt-1 tabular-nums text-[11px] text-[var(--text-secondary)]">
            进行中 {learningSkillsCount} 项 · 掌握率{' '}
            {mergedSkills.length > 0
              ? Math.round((masteredSkillsCount / mergedSkills.length) * 100)
              : 0}
            %
          </div>
        </div>

        <div className="surface-card px-4 py-3.5">
          <div className="text-xs text-[var(--text-muted)]">已完成实战评测</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-[var(--text)]">
              {mergedRecords.length}
            </span>
            <span className="text-xs text-[var(--text-muted)]">次</span>
          </div>
          <div className="mt-1 tabular-nums text-[11px] text-[var(--text-secondary)]">
            已覆盖 {completedChallengeIds.size} / {challenges.length} 道实战题
          </div>
        </div>
      </div>

      {/* Main 2-Column Bento Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left Column: 4D Radar + Weakest-Dimension Diagnosis & Next Challenge */}
        <div className="flex flex-col gap-5">
          <RadarChart baseline={profile.baseline} scores={scores} weakest={weakestDim} />

          <section
            className="surface-card flex flex-1 flex-col justify-between p-5"
            aria-label="当前短板诊断与推荐评测"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  当前短板诊断 & 推荐下一道评测
                </h2>
                <span className="tabular-nums rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--status-warning)]">
                  短板：{DIMENSION_LABELS[weakestDim]}（{scores[weakestDim].toFixed(2)}）
                </span>
              </div>

              {recommendedChallenge ? (
                <div className="mt-3.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="tabular-nums rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-medium text-[var(--text)]">
                      L{recommendedChallenge.difficulty} 难度
                    </span>
                    <span className="tabular-nums">
                      预计 {recommendedChallenge.estimatedMinutes} 分钟
                    </span>
                    {completedChallengeIds.has(recommendedChallenge.id) && (
                      <span className="rounded bg-[var(--status-success-bg)] px-1.5 py-0.5 text-[var(--status-success)]">
                        已做过 · 可二刷提分
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 text-sm font-semibold leading-snug text-[var(--text)]">
                    {recommendedChallenge.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {recommendedChallenge.scenario}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  暂无可推荐的评测题目，请前往实战评测库查看全部题单。
                </p>
              )}
            </div>

            {recommendedChallenge && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[var(--text-muted)]">
                  完成作答并导入 AI 评分后，雷达图将自动重新加权
                </span>
                <a
                  href={`/eval/${recommendedChallenge.id}`}
                  className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)]"
                >
                  立即开始这道评测
                  <span aria-hidden="true">→</span>
                </a>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: 16-Week Heatmap + Quick Action Workbench */}
        <div className="flex flex-col gap-5">
          <ActivityHeatmap entries={mergedActivity} today={todayDate} />

          <section className="surface-card flex-1 p-5" aria-label="快捷工作流入口">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text)]">高频行动入口</h2>
              <span className="text-xs text-[var(--text-muted)]">围绕每日 2 小时闭环</span>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-2.5">
              <a
                href="/eval"
                className="hover-lift btn-press flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)]">做一道架构题</div>
                  <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                    进入实战评测库，按结构化 Prompt 作答并导出严苛 Rubric
                  </div>
                </div>
                <span aria-hidden="true" className="shrink-0 text-sm text-[var(--text-secondary)]">
                  →
                </span>
              </a>

              <a
                href="/interview"
                className="hover-lift btn-press flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)]">刷面试八股</div>
                  <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                    聚焦 Python / Agent / LLM 高频原理、追问与工程踩坑点
                  </div>
                </div>
                <span aria-hidden="true" className="shrink-0 text-sm text-[var(--text-secondary)]">
                  →
                </span>
              </a>

              <a
                href="/garden"
                className="hover-lift btn-press flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)]">查看嗅探收件箱</div>
                  <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                    浏览中美一线实验室最新更新，将高价值情报升格为知识笔记
                  </div>
                </div>
                <span aria-hidden="true" className="shrink-0 text-sm text-[var(--text-secondary)]">
                  →
                </span>
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default DashboardWidgets;
