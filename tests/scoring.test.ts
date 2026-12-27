import { describe, expect, it } from 'vitest';
import {
  buildRubricPrompt,
  computeDimensionScores,
  findWeakestDimension,
  parseAndValidateAiGradingJson,
} from '../src/lib/scoring';
import { INITIAL_BASELINE, type Challenge, type EvalRecord } from '../src/lib/types';

const sampleChallenge: Challenge = {
  id: 'arch-multi-agent-game-01',
  title: '多智能体并发博弈仿真编排系统设计',
  dimension: 'architecture',
  difficulty: 4,
  type: 'architecture',
  estimatedMinutes: 45,
  scenario: '需要支持 50+ 智能体并发博弈，且任一回合失败可确定性回滚状态。',
  requirements: [
    '隔离智能体状态与共享环境状态',
    '提供确定性快照与回滚机制',
    '内置 Token 成本熔断与全链路 Tracing',
  ],
  prompts: [
    { id: 'boundaries', label: '1. 核心模块边界与数据流' },
    { id: 'rollback', label: '2. 状态回滚与容错设计' },
  ],
  rubric: [
    { criterion: '边界与分层', weight: 0.3, description: '清晰划分编排层、状态层与执行层' },
    { criterion: '容错与回滚', weight: 0.3, description: '具备幂等重试与确定性快照回滚' },
    { criterion: '可观测性', weight: 0.2, description: '支持 Trace ID 贯通与成本监控' },
    { criterion: '权衡深度', weight: 0.2, description: '明确阐述方案取舍与失败模式' },
  ],
};

function makeRecord(overrides: Partial<EvalRecord> = {}): EvalRecord {
  return {
    challengeId: 'arch-multi-agent-game-01',
    date: '2026-12-26',
    dimension: 'architecture',
    rubricScores: [
      { criterion: '边界与分层', score: 3.5, comment: '分层较清晰，缺少状态锁说明' },
      { criterion: '容错与回滚', score: 3.8, comment: '快照机制合理' },
    ],
    overallScore: 3.6,
    strengths: ['边界划分清晰'],
    gaps: ['缺少死循环检测策略'],
    nextAction: '补充基于事件溯源的状态回滚伪代码',
    ...overrides,
  };
}

describe('computeDimensionScores', () => {
  it('无评测记录时回退到基线分值', () => {
    const scores = computeDimensionScores(INITIAL_BASELINE, []);
    expect(scores).toEqual({
      domain: 3.2,
      frontier: 3.0,
      coding: 2.6,
      architecture: 2.5,
    });
  });

  it('按近期加权平滑计算，近期记录权重更高且不会因单次极端分剧烈抖动', () => {
    const oldLow = makeRecord({ date: '2026-12-01', overallScore: 2.0 });
    const recentHigh = makeRecord({ date: '2026-12-26', overallScore: 4.5 });

    const improving = computeDimensionScores(INITIAL_BASELINE, [oldLow, recentHigh]);
    const declining = computeDimensionScores(INITIAL_BASELINE, [
      { ...recentHigh, date: '2026-12-01' },
      { ...oldLow, date: '2026-12-26' },
    ]);

    expect(improving.architecture).toBeGreaterThan(declining.architecture);
    // 单次高分平滑后不应直接跳到 4.5
    const singleJump = computeDimensionScores(INITIAL_BASELINE, [recentHigh]);
    expect(singleJump.architecture).toBeGreaterThan(INITIAL_BASELINE.architecture);
    expect(singleJump.architecture).toBeLessThan(4.5);
    // 其他维度保持基线不变
    expect(improving.coding).toBe(INITIAL_BASELINE.coding);
  });

  it('将异常基线和评测结果严格钳位到 [1.0, 5.0]', () => {
    const scores = computeDimensionScores(
      { coding: 0.2, architecture: 6.5, domain: 3.2, frontier: 3.0 },
      [
        makeRecord({ dimension: 'coding', overallScore: 0.1 }),
        makeRecord({ dimension: 'architecture', overallScore: 9.9 }),
      ]
    );

    expect(scores.coding).toBe(1.0);
    expect(scores.architecture).toBe(5.0);
  });
});

describe('findWeakestDimension', () => {
  it('返回分数最低的维度', () => {
    expect(findWeakestDimension(INITIAL_BASELINE)).toBe('architecture');
    expect(
      findWeakestDimension({
        coding: 2.1,
        architecture: 3.4,
        domain: 3.8,
        frontier: 3.2,
      })
    ).toBe('coding');
  });
});

describe('buildRubricPrompt', () => {
  it('生成包含题目背景、评分细则、用户作答与严格 JSON 要求的中文评审 Prompt', () => {
    const prompt = buildRubricPrompt(sampleChallenge, {
      boundaries: '采用事件总线解耦 Agent 执行器与状态机。',
    });

    expect(prompt).toContain(sampleChallenge.title);
    expect(prompt).toContain(sampleChallenge.id);
    expect(prompt).toContain('边界与分层');
    expect(prompt).toContain('采用事件总线解耦 Agent 执行器与状态机。');
    expect(prompt).toContain('未作答');
    expect(prompt).toContain('"challengeId"');
    expect(prompt).toContain('"rubricScores"');
    expect(prompt).toContain('"overallScore"');
  });
});

describe('parseAndValidateAiGradingJson', () => {
  const validPayload = makeRecord();

  it('支持解析纯 JSON 文本', () => {
    const result = parseAndValidateAiGradingJson(JSON.stringify(validPayload));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.record).toEqual(validPayload);
    }
  });

  it('支持提取并解析 Markdown ```json 代码块中的 JSON', () => {
    const raw = `以下是本次架构评审结果：\n\n\`\`\`json\n${JSON.stringify(validPayload, null, 2)}\n\`\`\`\n\n请继续加油！`;
    const result = parseAndValidateAiGradingJson(raw, sampleChallenge.id);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.record.challengeId).toBe(sampleChallenge.id);
    }
  });

  it('对非 JSON 输入返回中文错误提示', () => {
    const result = parseAndValidateAiGradingJson('这不是合法的 JSON');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/[\u4e00-\u9fa5]/);
    }
  });

  it('对缺失必需字段的 JSON 返回中文错误提示', () => {
    const incomplete = { ...validPayload, nextAction: '' };
    const result = parseAndValidateAiGradingJson(JSON.stringify(incomplete));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('nextAction');
      expect(result.error).toMatch(/[\u4e00-\u9fa5]/);
    }
  });

  it('对超出 [1, 5] 范围的总分或细则分返回中文错误提示', () => {
    const tooHigh = parseAndValidateAiGradingJson(
      JSON.stringify({ ...validPayload, overallScore: 5.5 })
    );
    expect(tooHigh.ok).toBe(false);
    if (!tooHigh.ok) {
      expect(tooHigh.error).toMatch(/1.*5/);
    }

    const tooLowRubric = parseAndValidateAiGradingJson(
      JSON.stringify({
        ...validPayload,
        rubricScores: [{ criterion: '边界与分层', score: 0.5, comment: '偏低' }],
      })
    );
    expect(tooLowRubric.ok).toBe(false);
    if (!tooLowRubric.ok) {
      expect(tooLowRubric.error).toMatch(/1.*5/);
    }
  });

  it('对非法维度返回中文错误提示', () => {
    const result = parseAndValidateAiGradingJson(
      JSON.stringify({ ...validPayload, dimension: 'unknown-dim' })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('维度');
    }
  });

  it('当 challengeId 与预期题目不匹配时返回中文错误提示', () => {
    const result = parseAndValidateAiGradingJson(
      JSON.stringify(validPayload),
      'coding-mini-agent-03'
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('challengeId');
      expect(result.error).toMatch(/[\u4e00-\u9fa5]/);
    }
  });
});
