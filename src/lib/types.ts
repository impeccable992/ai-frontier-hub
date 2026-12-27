export type DimensionKey = 'coding' | 'architecture' | 'domain' | 'frontier';

export const DIMENSION_KEYS: readonly DimensionKey[] = [
  'coding',
  'architecture',
  'domain',
  'frontier',
] as const;

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  coding: '核心编码与底层实现',
  architecture: '系统架构设计',
  domain: 'Agent / 博弈 / 动态本体深度',
  frontier: '前沿判断与行业洞察',
};

export const INITIAL_BASELINE: Record<DimensionKey, number> = {
  domain: 3.2,
  frontier: 3.0,
  coding: 2.6,
  architecture: 2.5,
};

export type MaturityLevel = 'seedling' | 'budding' | 'evergreen';

export type NoteType = 'intel' | 'note' | 'blog';

export type TrackKey = 'frontier' | 'domain' | 'architecture' | 'coding';

export interface RubricCriterion {
  criterion: string;
  weight: number;
  description: string;
}

export interface RubricScore {
  criterion: string;
  score: number;
  comment: string;
}

export interface EvalRecord {
  challengeId: string;
  date: string;
  dimension: DimensionKey;
  rubricScores: RubricScore[];
  overallScore: number;
  strengths: string[];
  gaps: string[];
  nextAction: string;
}

export interface ProfileData {
  baseline: Record<DimensionKey, number>;
  records: EvalRecord[];
  updatedAt?: string;
}

export type SkillStatus = 'todo' | 'learning' | 'mastered';

export interface SkillNode {
  id: string;
  dimension: DimensionKey;
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  description: string;
  status: SkillStatus;
  linkedChallenges: string[];
  linkedNotes?: string[];
  linkedInterviews?: string[];
}

export interface ChallengePromptSection {
  id: string;
  label: string;
  placeholder?: string;
  hint?: string;
}

export interface Challenge {
  id: string;
  title: string;
  dimension: DimensionKey;
  difficulty: 1 | 2 | 3 | 4 | 5;
  type: DimensionKey;
  estimatedMinutes: number;
  scenario: string;
  requirements: string[];
  prompts: ChallengePromptSection[];
  rubric: RubricCriterion[];
}

export interface Prediction {
  id: string;
  date: string;
  topic: string;
  labs: string[];
  claim: string;
  confidence: number;
  reviewDate: string;
  status: 'open' | 'reviewed';
  outcome?: string;
  calibrationScore?: number;
}

export type ActivityMode = 'minimal' | 'standard' | 'deep';

export interface ActivityEntry {
  date: string;
  minutes: number;
  mode: ActivityMode;
  note: string;
}

export type InterviewCategory = 'python' | 'agent' | 'llm' | 'ai-engineering';

export type MasteryStatus = 'unknown' | 'fuzzy' | 'mastered';

export interface InterviewItem {
  id: string;
  category: InterviewCategory;
  frequency: 'high' | 'medium';
  question: string;
  keyPoints: string[];
  answer: string;
  followUps: string[];
  pitfalls: string[];
  relatedNotes: string[];
}

export interface SourceConfig {
  id: string;
  name: string;
  lab: string;
  type: 'rss' | 'atom' | 'github-releases' | 'blog';
  url: string;
  feedUrl?: string;
  track: TrackKey;
  priority?: 'core' | 'watch';
  description?: string;
}

export interface InboxItem {
  id: string;
  title: string;
  titleZh?: string;
  lab: string;
  sourceName: string;
  url: string;
  publishedAt: string;
  summary: string;
  status: 'unread' | 'promoted' | 'dismissed';
}

export interface AuthorProfile {
  name: string;
  role: string;
  bio: string;
  location?: string;
  focusAreas: string[];
  links: {
    github?: string;
    zhihu?: string;
    email?: string;
    website?: string;
  };
}

export interface SearchDocument {
  id: string;
  kind: 'note' | 'interview' | 'challenge' | 'skill';
  title: string;
  summary: string;
  url: string;
  tags: string[];
  meta?: string;
  body?: string;
}

export interface LocalDeltaState {
  evalRecords: EvalRecord[];
  activity: ActivityEntry[];
  skillOverrides: Record<string, SkillStatus>;
  predictions: Prediction[];
  interviewMastery: Record<string, MasteryStatus>;
  inboxStatusOverrides: Record<string, InboxItem['status']>;
  challengeDrafts: Record<string, Record<string, string>>;
}
