import { useEffect, useMemo, useState } from 'react';
import { buildRubricPrompt, parseAndValidateAiGradingJson } from '../lib/scoring';
import {
  createEmptyLocalDelta,
  loadLocalDelta,
  mergeRecords,
  saveLocalDelta,
} from '../lib/storage';
import {
  DIMENSION_LABELS,
  type Challenge,
  type EvalRecord,
  type LocalDeltaState,
} from '../lib/types';
import { dispatchHubDeltaUpdated, HUB_DELTA_UPDATED_EVENT } from './SyncControl';
import { showToast } from './Toast';

export interface EvalWorkbenchProps {
  challenge: Challenge;
  archivedRecords: EvalRecord[];
}

function getDraftStorageKey(challengeId: string): string {
  return `ai-frontier-hub:draft:${challengeId}`;
}

export function EvalWorkbench({ challenge, archivedRecords }: EvalWorkbenchProps) {
  const [delta, setDelta] = useState<LocalDeltaState>(() => createEmptyLocalDelta());
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [draftSaved, setDraftSaved] = useState(false);

  // Prompt preview state
  const [generatedPrompt, setGeneratedPrompt] = useState<string>('');
  const [showPromptPreview, setShowPromptPreview] = useState(false);

  // JSON importer state
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [importError, setImportError] = useState('');

  useEffect(() => {
    // Load persisted draft
    try {
      const rawDraft = localStorage.getItem(getDraftStorageKey(challenge.id));
      if (rawDraft) {
        const parsed: unknown = JSON.parse(rawDraft);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          setAnswers(parsed as Record<string, string>);
          setDraftSaved(true);
        }
      }
    } catch {
      // 忽略损坏草稿
    }

    const sync = () => setDelta(loadLocalDelta());
    sync();

    window.addEventListener(HUB_DELTA_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(HUB_DELTA_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [challenge.id]);

  const mergedRecords = useMemo(() => {
    const localForChallenge = delta.evalRecords.filter(
      (record) => record.challengeId === challenge.id
    );
    return mergeRecords(archivedRecords, localForChallenge);
  }, [archivedRecords, delta.evalRecords, challenge.id]);

  const totalCharCount = useMemo(() => {
    return challenge.prompts.reduce(
      (acc, section) => acc + (answers[section.id]?.trim().length ?? 0),
      0
    );
  }, [challenge.prompts, answers]);

  const handleAnswerChange = (sectionId: string, value: string) => {
    const next = { ...answers, [sectionId]: value };
    setAnswers(next);
    try {
      localStorage.setItem(getDraftStorageKey(challenge.id), JSON.stringify(next));
      setDraftSaved(true);
    } catch {
      // 忽略配额异常
    }
  };

  const handleClearDraft = () => {
    setAnswers({});
    setDraftSaved(false);
    setGeneratedPrompt('');
    setShowPromptPreview(false);
    try {
      localStorage.removeItem(getDraftStorageKey(challenge.id));
    } catch {
      // 忽略存储异常
    }
    showToast('已清空当前题目作答草稿', 'default');
  };

  const handleCopyPrompt = async () => {
    const prompt = buildRubricPrompt(challenge, answers);
    setGeneratedPrompt(prompt);

    try {
      await navigator.clipboard.writeText(prompt);
      showToast('已复制 AI 评审 Prompt，可直接发给 Claude/Gemini/ChatGPT 评分', 'success');
    } catch {
      setShowPromptPreview(true);
      showToast('自动复制失败，已展开 Prompt 预览供手动复制', 'error');
    }
  };

  const handleImportJson = () => {
    const result = parseAndValidateAiGradingJson(jsonInput, challenge.id);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }

    const currentDelta = loadLocalDelta();
    const recordKey = `${result.record.challengeId}:${result.record.date}`;
    const filteredExisting = currentDelta.evalRecords.filter(
      (item) => `${item.challengeId}:${item.date}` !== recordKey
    );

    const nextDelta: LocalDeltaState = {
      ...currentDelta,
      evalRecords: [result.record, ...filteredExisting],
    };

    saveLocalDelta(nextDelta);
    dispatchHubDeltaUpdated();

    setImportError('');
    setJsonInput('');
    setShowImportPanel(false);
    showToast('评分已入库，四维能力雷达已更新！', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href="/eval"
          className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
        >
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
          <span>返回实战评测中心</span>
        </a>

        <div className="tabular-nums text-xs text-[var(--text-muted)]">
          题目编号：<code>{challenge.id}</code>
        </div>
      </div>

      {/* Split-Pane Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Pane: Challenge Spec & Rubric */}
        <aside className="space-y-5 lg:col-span-5">
          <section className="surface-card p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-medium text-[var(--text)]">
                {DIMENSION_LABELS[challenge.dimension]}
              </span>
              <span className="tabular-nums rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                难度 L{challenge.difficulty}
              </span>
              <span className="tabular-nums rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
                预计 {challenge.estimatedMinutes} 分钟
              </span>
            </div>

            <h1 className="text-lg font-semibold leading-snug tracking-tight text-[var(--text)] sm:text-xl">
              {challenge.title}
            </h1>

            <div className="space-y-1.5">
              <h2 className="text-xs font-semibold text-[var(--text)]">背景场景</h2>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {challenge.scenario}
              </p>
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-4">
              <h2 className="text-xs font-semibold text-[var(--text)]">核心约束与要求</h2>
              <ul className="space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-secondary)] list-disc">
                {challenge.requirements.map((req, index) => (
                  <li key={index}>{req}</li>
                ))}
              </ul>
            </div>
          </section>

          {/* 4-Item Rubric Table */}
          <section className="surface-card p-5 space-y-3" aria-labelledby="rubric-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="rubric-heading" className="text-sm font-semibold text-[var(--text)]">
                Rubric 评分细则（{challenge.rubric.length} 项）
              </h2>
              <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                单维 1.0 – 5.0 分
              </span>
            </div>

            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)]">
                    <th className="px-3 py-2 font-medium">评分维度</th>
                    <th className="w-16 px-3 py-2 text-right font-medium">权重</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {challenge.rubric.map((item) => (
                    <tr key={item.criterion} className="bg-[var(--surface)]">
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-medium text-[var(--text)]">{item.criterion}</div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {item.description}
                        </p>
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right align-top font-semibold text-[var(--text)]">
                        {Math.round(item.weight * 100)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </aside>

        {/* Right Pane: Answer Editor, Prompt Generator, JSON Importer, History */}
        <div className="space-y-5 lg:col-span-7">
          <section className="surface-card p-5 space-y-5" aria-label="分段作答工作区">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  结构化作答区（支持 Markdown）
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="tabular-nums">已输入 {totalCharCount} 字</span>
                  {draftSaved && (
                    <span className="inline-flex items-center gap-1 text-[var(--status-success)]">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]"
                      />
                      草稿已自动保存
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleClearDraft}
                disabled={totalCharCount === 0 && !draftSaved}
                className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                清空草稿
              </button>
            </div>

            <div className="space-y-4">
              {challenge.prompts.map((section) => (
                <div key={section.id} className="space-y-1.5">
                  <label
                    htmlFor={`prompt-${section.id}`}
                    className="block text-xs font-semibold text-[var(--text)]"
                  >
                    {section.label}
                  </label>
                  {section.hint && (
                    <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                      提示：{section.hint}
                    </p>
                  )}
                  <textarea
                    id={`prompt-${section.id}`}
                    rows={6}
                    value={answers[section.id] ?? ''}
                    onChange={(e) => handleAnswerChange(section.id, e.target.value)}
                    placeholder={section.placeholder ?? '请用清晰的工程语言或伪代码作答...'}
                    className="w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                </div>
              ))}
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-foreground)]"
              >
                <span>一键生成并复制 AI 严苛评审 Prompt</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowImportPanel((prev) => !prev);
                  setImportError('');
                }}
                className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
              >
                <span>{showImportPanel ? '收起 JSON 导入面板' : '导入 AI 评分 JSON'}</span>
              </button>

              {generatedPrompt && (
                <button
                  type="button"
                  onClick={() => setShowPromptPreview((prev) => !prev)}
                  className="btn-press rounded-[var(--radius-sm)] px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                >
                  {showPromptPreview ? '隐藏 Prompt 预览' : '预览 Prompt'}
                </button>
              )}
            </div>

            {/* Optional Collapsible Prompt Preview */}
            {showPromptPreview && generatedPrompt && (
              <div className="animate-surface-enter space-y-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[var(--text)]">生成的 AI 评审 Prompt 预览</span>
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {generatedPrompt.length} 字符
                  </span>
                </div>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {generatedPrompt}
                </pre>
              </div>
            )}
          </section>

          {/* Inline AI Grading JSON Importer */}
          {showImportPanel && (
            <section
              className="surface-card animate-surface-enter p-5 space-y-3.5"
              aria-label="导入 AI 评分 JSON"
            >
              <div>
                <h2 className="text-sm font-semibold text-[var(--text)]">导入 AI 评分 JSON</h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  将 Claude / Gemini / ChatGPT 返回的完整 JSON（支持直接粘贴 ```json 代码块）粘贴到下方，通过严格 Schema 校验后即刻更新四维能力雷达。
                </p>
              </div>

              <textarea
                rows={8}
                value={jsonInput}
                onChange={(e) => {
                  setJsonInput(e.target.value);
                  if (importError) setImportError('');
                }}
                placeholder={`{\n  "challengeId": "${challenge.id}",\n  "date": "2026-12-26",\n  "dimension": "${challenge.dimension}",\n  "rubricScores": [...],\n  "overallScore": 3.8,\n  "strengths": [...],\n  "gaps": [...],\n  "nextAction": "..."\n}`}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />

              {importError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
                >
                  校验失败：{importError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowImportPanel(false);
                    setImportError('');
                  }}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="btn-press rounded-[var(--radius-sm)] bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)]"
                >
                  校验并写入档案
                </button>
              </div>
            </section>
          )}

          {/* Historical Grading Reports */}
          <section className="surface-card p-5 space-y-4" aria-labelledby="history-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="history-heading" className="text-sm font-semibold text-[var(--text)]">
                历史评测报告
              </h2>
              <span className="tabular-nums text-xs text-[var(--text-muted)]">
                共 {mergedRecords.length} 次记录
              </span>
            </div>

            {mergedRecords.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center">
                <p className="text-xs font-medium text-[var(--text)]">暂无本题评测记录</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                  完成上方分段作答后，点击「一键生成并复制 AI 严苛评审 Prompt」发给外部大模型评分，再将返回的 JSON 导入即可生成结构化能力诊断报告。
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {mergedRecords.map((record, index) => (
                  <article
                    key={`${record.challengeId}-${record.date}-${index}`}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums text-xs font-medium text-[var(--text)]">
                          评测日期：{record.date}
                        </span>
                        {index === 0 && (
                          <span className="rounded-full bg-[var(--status-info-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-info)]">
                            最新一次
                          </span>
                        )}
                      </div>
                      <span className="tabular-nums rounded-full bg-[var(--status-success-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-success)]">
                        综合得分 {record.overallScore.toFixed(2)} / 5.00
                      </span>
                    </div>

                    {/* Per-criterion Rubric Bars */}
                    <div className="space-y-2.5">
                      {record.rubricScores.map((item) => {
                        const pct = Math.min(100, Math.max(0, (item.score / 5) * 100));
                        return (
                          <div key={item.criterion} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-[var(--text)]">
                                {item.criterion}
                              </span>
                              <span className="tabular-nums font-semibold text-[var(--text)]">
                                {item.score.toFixed(1)} / 5.0
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--accent)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {item.comment}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Strengths & Gaps */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] p-3 space-y-1.5">
                        <div className="text-[11px] font-semibold text-[var(--status-success)]">
                          主要亮点
                        </div>
                        <ul className="space-y-1 pl-3.5 text-[11px] leading-relaxed text-[var(--text)] list-disc">
                          {record.strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-[var(--radius-sm)] bg-[var(--status-warning-bg)] p-3 space-y-1.5">
                        <div className="text-[11px] font-semibold text-[var(--status-warning)]">
                          关键短板
                        </div>
                        <ul className="space-y-1 pl-3.5 text-[11px] leading-relaxed text-[var(--text)] list-disc">
                          {record.gaps.map((g, idx) => (
                            <li key={idx}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Next Action */}
                    <div className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                      <span className="font-semibold text-[var(--text)]">下一步工程练习：</span>
                      <span className="text-[var(--text-secondary)]">{record.nextAction}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default EvalWorkbench;
