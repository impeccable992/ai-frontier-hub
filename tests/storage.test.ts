import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildExportPayloads,
  countUnsyncedChanges,
  loadLocalDelta,
  mergeActivity,
  mergePredictions,
  mergeRecords,
  mergeSkills,
  saveLocalDelta,
} from '../src/lib/storage';
import {
  INITIAL_BASELINE,
  type ActivityEntry,
  type EvalRecord,
  type LocalDeltaState,
  type Prediction,
  type ProfileData,
  type SkillNode,
} from '../src/lib/types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const emptyDelta: LocalDeltaState = {
  evalRecords: [],
  activity: [],
  skillOverrides: {},
  predictions: [],
  interviewMastery: {},
  inboxStatusOverrides: {},
  challengeDrafts: {},
};

describe('localStorage 读写与容错', () => {
  let originalStorage: Storage | undefined;

  beforeEach(() => {
    originalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalStorage === undefined) {
      // @ts-expect-error test cleanup
      delete globalThis.localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  it('当 localStorage 为空或数据损坏时安全回退为空 LocalDeltaState', () => {
    expect(loadLocalDelta()).toEqual(emptyDelta);

    globalThis.localStorage.setItem('ai-frontier-hub:local-delta:v1', '{broken-json');
    expect(loadLocalDelta()).toEqual(emptyDelta);

    globalThis.localStorage.setItem('ai-frontier-hub:local-delta:v1', '"just-a-string"');
    expect(loadLocalDelta()).toEqual(emptyDelta);
  });

  it('支持完整保存并读取 LocalDeltaState', () => {
    const sample: LocalDeltaState = {
      ...emptyDelta,
      skillOverrides: { 'arch-01': 'mastered' },
      interviewMastery: { 'agent-01': 'fuzzy' },
    };
    saveLocalDelta(sample);
    expect(loadLocalDelta()).toEqual(sample);
  });
});

describe('数据合并与导出工具', () => {
  const archivedRecord: EvalRecord = {
    challengeId: 'arch-01',
    date: '2026-12-20',
    dimension: 'architecture',
    rubricScores: [{ criterion: '边界与分层', score: 3.0, comment: '初版' }],
    overallScore: 3.0,
    strengths: ['结构清晰'],
    gaps: ['缺少回滚'],
    nextAction: '补充回滚机制',
  };

  const updatedLocalRecord: EvalRecord = {
    ...archivedRecord,
    overallScore: 3.8,
    strengths: ['结构清晰', '具备状态快照'],
  };

  const newLocalRecord: EvalRecord = {
    ...archivedRecord,
    date: '2026-12-26',
    overallScore: 4.1,
  };

  it('mergeRecords 按 challengeId:date 去重且本地覆盖仓库归档', () => {
    const merged = mergeRecords([archivedRecord], [updatedLocalRecord, newLocalRecord]);
    expect(merged).toHaveLength(2);
    const dec20 = merged.find((r) => r.date === '2026-12-20');
    const dec26 = merged.find((r) => r.date === '2026-12-26');
    expect(dec20?.overallScore).toBe(3.8);
    expect(dec26?.overallScore).toBe(4.1);
  });

  it('mergeActivity 按 date 去重且本地覆盖归档并按日期升序排列', () => {
    const archived: ActivityEntry[] = [
      { date: '2026-12-24', minutes: 30, mode: 'minimal', note: '观察笔记' },
      { date: '2026-12-25', minutes: 60, mode: 'standard', note: '旧记录' },
    ];
    const local: ActivityEntry[] = [
      { date: '2026-12-25', minutes: 120, mode: 'deep', note: '更新后的深度实践' },
      { date: '2026-12-26', minutes: 15, mode: 'minimal', note: '今日保底打卡' },
    ];

    const merged = mergeActivity(archived, local);
    expect(merged).toEqual([
      { date: '2026-12-24', minutes: 30, mode: 'minimal', note: '观察笔记' },
      { date: '2026-12-25', minutes: 120, mode: 'deep', note: '更新后的深度实践' },
      { date: '2026-12-26', minutes: 15, mode: 'minimal', note: '今日保底打卡' },
    ]);
  });

  it('mergeSkills 应用本地状态覆盖且不修改原数组', () => {
    const archived: SkillNode[] = [
      {
        id: 'arch-01',
        dimension: 'architecture',
        level: 3,
        title: 'Agent 状态机与中断恢复',
        description: '手写可恢复状态机',
        status: 'todo',
        linkedChallenges: ['arch-01'],
      },
      {
        id: 'coding-01',
        dimension: 'coding',
        level: 2,
        title: '白盒工具调用循环',
        description: '无框架实现 Tool Calling',
        status: 'learning',
        linkedChallenges: [],
      },
    ];

    const merged = mergeSkills(archived, { 'arch-01': 'mastered' });
    expect(merged[0].status).toBe('mastered');
    expect(merged[1].status).toBe('learning');
    expect(archived[0].status).toBe('todo');
  });

  it('mergePredictions 按 id 去重且本地覆盖归档', () => {
    const archived: Prediction[] = [
      {
        id: 'pred-01',
        date: '2026-12-26',
        topic: 'AI 自我研发闭环',
        labs: ['OpenAI', 'Meta'],
        claim: '2027 年出现内部自动化研发加速',
        confidence: 65,
        reviewDate: '2027-06-30',
        status: 'open',
      },
    ];
    const local: Prediction[] = [
      {
        ...archived[0],
        status: 'reviewed',
        outcome: '部分验证',
        calibrationScore: 4.0,
      },
      {
        id: 'pred-02',
        date: '2026-12-26',
        topic: '动态本体成为长程 Agent 标配',
        labs: ['Anthropic'],
        claim: '主流 Agent 框架引入运行时 Schema 演化机制',
        confidence: 70,
        reviewDate: '2027-03-31',
        status: 'open',
      },
    ];

    const merged = mergePredictions(archived, local);
    expect(merged).toHaveLength(2);
    expect(merged.find((p) => p.id === 'pred-01')?.status).toBe('reviewed');
    expect(merged.find((p) => p.id === 'pred-02')?.topic).toContain('动态本体');
  });

  it('countUnsyncedChanges 正确统计所有待同步增量条目数', () => {
    expect(countUnsyncedChanges(emptyDelta)).toBe(0);

    const delta: LocalDeltaState = {
      evalRecords: [newLocalRecord],
      activity: [{ date: '2026-12-26', minutes: 15, mode: 'minimal', note: '保底' }],
      skillOverrides: { 'arch-01': 'learning', 'coding-01': 'mastered' },
      predictions: [],
      interviewMastery: { 'llm-01': 'mastered' },
      inboxStatusOverrides: { 'inbox-01': 'dismissed' },
      challengeDrafts: { 'arch-01': { boundaries: '草稿不计入同步队列' } },
    };

    expect(countUnsyncedChanges(delta)).toBe(6);
  });

  it('buildExportPayloads 生成可写回仓库的完整合并 JSON 数据', () => {
    const repoProfile: ProfileData = {
      baseline: INITIAL_BASELINE,
      records: [archivedRecord],
    };
    const repoActivity: ActivityEntry[] = [
      { date: '2026-12-24', minutes: 30, mode: 'minimal', note: '观察' },
    ];
    const repoSkills: SkillNode[] = [
      {
        id: 'arch-01',
        dimension: 'architecture',
        level: 3,
        title: '状态机',
        description: '描述',
        status: 'todo',
        linkedChallenges: [],
      },
    ];
    const repoPredictions: Prediction[] = [];

    const delta: LocalDeltaState = {
      ...emptyDelta,
      evalRecords: [newLocalRecord],
      activity: [{ date: '2026-12-26', minutes: 15, mode: 'minimal', note: '打卡' }],
      skillOverrides: { 'arch-01': 'mastered' },
      predictions: [
        {
          id: 'pred-02',
          date: '2026-12-26',
          topic: '动态本体',
          labs: ['Anthropic'],
          claim: '测试预测',
          confidence: 70,
          reviewDate: '2027-06-01',
          status: 'open',
        },
      ],
    };

    const exported = buildExportPayloads(
      {
        profile: repoProfile,
        activity: repoActivity,
        skills: repoSkills,
        predictions: repoPredictions,
      },
      delta
    );

    expect(exported.profile.baseline).toEqual(INITIAL_BASELINE);
    expect(exported.profile.records).toHaveLength(2);
    expect(exported.activity).toHaveLength(2);
    expect(exported.skills[0].status).toBe('mastered');
    expect(exported.predictions).toHaveLength(1);
  });
});
