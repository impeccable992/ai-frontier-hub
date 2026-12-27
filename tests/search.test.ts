import { describe, expect, it } from 'vitest';
import { searchDocuments } from '../src/lib/search';
import type { SearchDocument } from '../src/lib/types';

const sampleDocs: SearchDocument[] = [
  {
    id: 'note-ontology',
    kind: 'note',
    title: '多智能体博弈中的运行时动态本体演化',
    summary: '探讨在复杂多智能体仿真中如何实现动态 Schema 演化与状态一致性。',
    url: '/garden/2026-12-26-multi-agent-game-dynamic-ontology',
    tags: ['动态本体', '多智能体', '博弈仿真'],
    meta: '情报 · 2026-12-26',
    body: '在宏观博弈仿真中，静态实体定义无法覆盖涌现行为，因此需要运行时动态本体演化与版本迁移机制。',
  },
  {
    id: 'note-anthropic',
    kind: 'note',
    title: 'Anthropic Effective Agents 架构拆解与白盒实践',
    summary: '总结 Anthropic 关于 Workflow 与 Agent 边界的工程原则。',
    url: '/garden/2026-12-26-mini-agent-runtime-from-scratch',
    tags: ['Anthropic', 'Agent', 'Runtime'],
    meta: '笔记 · 2026-12-26',
    body: 'Building effective agents requires simple composable patterns rather than heavy frameworks.',
  },
  {
    id: 'interview-kv-cache',
    kind: 'interview',
    title: 'Transformer 推理中的 KV Cache 原理与显存优化',
    summary: '解析 Prefill/Decode 阶段差异、PagedAttention 与前缀缓存命中率。',
    url: '/interview#llm-02',
    tags: ['LLM', 'KV Cache', '推理优化'],
    meta: '面试八股 · 高频',
    body: '在自回归生成阶段，KV Cache 通过缓存历史 token 的 Key 和 Value 矩阵避免重复计算，显存占用与上下文长度线性相关。',
  },
  {
    id: 'challenge-body-only',
    kind: 'challenge',
    title: '高并发事件溯源与快照回滚架构设计',
    summary: '设计支持百级智能体并发推演的后端编排引擎。',
    url: '/eval#arch-multi-agent-game-01',
    tags: ['系统架构', 'Checkpoint'],
    meta: '实战评测 · 难度 4/5',
    body: '本题虽未在标题提及，但可在降级策略中结合 KV Cache 前缀复用与动态本体状态压缩来降低成本。',
  },
  {
    id: 'skill-agent-loop',
    kind: 'skill',
    title: '脱离框架手写 Tool-Use 与 ReAct 执行循环',
    summary: '独立实现 JSON Schema 工具注册与步数预算熔断机制。',
    url: '/skills#coding-l2-structured-tool-loop',
    tags: ['Coding', 'Agent', 'Tool-Use'],
    meta: '技能节点 · L2',
    body: '参考 Anthropic 推荐的极简循环，不依赖黑盒框架。',
  },
];

describe('searchDocuments 全文搜索', () => {
  it('支持无空格中文子串匹配', () => {
    const results = searchDocuments(sampleDocs, '动态本体');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].doc.id).toBe('note-ontology');
    expect(results[0].score).toBeGreaterThan(0);
  });

  it('支持中英混合与大小写不敏感匹配', () => {
    const anthropicResults = searchDocuments(sampleDocs, 'anthropic agent');
    expect(anthropicResults.length).toBeGreaterThanOrEqual(2);
    expect(anthropicResults[0].doc.id).toBe('note-anthropic');

    const kvResults = searchDocuments(sampleDocs, 'kv cache');
    expect(kvResults.length).toBeGreaterThanOrEqual(2);
    expect(kvResults[0].doc.id).toBe('interview-kv-cache');

    const mixedResults = searchDocuments(sampleDocs, 'Anthropic 极简循环');
    expect(mixedResults).toHaveLength(1);
    expect(mixedResults[0].doc.id).toBe('skill-agent-loop');
  });

  it('标题与标签命中排序高于仅正文命中', () => {
    const results = searchDocuments(sampleDocs, 'KV Cache');
    const titleHit = results.find((r) => r.doc.id === 'interview-kv-cache');
    const bodyOnlyHit = results.find((r) => r.doc.id === 'challenge-body-only');

    expect(titleHit).toBeDefined();
    expect(bodyOnlyHit).toBeDefined();
    expect(titleHit!.score).toBeGreaterThan(bodyOnlyHit!.score);
    expect(results[0].doc.id).toBe('interview-kv-cache');
  });

  it('返回包含命中词上下文的摘要片段 snippet', () => {
    const results = searchDocuments(sampleDocs, '前缀复用');
    expect(results).toHaveLength(1);
    expect(results[0].doc.id).toBe('challenge-body-only');
    expect(results[0].snippet).toContain('前缀复用');
  });

  it('空白查询返回空数组并遵守 limit 限制', () => {
    expect(searchDocuments(sampleDocs, '')).toEqual([]);
    expect(searchDocuments(sampleDocs, '   \t\n  ')).toEqual([]);

    const limited = searchDocuments(sampleDocs, 'agent', 1);
    expect(limited).toHaveLength(1);
    expect(searchDocuments(sampleDocs, 'agent', 0)).toEqual([]);
  });
});
