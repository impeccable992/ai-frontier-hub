import {
  DIMENSION_KEYS,
  DIMENSION_LABELS,
  type Challenge,
  type DimensionKey,
  type EvalRecord,
  type RubricScore,
} from './types';

const MIN_SCORE = 1.0;
const MAX_SCORE = 5.0;
const PRIOR_WEIGHT = 1.0;
const RECENCY_STEP = 0.5;
const MAX_RECENT_RECORDS = 8;

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_SCORE;
  }
  const clamped = Math.min(MAX_SCORE, Math.max(MIN_SCORE, value));
  return Math.round(clamped * 100) / 100;
}

function isValidDimension(value: unknown): value is DimensionKey {
  return typeof value === 'string' && (DIMENSION_KEYS as readonly string[]).includes(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isScoreInRange(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_SCORE && value <= MAX_SCORE;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function computeDimensionScores(
  baseline: Record<DimensionKey, number>,
  records: EvalRecord[]
): Record<DimensionKey, number> {
  const result = {} as Record<DimensionKey, number>;

  for (const dim of DIMENSION_KEYS) {
    const base = clampScore(baseline[dim]);
    const dimRecords = records
      .filter((record) => record.dimension === dim)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-MAX_RECENT_RECORDS);

    if (dimRecords.length === 0) {
      result[dim] = base;
      continue;
    }

    let weightedSum = base * PRIOR_WEIGHT;
    let totalWeight = PRIOR_WEIGHT;

    for (let i = 0; i < dimRecords.length; i += 1) {
      const weight = 1 + i * RECENCY_STEP;
      weightedSum += clampScore(dimRecords[i].overallScore) * weight;
      totalWeight += weight;
    }

    result[dim] = clampScore(weightedSum / totalWeight);
  }

  return result;
}

export function findWeakestDimension(scores: Record<DimensionKey, number>): DimensionKey {
  let weakest: DimensionKey = DIMENSION_KEYS[0];
  let lowestScore = scores[weakest];

  for (let i = 1; i < DIMENSION_KEYS.length; i += 1) {
    const dim = DIMENSION_KEYS[i];
    if (scores[dim] < lowestScore) {
      weakest = dim;
      lowestScore = scores[dim];
    }
  }

  return weakest;
}

export function buildRubricPrompt(
  challenge: Challenge,
  answers: Record<string, string>
): string {
  const today = new Date().toISOString().slice(0, 10);
  const requirementsBlock = challenge.requirements
    .map((req, index) => `${index + 1}. ${req}`)
    .join('\n');

  const answersBlock = challenge.prompts
    .map((section) => {
      const content = answers[section.id]?.trim();
      return `### ${section.label}\n${content ? content : '（未作答）'}`;
    })
    .join('\n\n');

  const rubricBlock = challenge.rubric
    .map(
      (item, index) =>
        `${index + 1}. **${item.criterion}**（权重 ${Math.round(item.weight * 100)}%）：${item.description}`
    )
    .join('\n');

  return [
    '你是一名严苛的资深 AI 系统架构师与工程评审官。请严格依据下方评分细则，对候选人的作答进行客观、犀利的评审，严禁客套或虚高打分。',
    '',
    '## 评测题目信息',
    `- 题目 ID：${challenge.id}`,
    `- 题目标题：${challenge.title}`,
    `- 能力维度：${DIMENSION_LABELS[challenge.dimension]}（\`${challenge.dimension}\`）`,
    `- 难度等级：L${challenge.difficulty}`,
    `- 背景场景：${challenge.scenario}`,
    '',
    '## 核心约束与要求',
    requirementsBlock,
    '',
    '## 候选人作答内容',
    answersBlock,
    '',
    '## 评分细则（每项 1.0 - 5.0 分，满分 5.0）',
    rubricBlock,
    '',
    '## 输出格式要求（务必严格遵守）',
    '请**仅输出一个合法的 JSON 代码块**，不要附加多余解释，字段名必须与下方完全一致：',
    '```json',
    JSON.stringify(
      {
        challengeId: challenge.id,
        date: today,
        dimension: challenge.dimension,
        rubricScores: challenge.rubric.map((item) => ({
          criterion: item.criterion,
          score: 3.0,
          comment: '简明指出得分依据与关键缺失',
        })),
        overallScore: 3.0,
        strengths: ['亮点 1'],
        gaps: ['短板 1'],
        nextAction: '下一步最值得立刻补齐的具体工程练习',
      },
      null,
      2
    ),
    '```',
  ].join('\n');
}

function extractJsonPayload(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

export function parseAndValidateAiGradingJson(
  raw: string,
  expectedChallengeId?: string
): { ok: true; record: EvalRecord } | { ok: false; error: string } {
  if (!isNonEmptyString(raw)) {
    return { ok: false, error: '请输入 AI 返回的评审 JSON 内容。' };
  }

  const candidate = extractJsonPayload(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return {
      ok: false,
      error: '无法解析 JSON 格式，请确认粘贴的是完整且合法的 JSON 或 ```json 代码块。',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: '评审结果必须是一个 JSON 对象。' };
  }

  const data = parsed as Record<string, unknown>;

  if (!isNonEmptyString(data.challengeId)) {
    return { ok: false, error: '缺少必填字段 challengeId，或格式不正确。' };
  }

  if (expectedChallengeId && data.challengeId.trim() !== expectedChallengeId) {
    return {
      ok: false,
      error: `challengeId 不匹配：当前题目为「${expectedChallengeId}」，但导入内容为「${data.challengeId.trim()}」。`,
    };
  }

  if (!isNonEmptyString(data.date) || !/^\d{4}-\d{2}-\d{2}$/.test(data.date.trim())) {
    return { ok: false, error: '缺少必填字段 date，或日期格式不是 YYYY-MM-DD。' };
  }

  if (!isValidDimension(data.dimension)) {
    return {
      ok: false,
      error: `能力维度 dimension 非法，必须为 ${DIMENSION_KEYS.join(' / ')} 之一。`,
    };
  }

  if (!isScoreInRange(data.overallScore)) {
    return {
      ok: false,
      error: '总分 overallScore 必须是 1.0 到 5.0 之间的有效数字。',
    };
  }

  if (!Array.isArray(data.rubricScores) || data.rubricScores.length === 0) {
    return { ok: false, error: '缺少必填字段 rubricScores，且至少包含 1 项评分细则。' };
  }

  const validatedRubricScores: RubricScore[] = [];
  for (let i = 0; i < data.rubricScores.length; i += 1) {
    const item = data.rubricScores[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, error: `rubricScores 第 ${i + 1} 项必须是对象。` };
    }
    const entry = item as Record<string, unknown>;
    if (!isNonEmptyString(entry.criterion)) {
      return { ok: false, error: `rubricScores 第 ${i + 1} 项缺少 criterion。` };
    }
    if (!isScoreInRange(entry.score)) {
      return {
        ok: false,
        error: `rubricScores 第 ${i + 1} 项（${entry.criterion}）的 score 必须在 1.0 到 5.0 之间。`,
      };
    }
    if (!isNonEmptyString(entry.comment)) {
      return {
        ok: false,
        error: `rubricScores 第 ${i + 1} 项（${entry.criterion}）缺少评语 comment。`,
      };
    }
    validatedRubricScores.push({
      criterion: entry.criterion.trim(),
      score: Math.round(entry.score * 100) / 100,
      comment: entry.comment.trim(),
    });
  }

  if (!isStringArray(data.strengths)) {
    return { ok: false, error: '缺少必填字段 strengths，且必须为字符串数组。' };
  }

  if (!isStringArray(data.gaps)) {
    return { ok: false, error: '缺少必填字段 gaps，且必须为字符串数组。' };
  }

  if (!isNonEmptyString(data.nextAction)) {
    return { ok: false, error: '缺少必填字段 nextAction，请提供下一步改进建议。' };
  }

  return {
    ok: true,
    record: {
      challengeId: data.challengeId.trim(),
      date: data.date.trim(),
      dimension: data.dimension,
      rubricScores: validatedRubricScores,
      overallScore: Math.round(data.overallScore * 100) / 100,
      strengths: data.strengths.map((s) => s.trim()).filter(Boolean),
      gaps: data.gaps.map((g) => g.trim()).filter(Boolean),
      nextAction: data.nextAction.trim(),
    },
  };
}
