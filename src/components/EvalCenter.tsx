import { useEffect, useMemo, useState } from 'react';
import { computeDimensionScores, findWeakestDimension } from '../lib/scoring';
import {
  createEmptyLocalDelta,
  loadLocalDelta,
  mergePredictions,
  mergeRecords,
  saveLocalDelta,
} from '../lib/storage';
import {
  DIMENSION_KEYS,
  type Challenge,
  type DimensionKey,
  type EvalRecord,
  type LocalDeltaState,
  type Prediction,
  type ProfileData,
} from '../lib/types';
import { dispatchHubDeltaUpdated, HUB_DELTA_UPDATED_EVENT } from './SyncControl';
import { showToast } from './Toast';

export interface EvalCenterProps {
  challenges: Challenge[];
  profile: ProfileData;
  predictions: Prediction[];
}

type EvalTab = 'challenges' | 'predictions';
type StatusFilter = 'all' | 'unattempted' | 'graded';

const SHORT_DIMENSION_LABELS: Record<DimensionKey, string> = {
  coding: '核心编码',
  architecture: '系统架构',
  domain: '专题深度',
  frontier: '前沿判断',
};

function getLocalDateIso(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function EvalCenter({ challenges, profile, predictions }: EvalCenterProps) {
  const [delta, setDelta] = useState<LocalDeltaState>(() => createEmptyLocalDelta());
  const [activeTab, setActiveTab] = useState<EvalTab>('challenges');
  const [dimensionFilter, setDimensionFilter] = useState<'all' | DimensionKey>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // New prediction inline form state
  const [showNewForm, setShowNewForm] = useState(false);
  const [topic, setTopic] = useState('');
  const [labsInput, setLabsInput] = useState('');
  const [claim, setClaim] = useState('');
  const [confidence, setConfidence] = useState(65);
  const [reviewDate, setReviewDate] = useState('');
  const [formError, setFormError] = useState('');

  // Inline prediction review state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [outcomeInput, setOutcomeInput] = useState('');
  const [calibrationInput, setCalibrationInput] = useState('3.5');
  const [reviewError, setReviewError] = useState('');

  useEffect(() => {
    setReviewDate((prev) => prev || getLocalDateIso(90));

    if (window.location.hash === '#predictions') {
      setActiveTab('predictions');
    }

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

  const mergedPredictions = useMemo(
    () => mergePredictions(predictions, delta.predictions),
    [predictions, delta.predictions]
  );

  const scores = useMemo(
    () => computeDimensionScores(profile.baseline, mergedRecords),
    [profile.baseline, mergedRecords]
  );

  const weakestDim = useMemo(() => findWeakestDimension(scores), [scores]);

  const latestRecordByChallenge = useMemo(() => {
    const map = new Map<string, EvalRecord>();
    for (const record of mergedRecords) {
      if (!map.has(record.challengeId)) {
        map.set(record.challengeId, record);
      }
    }
    return map;
  }, [mergedRecords]);

  const completedCount = useMemo(
    () => challenges.filter((item) => latestRecordByChallenge.has(item.id)).length,
    [challenges, latestRecordByChallenge]
  );

  const filteredChallenges = useMemo(() => {
    return challenges.filter((item) => {
      if (dimensionFilter !== 'all' && item.dimension !== dimensionFilter) {
        return false;
      }
      const isGraded = latestRecordByChallenge.has(item.id);
      if (statusFilter === 'graded' && !isGraded) {
        return false;
      }
      if (statusFilter === 'unattempted' && isGraded) {
        return false;
      }
      return true;
    });
  }, [challenges, dimensionFilter, statusFilter, latestRecordByChallenge]);

  const openPredictionsCount = useMemo(
    () => mergedPredictions.filter((p) => p.status === 'open').length,
    [mergedPredictions]
  );

  const reviewedPredictionsCount = useMemo(
    () => mergedPredictions.filter((p) => p.status === 'reviewed').length,
    [mergedPredictions]
  );

  const handleCreatePrediction = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTopic = topic.trim();
    const trimmedClaim = claim.trim();
    const trimmedReviewDate = reviewDate.trim();

    if (!trimmedTopic) {
      setFormError('请填写预测主题。');
      return;
    }
    if (!trimmedClaim) {
      setFormError('请填写具体且可证伪的预测断言。');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedReviewDate)) {
      setFormError('请选择有效的到期复盘日期（YYYY-MM-DD）。');
      return;
    }

    const labs = labsInput
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const todayStr = getLocalDateIso(0);
    const newPrediction: Prediction = {
      id: `pred-${todayStr}-${Date.now().toString(36).slice(-4)}`,
      date: todayStr,
      topic: trimmedTopic,
      labs,
      claim: trimmedClaim,
      confidence: Math.min(100, Math.max(0, Math.round(confidence))),
      reviewDate: trimmedReviewDate,
      status: 'open',
    };

    const currentDelta = loadLocalDelta();
    const nextDelta: LocalDeltaState = {
      ...currentDelta,
      predictions: [
        newPrediction,
        ...currentDelta.predictions.filter((p) => p.id !== newPrediction.id),
      ],
    };

    saveLocalDelta(nextDelta);
    dispatchHubDeltaUpdated();

    setTopic('');
    setLabsInput('');
    setClaim('');
    setConfidence(65);
    setReviewDate(getLocalDateIso(90));
    setFormError('');
    setShowNewForm(false);
    showToast('前沿预测已记录并保存至本地增量', 'success');
  };

  const handleStartReview = (prediction: Prediction) => {
    setReviewingId(prediction.id);
    setOutcomeInput(prediction.outcome ?? '');
    setCalibrationInput(
      prediction.calibrationScore !== undefined ? String(prediction.calibrationScore) : '3.5'
    );
    setReviewError('');
  };

  const handleSaveReview = (prediction: Prediction) => {
    const trimmedOutcome = outcomeInput.trim();
    const parsedScore = Number(calibrationInput);

    if (!trimmedOutcome) {
      setReviewError('请填写到期复盘的事实结论与偏差分析。');
      return;
    }
    if (!Number.isFinite(parsedScore) || parsedScore < 1.0 || parsedScore > 5.0) {
      setReviewError('校准评分必须是 1.0 到 5.0 之间的有效数字。');
      return;
    }

    const updated: Prediction = {
      ...prediction,
      status: 'reviewed',
      outcome: trimmedOutcome,
      calibrationScore: Math.round(parsedScore * 10) / 10,
    };

    const currentDelta = loadLocalDelta();
    const nextDelta: LocalDeltaState = {
      ...currentDelta,
      predictions: [
        updated,
        ...currentDelta.predictions.filter((p) => p.id !== updated.id),
      ],
    };

    saveLocalDelta(nextDelta);
    dispatchHubDeltaUpdated();

    setReviewingId(null);
    setOutcomeInput('');
    setReviewError('');
    showToast('预测复盘与校准评分已保存', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Crisp Tab Switcher */}
      <div
        role="tablist"
        aria-label="实战评测与前沿预测切换"
        className="inline-flex rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'challenges'}
          onClick={() => setActiveTab('challenges')}
          className={`btn-press inline-flex items-center gap-2 rounded-[var(--radius-sm)] px-3.5 py-1.5 text-xs font-medium ${
            activeTab === 'challenges'
              ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-xs)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
          }`}
        >
          <span>实战评测题库</span>
          <span className="tabular-nums rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
            {challenges.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'predictions'}
          onClick={() => setActiveTab('predictions')}
          className={`btn-press inline-flex items-center gap-2 rounded-[var(--radius-sm)] px-3.5 py-1.5 text-xs font-medium ${
            activeTab === 'predictions'
              ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-xs)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text)]'
          }`}
        >
          <span>前沿预测回溯日志</span>
          <span className="tabular-nums rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
            {mergedPredictions.length}
          </span>
        </button>
      </div>

      {activeTab === 'challenges' ? (
        <div className="space-y-5">
          {/* 4-Dimension Summary Bar */}
          <section className="surface-card p-5 space-y-4" aria-label="四维能力与完成度概览">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text)]">四维能力实时基线</h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  完成白盒实战并导入 AI 严苛评分 JSON 后，对应维度分数会自动加权更新
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs">
                <span className="text-[var(--text-secondary)]">题库完成度</span>
                <span className="tabular-nums font-semibold text-[var(--text)]">
                  {completedCount} / {challenges.length}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {DIMENSION_KEYS.map((dim) => {
                const score = scores[dim];
                const isWeakest = dim === weakestDim;
                const percent = Math.min(100, Math.max(0, (score / 5) * 100));

                return (
                  <div
                    key={dim}
                    className={`rounded-[var(--radius-md)] border p-3.5 ${
                      isWeakest
                        ? 'border-[var(--status-warning)] bg-[var(--status-warning-bg)]'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text)]">
                        {SHORT_DIMENSION_LABELS[dim]}
                      </span>
                      {isWeakest && (
                        <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
                          当前短板
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="tabular-nums text-lg font-semibold text-[var(--text)]">
                        {score.toFixed(2)}
                      </span>
                      <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                        / 5.00
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                      <div
                        className="h-full rounded-full transition-[width] duration-[220ms] [transition-timing-function:var(--ease-out)]"
                        style={{
                          width: `${percent}%`,
                          backgroundColor: isWeakest ? 'var(--status-warning)' : 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按维度筛选">
              <button
                type="button"
                onClick={() => setDimensionFilter('all')}
                className={`btn-press rounded-full border px-3 py-1 text-xs font-medium ${
                  dimensionFilter === 'all'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                }`}
              >
                全部
              </button>
              {DIMENSION_KEYS.map((dim) => (
                <button
                  key={dim}
                  type="button"
                  onClick={() => setDimensionFilter(dim)}
                  className={`btn-press rounded-full border px-3 py-1 text-xs font-medium ${
                    dimensionFilter === dim
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                  }`}
                >
                  {SHORT_DIMENSION_LABELS[dim]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="按评测状态筛选">
              {(
                [
                  { key: 'all', label: '全部' },
                  { key: 'unattempted', label: '未作答' },
                  { key: 'graded', label: '已评测' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatusFilter(item.key)}
                  className={`btn-press rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium ${
                    statusFilter === item.key
                      ? 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Challenge Cards Grid */}
          {filteredChallenges.length === 0 ? (
            <div className="surface-card p-8 text-center">
              <p className="text-sm font-medium text-[var(--text)]">当前筛选条件下暂无实战题目</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                切换维度或状态筛选条件即可查看完整题库。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredChallenges.map((challenge) => {
                const latest = latestRecordByChallenge.get(challenge.id);
                return (
                  <article
                    key={challenge.id}
                    className="surface-card hover-lift flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--text)]">
                            {SHORT_DIMENSION_LABELS[challenge.dimension]}
                          </span>
                          <span className="tabular-nums rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                            L{challenge.difficulty}
                          </span>
                          <span className="tabular-nums text-[var(--text-muted)]">
                            约 {challenge.estimatedMinutes} 分钟
                          </span>
                        </div>

                        {latest ? (
                          <span className="tabular-nums rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-success)]">
                            最新 {latest.overallScore.toFixed(1)} 分
                          </span>
                        ) : (
                          <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
                            未作答
                          </span>
                        )}
                      </div>

                      <h3 className="mt-3 text-base font-semibold leading-snug text-[var(--text)]">
                        {challenge.title}
                      </h3>

                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {challenge.scenario}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3.5">
                      <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                        {challenge.prompts.length} 节作答 · {challenge.rubric.length} 项 Rubric
                        {latest ? ` · 上次评测 ${latest.date}` : ''}
                      </div>

                      <a
                        href={`/eval/${challenge.id}`}
                        className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)]"
                      >
                        <span>{latest ? '继续打磨 / 查看报告' : '进入评测工作台'}</span>
                        <span aria-hidden="true">→</span>
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Tab 2: Predictions Log */
        <div className="space-y-5">
          <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                可证伪前沿判断与校准日志
              </h2>
              <p className="mt-0.5 tabular-nums text-xs text-[var(--text-muted)]">
                共 {mergedPredictions.length} 条记录 · 进行中 {openPredictionsCount} 条 · 已复盘{' '}
                {reviewedPredictionsCount} 条
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowNewForm((prev) => !prev);
                setFormError('');
              }}
              className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)]"
            >
              <span>{showNewForm ? '收起表单' : '+ 新增前沿预测'}</span>
            </button>
          </div>

          {showNewForm && (
            <form
              onSubmit={handleCreatePrediction}
              className="surface-card animate-surface-enter space-y-4 p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">新增前沿预测</h3>
                <span className="text-[11px] text-[var(--text-muted)]">
                  记录带置信度与到期日的具体判断，便于未来校准直觉
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text)]">预测主题 *</span>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="例如：开源推理模型在长程代码修复上的拐点"
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text)]">
                    涉及实验室（逗号分隔）
                  </span>
                  <input
                    type="text"
                    value={labsInput}
                    onChange={(e) => setLabsInput(e.target.value)}
                    placeholder="例如：DeepSeek, Qwen, Anthropic, OpenAI"
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--text)]">可证伪断言内容 *</span>
                <textarea
                  rows={3}
                  value={claim}
                  onChange={(e) => setClaim(e.target.value)}
                  placeholder="明确写出时间边界、量化指标与可验证的判定标准..."
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text)]">初始置信度</span>
                    <span className="tabular-nums font-semibold text-[var(--text)]">
                      {confidence}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={confidence}
                    onChange={(e) => setConfidence(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text)]">目标复盘日期 *</span>
                  <input
                    type="date"
                    value={reviewDate}
                    onChange={(e) => setReviewDate(e.target.value)}
                    className="tabular-nums w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                </label>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
                >
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewForm(false);
                    setFormError('');
                  }}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="btn-press rounded-[var(--radius-sm)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)]"
                >
                  保存预测
                </button>
              </div>
            </form>
          )}

          {/* Predictions List */}
          <div className="space-y-4">
            {mergedPredictions.map((pred) => {
              const isReviewing = reviewingId === pred.id;
              return (
                <article key={pred.id} className="surface-card p-5 space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--text)]">{pred.topic}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            pred.status === 'reviewed'
                              ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                              : 'bg-[var(--status-info-bg)] text-[var(--status-info)]'
                          }`}
                        >
                          {pred.status === 'reviewed' ? '已复盘' : '进行中'}
                        </span>
                      </div>
                      <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                        记录日期：{pred.date} · 目标复盘日：{pred.reviewDate}
                      </div>
                    </div>

                    {pred.status === 'open' && !isReviewing && (
                      <button
                        type="button"
                        onClick={() => handleStartReview(pred)}
                        className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
                      >
                        到期复盘打分
                      </button>
                    )}
                  </div>

                  {pred.labs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pred.labs.map((lab) => (
                        <span
                          key={lab}
                          className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                        >
                          {lab}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {pred.claim}
                  </p>

                  {/* Confidence Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-muted)]">预测置信度</span>
                      <span className="tabular-nums font-semibold text-[var(--text)]">
                        {pred.confidence}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-[220ms] [transition-timing-function:var(--ease-out)]"
                        style={{ width: `${Math.min(100, Math.max(0, pred.confidence))}%` }}
                      />
                    </div>
                  </div>

                  {/* Reviewed Outcome */}
                  {pred.status === 'reviewed' && (
                    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--text)]">复盘结论</span>
                        {pred.calibrationScore !== undefined && (
                          <span className="tabular-nums rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-success)]">
                            校准评分 {pred.calibrationScore.toFixed(1)} / 5.0
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {pred.outcome}
                      </p>
                    </div>
                  )}

                  {/* Inline Review Editor */}
                  {isReviewing && (
                    <div className="animate-surface-enter rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-4 space-y-3">
                      <div className="text-xs font-semibold text-[var(--text)]">到期复盘打分</div>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                          实际结果与偏差归因 *
                        </span>
                        <textarea
                          rows={3}
                          value={outcomeInput}
                          onChange={(e) => setOutcomeInput(e.target.value)}
                          placeholder="对照真实发生的行业事实，说明判断命中或偏离的关键原因..."
                          className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                        />
                      </label>

                      <label className="block space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[var(--text-secondary)]">
                            校准评分（1.0 - 5.0）*
                          </span>
                          <span className="tabular-nums font-semibold text-[var(--text)]">
                            {calibrationInput} / 5.0
                          </span>
                        </div>
                        <input
                          type="number"
                          min={1.0}
                          max={5.0}
                          step={0.1}
                          value={calibrationInput}
                          onChange={(e) => setCalibrationInput(e.target.value)}
                          className="tabular-nums w-32 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text)] focus:border-[var(--border-strong)] focus:outline-none"
                        />
                      </label>

                      {reviewError && (
                        <div
                          role="alert"
                          className="rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-1.5 text-xs text-[var(--status-danger)]"
                        >
                          {reviewError}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingId(null);
                            setReviewError('');
                          }}
                          className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveReview(pred)}
                          className="btn-press rounded-[var(--radius-sm)] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)]"
                        >
                          保存复盘评分
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default EvalCenter;
