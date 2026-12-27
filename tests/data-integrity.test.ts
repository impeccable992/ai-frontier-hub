import { describe, expect, it } from 'vitest';
import {
  DIMENSION_KEYS,
  INITIAL_BASELINE,
  type ActivityEntry,
  type Challenge,
  type InboxItem,
  type InterviewCategory,
  type InterviewItem,
  type Prediction,
  type ProfileData,
  type SkillNode,
  type SourceConfig,
} from '../src/lib/types';

const dataModules = import.meta.glob('../src/data/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const noteModules = import.meta.glob('../src/content/notes/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const contentConfigModules = import.meta.glob('../src/content.config.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function readJson<T>(filename: string): T {
  const key = `../src/data/${filename}`;
  const raw = dataModules[key];
  expect(typeof raw === 'string', `缺少数据文件: src/data/${filename}`).toBe(true);
  return JSON.parse(raw) as T;
}

function parseFrontmatter(markdown: string): { frontmatter: Record<string, unknown>; body: string } {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    throw new Error('缺少合法的 YAML frontmatter 分隔符 ---');
  }

  const rawYaml = match[1];
  const body = match[2].trim();
  const frontmatter: Record<string, unknown> = {};
  const lines = rawYaml.split(/\r?\n/);

  let currentArrayKey: string | null = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) {
      continue;
    }

    const arrayItemMatch = line.match(/^\s+-\s+(.*)$/);
    if (arrayItemMatch && currentArrayKey) {
      const value = arrayItemMatch[1].trim().replace(/^["']|["']$/g, '');
      (frontmatter[currentArrayKey] as string[]).push(value);
      continue;
    }

    currentArrayKey = null;
    const kvMatch = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!kvMatch) {
      continue;
    }

    const key = kvMatch[1];
    const rawVal = kvMatch[2].trim();

    if (rawVal === '') {
      frontmatter[key] = [];
      currentArrayKey = key;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const inner = rawVal.slice(1, -1).trim();
      frontmatter[key] = inner
        ? inner.split(',').map((item) => item.trim().replace(/^["']|["']$/g, ''))
        : [];
    } else if (rawVal === 'true' || rawVal === 'false') {
      frontmatter[key] = rawVal === 'true';
    } else {
      frontmatter[key] = rawVal.replace(/^["']|["']$/g, '');
    }
  }

  return { frontmatter, body };
}

describe('seed data & content collections integrity', () => {
  it('defines Astro content collection config at src/content.config.ts', () => {
    const raw = contentConfigModules['../src/content.config.ts'];
    expect(typeof raw === 'string' && raw.includes('defineCollection')).toBe(true);
  });

  it('profile.json matches exact initial baseline and schema', () => {
    const profile = readJson<ProfileData>('profile.json');
    expect(profile.baseline).toEqual(INITIAL_BASELINE);
    expect(profile.baseline).toEqual({
      domain: 3.2,
      frontier: 3.0,
      coding: 2.6,
      architecture: 2.5,
    });
    for (const dim of DIMENSION_KEYS) {
      expect(profile.baseline[dim]).toBeGreaterThanOrEqual(1.0);
      expect(profile.baseline[dim]).toBeLessThanOrEqual(5.0);
    }
    expect(Array.isArray(profile.records)).toBe(true);
  });

  it('challenges.json has >= 5 unique challenges covering all 4 dimensions with 4 rubric criteria each', () => {
    const challenges = readJson<Challenge[]>('challenges.json');
    expect(challenges.length).toBeGreaterThanOrEqual(5);

    const ids = new Set(challenges.map((c) => c.id));
    expect(ids.size).toBe(challenges.length);

    const dimensions = new Set(challenges.map((c) => c.dimension));
    for (const dim of DIMENSION_KEYS) {
      expect(dimensions.has(dim), `challenges.json 缺少维度: ${dim}`).toBe(true);
    }

    for (const ch of challenges) {
      expect(ch.title.trim().length).toBeGreaterThan(0);
      expect(ch.difficulty).toBeGreaterThanOrEqual(1);
      expect(ch.difficulty).toBeLessThanOrEqual(5);
      expect(ch.estimatedMinutes).toBeGreaterThan(0);
      expect(ch.scenario.trim().length).toBeGreaterThan(0);
      expect(ch.requirements.length).toBeGreaterThan(0);
      expect(ch.prompts.length).toBeGreaterThan(0);
      expect(ch.rubric).toHaveLength(4);
      const weightSum = ch.rubric.reduce((acc, item) => acc + item.weight, 0);
      expect(weightSum).toBeCloseTo(1.0, 2);
      for (const r of ch.rubric) {
        expect(r.criterion.trim().length).toBeGreaterThan(0);
        expect(r.description.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('skills.json has >= 16 unique nodes covering all 4 dimensions with valid linkedChallenges', () => {
    const skills = readJson<SkillNode[]>('skills.json');
    const challenges = readJson<Challenge[]>('challenges.json');
    const challengeIds = new Set(challenges.map((c) => c.id));

    expect(skills.length).toBeGreaterThanOrEqual(16);

    const ids = new Set(skills.map((s) => s.id));
    expect(ids.size).toBe(skills.length);

    const dimensions = new Set(skills.map((s) => s.dimension));
    for (const dim of DIMENSION_KEYS) {
      expect(dimensions.has(dim), `skills.json 缺少维度: ${dim}`).toBe(true);
    }

    for (const skill of skills) {
      expect([1, 2, 3, 4, 5]).toContain(skill.level);
      expect(['todo', 'learning', 'mastered']).toContain(skill.status);
      expect(skill.title.trim().length).toBeGreaterThan(0);
      expect(skill.description.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(skill.linkedChallenges)).toBe(true);
      for (const linkedId of skill.linkedChallenges) {
        expect(
          challengeIds.has(linkedId),
          `技能节点 ${skill.id} 引用了不存在的挑战 ID: ${linkedId}`
        ).toBe(true);
      }
    }
  });

  it('interview.json has >= 16 unique Q&As covering all 4 categories with complete fields', () => {
    const items = readJson<InterviewItem[]>('interview.json');
    expect(items.length).toBeGreaterThanOrEqual(16);

    const ids = new Set(items.map((i) => i.id));
    expect(ids.size).toBe(items.length);

    const requiredCategories: InterviewCategory[] = ['python', 'llm', 'agent', 'ai-engineering'];
    const presentCategories = new Set(items.map((i) => i.category));
    for (const cat of requiredCategories) {
      expect(presentCategories.has(cat), `interview.json 缺少分类: ${cat}`).toBe(true);
    }

    for (const item of items) {
      expect(['high', 'medium']).toContain(item.frequency);
      expect(item.question.trim().length).toBeGreaterThan(0);
      expect(item.keyPoints.length).toBeGreaterThan(0);
      expect(item.answer.trim().length).toBeGreaterThan(0);
      expect(item.followUps.length).toBeGreaterThan(0);
      expect(item.pitfalls.length).toBeGreaterThan(0);
      expect(Array.isArray(item.relatedNotes)).toBe(true);
    }
  });

  it('sources.json includes all core US/CN frontier labs with valid https URLs', () => {
    const sources = readJson<SourceConfig[]>('sources.json');
    expect(sources.length).toBeGreaterThanOrEqual(9);

    const ids = new Set(sources.map((s) => s.id));
    expect(ids.size).toBe(sources.length);

    for (const src of sources) {
      expect(src.url.startsWith('https://'), `无效 URL: ${src.url}`).toBe(true);
      if (src.feedUrl) {
        expect(src.feedUrl.startsWith('https://'), `无效 feedUrl: ${src.feedUrl}`).toBe(true);
      }
      expect(['rss', 'atom', 'github-releases', 'blog']).toContain(src.type);
      expect(DIMENSION_KEYS).toContain(src.track);
    }

    const combinedText = sources
      .map((s) => `${s.id} ${s.name} ${s.lab}`.toLowerCase())
      .join(' | ');

    const expectedLabs = [
      'anthropic',
      'openai',
      'meta',
      'deepmind',
      'deepseek',
      'qwen',
      'seed',
      'kimi',
    ];
    for (const lab of expectedLabs) {
      expect(combinedText, `sources.json 缺少实验室: ${lab}`).toContain(lab);
    }
    expect(
      combinedText.includes('zhipu') || combinedText.includes('智谱'),
      'sources.json 缺少实验室: Zhipu / 智谱'
    ).toBe(true);
  });

  it('inbox.json, predictions.json, and activity.json parse cleanly with unique IDs/dates', () => {
    const inbox = readJson<InboxItem[]>('inbox.json');
    expect(inbox.length).toBeGreaterThanOrEqual(3);
    expect(new Set(inbox.map((i) => i.id)).size).toBe(inbox.length);
    for (const item of inbox) {
      expect(item.url.startsWith('https://')).toBe(true);
      expect(['unread', 'promoted', 'dismissed']).toContain(item.status);
      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.summary.trim().length).toBeGreaterThan(0);
    }

    const predictions = readJson<Prediction[]>('predictions.json');
    expect(predictions.length).toBeGreaterThanOrEqual(2);
    expect(new Set(predictions.map((p) => p.id)).size).toBe(predictions.length);
    for (const pred of predictions) {
      expect(pred.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(pred.reviewDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(pred.confidence).toBeGreaterThanOrEqual(0);
      expect(pred.confidence).toBeLessThanOrEqual(100);
      expect(['open', 'reviewed']).toContain(pred.status);
      expect(pred.labs.length).toBeGreaterThan(0);
      expect(pred.claim.trim().length).toBeGreaterThan(0);
    }

    const activity = readJson<ActivityEntry[]>('activity.json');
    expect(activity.length).toBeGreaterThanOrEqual(3);
    expect(new Set(activity.map((a) => a.date)).size).toBe(activity.length);
    for (const entry of activity) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.minutes).toBeGreaterThan(0);
      expect(['minimal', 'standard', 'deep']).toContain(entry.mode);
      expect(entry.note.trim().length).toBeGreaterThan(0);
    }
  });

  it('all 4 starter Markdown notes exist in src/content/notes/ with valid frontmatter', () => {
    const expectedFiles = [
      '2026-12-26-meta-openai-2027-self-improvement.md',
      '2026-12-26-us-cn-frontier-labs-framework.md',
      '2026-12-26-mini-agent-runtime-from-scratch.md',
      '2026-12-26-multi-agent-game-dynamic-ontology.md',
    ];

    for (const filename of expectedFiles) {
      const raw = noteModules[`../src/content/notes/${filename}`];
      expect(typeof raw === 'string', `缺少笔记文件: src/content/notes/${filename}`).toBe(true);
      const { frontmatter, body } = parseFrontmatter(raw);

      expect(typeof frontmatter.title).toBe('string');
      expect((frontmatter.title as string).length).toBeGreaterThan(0);
      expect(String(frontmatter.date)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(['intel', 'note', 'blog']).toContain(frontmatter.type);
      expect(['seedling', 'budding', 'evergreen']).toContain(frontmatter.maturity);
      expect(DIMENSION_KEYS).toContain(frontmatter.track);
      expect(Array.isArray(frontmatter.labs)).toBe(true);
      expect((frontmatter.labs as string[]).length).toBeGreaterThan(0);
      expect(Array.isArray(frontmatter.tags)).toBe(true);
      expect((frontmatter.tags as string[]).length).toBeGreaterThan(0);
      expect(typeof frontmatter.summary).toBe('string');
      expect((frontmatter.summary as string).length).toBeGreaterThan(0);
      expect(body.length).toBeGreaterThan(200);
    }
  });
});
