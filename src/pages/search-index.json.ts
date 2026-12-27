import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import challengesRaw from '../data/challenges.json';
import interviewRaw from '../data/interview.json';
import skillsRaw from '../data/skills.json';
import {
  DIMENSION_LABELS,
  type Challenge,
  type InterviewCategory,
  type InterviewItem,
  type NoteType,
  type SearchDocument,
  type SkillNode,
} from '../lib/types';

export const prerender = true;

const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  intel: '情报',
  note: '笔记',
  blog: '博客',
};

const INTERVIEW_CATEGORY_LABELS: Record<InterviewCategory, string> = {
  python: 'Python 底层',
  agent: 'Agent 工程',
  llm: 'LLM 原理',
  'ai-engineering': 'AI 工程化',
};

function stripMarkdown(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const GET: APIRoute = async () => {
  const notes = await getCollection('notes');
  const interviews = interviewRaw as InterviewItem[];
  const challenges = challengesRaw as Challenge[];
  const skills = skillsRaw as SkillNode[];

  const docs: SearchDocument[] = [];

  for (const entry of notes) {
    const typeLabel = NOTE_TYPE_LABELS[entry.data.type];
    const tags = Array.from(new Set([...entry.data.tags, ...entry.data.labs, typeLabel]));
    docs.push({
      id: `note:${entry.id}`,
      kind: 'note',
      title: entry.data.title,
      summary: entry.data.summary,
      url: `/garden/${entry.id}`,
      tags,
      meta: `${typeLabel} · ${entry.data.date}`,
      body: stripMarkdown(entry.body ?? '').slice(0, 1800),
    });
  }

  for (const item of interviews) {
    const categoryLabel = INTERVIEW_CATEGORY_LABELS[item.category];
    const freqLabel = item.frequency === 'high' ? '高频' : '中频';
    docs.push({
      id: `interview:${item.id}`,
      kind: 'interview',
      title: item.question,
      summary: item.keyPoints.slice(0, 2).join('；'),
      url: `/interview#${item.id}`,
      tags: [categoryLabel, freqLabel, item.category],
      meta: `面试八股 · ${categoryLabel} · ${freqLabel}`,
      body: stripMarkdown(
        [...item.keyPoints, item.answer, ...item.followUps, ...item.pitfalls].join(' ')
      ).slice(0, 1500),
    });
  }

  for (const challenge of challenges) {
    const dimLabel = DIMENSION_LABELS[challenge.dimension];
    docs.push({
      id: `challenge:${challenge.id}`,
      kind: 'challenge',
      title: challenge.title,
      summary: challenge.scenario,
      url: `/eval#${challenge.id}`,
      tags: [dimLabel, challenge.dimension, `难度${challenge.difficulty}`],
      meta: `实战评测 · ${dimLabel} · 难度 ${challenge.difficulty}/5`,
      body: [
        challenge.scenario,
        ...challenge.requirements,
        ...challenge.prompts.map((p) => p.label),
      ].join(' '),
    });
  }

  for (const skill of skills) {
    const dimLabel = DIMENSION_LABELS[skill.dimension];
    docs.push({
      id: `skill:${skill.id}`,
      kind: 'skill',
      title: skill.title,
      summary: skill.description,
      url: `/skills#${skill.id}`,
      tags: [dimLabel, skill.dimension, `L${skill.level}`],
      meta: `技能节点 · ${dimLabel} · L${skill.level}`,
      body: skill.description,
    });
  }

  return new Response(JSON.stringify(docs), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
