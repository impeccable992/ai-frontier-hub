import type {
  ActivityEntry,
  EvalRecord,
  InboxItem,
  LocalDeltaState,
  MasteryStatus,
  Prediction,
  ProfileData,
  SkillNode,
  SkillStatus,
} from './types';

export const LOCAL_DELTA_STORAGE_KEY = 'ai-frontier-hub:local-delta:v1';

export function createEmptyLocalDelta(): LocalDeltaState {
  return {
    evalRecords: [],
    activity: [],
    skillOverrides: {},
    predictions: [],
    interviewMastery: {},
    inboxStatusOverrides: {},
    challengeDrafts: {},
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function loadLocalDelta(): LocalDeltaState {
  const storage = getStorage();
  if (!storage) {
    return createEmptyLocalDelta();
  }

  try {
    const raw = storage.getItem(LOCAL_DELTA_STORAGE_KEY);
    if (!raw) {
      return createEmptyLocalDelta();
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return createEmptyLocalDelta();
    }

    return {
      evalRecords: Array.isArray(parsed.evalRecords)
        ? (parsed.evalRecords as EvalRecord[])
        : [],
      activity: Array.isArray(parsed.activity)
        ? (parsed.activity as ActivityEntry[])
        : [],
      skillOverrides: isPlainObject(parsed.skillOverrides)
        ? (parsed.skillOverrides as Record<string, SkillStatus>)
        : {},
      predictions: Array.isArray(parsed.predictions)
        ? (parsed.predictions as Prediction[])
        : [],
      interviewMastery: isPlainObject(parsed.interviewMastery)
        ? (parsed.interviewMastery as Record<string, MasteryStatus>)
        : {},
      inboxStatusOverrides: isPlainObject(parsed.inboxStatusOverrides)
        ? (parsed.inboxStatusOverrides as Record<string, InboxItem['status']>)
        : {},
      challengeDrafts: isPlainObject(parsed.challengeDrafts)
        ? (parsed.challengeDrafts as Record<string, Record<string, string>>)
        : {},
    };
  } catch {
    return createEmptyLocalDelta();
  }
}

export function saveLocalDelta(delta: LocalDeltaState): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }

  try {
    storage.setItem(LOCAL_DELTA_STORAGE_KEY, JSON.stringify(delta));
  } catch {
    // 忽略隐私模式或配额超限导致的存储异常
  }
}

export function mergeRecords(archived: EvalRecord[], local: EvalRecord[]): EvalRecord[] {
  const map = new Map<string, EvalRecord>();

  for (const record of archived) {
    map.set(`${record.challengeId}:${record.date}`, record);
  }

  for (const record of local) {
    map.set(`${record.challengeId}:${record.date}`, record);
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function mergeActivity(
  archived: ActivityEntry[],
  local: ActivityEntry[]
): ActivityEntry[] {
  const map = new Map<string, ActivityEntry>();

  for (const entry of archived) {
    map.set(entry.date, entry);
  }

  for (const entry of local) {
    map.set(entry.date, entry);
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function mergeSkills(
  archived: SkillNode[],
  localOverrides: Record<string, SkillStatus>
): SkillNode[] {
  return archived.map((node) => {
    const override = localOverrides[node.id];
    if (!override) {
      return { ...node };
    }
    return {
      ...node,
      status: override,
    };
  });
}

export function mergePredictions(archived: Prediction[], local: Prediction[]): Prediction[] {
  const map = new Map<string, Prediction>();

  for (const prediction of archived) {
    map.set(prediction.id, prediction);
  }

  for (const prediction of local) {
    map.set(prediction.id, prediction);
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function countUnsyncedChanges(delta: LocalDeltaState): number {
  return (
    delta.evalRecords.length +
    delta.activity.length +
    Object.keys(delta.skillOverrides).length +
    delta.predictions.length +
    Object.keys(delta.interviewMastery).length +
    Object.keys(delta.inboxStatusOverrides).length
  );
}

export function buildExportPayloads(
  repo: {
    profile: ProfileData;
    activity: ActivityEntry[];
    skills: SkillNode[];
    predictions: Prediction[];
  },
  delta: LocalDeltaState
): {
  profile: ProfileData;
  activity: ActivityEntry[];
  skills: SkillNode[];
  predictions: Prediction[];
} {
  return {
    profile: {
      ...repo.profile,
      baseline: { ...repo.profile.baseline },
      records: mergeRecords(repo.profile.records, delta.evalRecords),
    },
    activity: mergeActivity(repo.activity, delta.activity),
    skills: mergeSkills(repo.skills, delta.skillOverrides),
    predictions: mergePredictions(repo.predictions, delta.predictions),
  };
}
