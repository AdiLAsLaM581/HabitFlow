import {
  Frequency,
  Habit,
  HabitKind,
  HabitLog,
  HabitLogStatus,
  HabitTier,
  HabitType,
  Task,
  TaskQuadrant,
  TimeBlock,
} from '../types';
import { normalizeTitle, titlesCloselyMatch } from './dedupe';
import { generateDocId } from './firestoreService';

const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_QUADRANTS = new Set<string>([
  TaskQuadrant.URGENT_IMPORTANT,
  TaskQuadrant.NOT_URGENT_IMPORTANT,
  TaskQuadrant.URGENT_NOT_IMPORTANT,
  TaskQuadrant.NOT_URGENT_NOT_IMPORTANT,
]);

const VALID_FREQUENCIES = new Set<string>([
  Frequency.DAILY,
  Frequency.WEEKLY,
  Frequency.MONTHLY,
]);

export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const MAX_IMPORT_ITEMS_PER_COLLECTION = 2000;

export interface ParsedBackupPayload {
  habits: Habit[];
  logs: HabitLog[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
}

export interface DeduplicatedImportPlan {
  addedHabits: Habit[];
  addedLogs: HabitLog[];
  addedTasks: Task[];
  addedTimeBlocks: TimeBlock[];
  skippedCount: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeId(raw: unknown, prefix: string): string {
  if (typeof raw === 'string' && ID_REGEX.test(raw)) return raw;
  return generateDocId(prefix);
}

function sanitizeColor(raw: unknown, fallback = '#2C3B4D'): string {
  if (typeof raw === 'string' && HEX_COLOR_REGEX.test(raw)) return raw;
  return fallback;
}

function sanitizeDate(raw: unknown): string | undefined {
  if (typeof raw === 'string' && DATE_REGEX.test(raw)) return raw;
  return undefined;
}

function sanitizeTime(raw: unknown): string | undefined {
  if (typeof raw === 'string' && TIME_REGEX.test(raw)) return raw;
  return undefined;
}

/**
 * Strictly parses and validates an untrusted HabitFlow JSON backup file.
 * Forces userId = targetUid and rejects malformed or oversized payloads.
 */
export function parseAndValidateBackupJson(
  rawJson: string,
  targetUid: string
): ParsedBackupPayload {
  if (rawJson.length > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file is too large (max 5 MB).');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!isRecord(parsed)) {
    throw new Error('Invalid HabitFlow backup format.');
  }

  const hasAnyArray =
    Array.isArray(parsed.habits) ||
    Array.isArray(parsed.logs) ||
    Array.isArray(parsed.tasks) ||
    Array.isArray(parsed.timeBlocks);

  if (!hasAnyArray) {
    throw new Error('This file does not contain HabitFlow backup data (habits, logs, tasks, or timeBlocks).');
  }

  const habits: Habit[] = [];
  if (Array.isArray(parsed.habits)) {
    for (const item of parsed.habits.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
      if (!isRecord(item) || typeof item.name !== 'string') continue;
      const cleanName = item.name.trim().slice(0, 100);
      if (!cleanName) continue;

      const rawType = item.type;
      const type: HabitType | HabitKind =
        rawType === 'streak' || rawType === 'instant' || rawType === HabitType.INSTANT || rawType === HabitType.TIMER
          ? rawType
          : 'instant';

      const inputMode: HabitType =
        item.inputMode === HabitType.TIMER || rawType === HabitType.TIMER
          ? HabitType.TIMER
          : HabitType.INSTANT;

      const freqStr = typeof item.frequency === 'string' ? item.frequency : '';
      const frequency = (VALID_FREQUENCIES.has(freqStr) ? freqStr : Frequency.DAILY) as Frequency;

      const tier = ([1, 2, 3].includes(Number(item.tier)) ? Number(item.tier) : 1) as HabitTier;
      const streak = clampInt(item.streak, 0, 100000, 0);
      const bestStreak = Math.max(streak, clampInt(item.bestStreak, 0, 100000, streak));
      const targetDuration =
        typeof item.targetDuration === 'number' && Number.isFinite(item.targetDuration) && item.targetDuration > 0
          ? clampInt(item.targetDuration, 1, 1440, 30)
          : undefined;
      const targetTime = sanitizeTime(item.targetTime);
      const lastCompleted = sanitizeDate(item.lastCompleted) ?? null;
      const icon =
        typeof item.icon === 'string' && item.icon.trim().length > 0
          ? item.icon.trim().slice(0, 16)
          : type === 'streak'
            ? '🔥'
            : '⚡';

      habits.push({
        id: sanitizeId(item.id, 'habit'),
        userId: targetUid,
        name: cleanName,
        type,
        inputMode,
        targetDuration,
        targetTime,
        frequency,
        goalValue: clampInt(item.goalValue, 1, 1000, 1),
        icon,
        color: sanitizeColor(item.color, type === 'streak' ? '#C26B4E' : '#2C3B4D'),
        streak,
        bestStreak,
        lastCompleted,
        tier,
      });
    }
  }

  const logs: HabitLog[] = [];
  if (Array.isArray(parsed.logs)) {
    for (const item of parsed.logs.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
      if (!isRecord(item) || typeof item.habitId !== 'string' || !ID_REGEX.test(item.habitId)) continue;
      const date = sanitizeDate(item.date);
      if (!date) continue;

      const completedAt =
        typeof item.completedAt === 'string' && item.completedAt.trim().length > 0
          ? item.completedAt.trim().slice(0, 40)
          : new Date(`${date}T12:00:00.000Z`).toISOString();

      const status: HabitLogStatus | undefined =
        item.status === 'recovered' ? 'recovered' : item.status === 'completed' ? 'completed' : undefined;

      logs.push({
        id: sanitizeId(item.id, 'log'),
        userId: targetUid,
        habitId: item.habitId,
        date,
        completedAt,
        completed: true,
        status,
        actualDuration:
          typeof item.actualDuration === 'number' && Number.isFinite(item.actualDuration) && item.actualDuration >= 0
            ? clampInt(item.actualDuration, 0, 1440, 0)
            : undefined,
        earnedPoints: clampInt(item.earnedPoints, 0, 500, 10),
        penaltyReason:
          typeof item.penaltyReason === 'string' ? item.penaltyReason.trim().slice(0, 120) : undefined,
        lateMins:
          typeof item.lateMins === 'number' && Number.isFinite(item.lateMins) && item.lateMins >= 0
            ? clampInt(item.lateMins, 0, 1440, 0)
            : undefined,
      });
    }
  }

  const tasks: Task[] = [];
  if (Array.isArray(parsed.tasks)) {
    const nowIso = new Date().toISOString();
    for (const item of parsed.tasks.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
      if (!isRecord(item) || typeof item.title !== 'string') continue;
      const cleanTitle = item.title.trim().slice(0, 160);
      if (!cleanTitle) continue;

      const quadrantStr = typeof item.quadrant === 'string' ? item.quadrant : '';
      const quadrant = (
        VALID_QUADRANTS.has(quadrantStr) ? quadrantStr : TaskQuadrant.NOT_URGENT_IMPORTANT
      ) as TaskQuadrant;

      const type: HabitType = item.type === HabitType.TIMER ? HabitType.TIMER : HabitType.INSTANT;
      const duration =
        typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
          ? clampInt(item.duration, 1, 1440, 30)
          : undefined;

      const completed = Boolean(item.completed);
      const completedAt =
        completed && typeof item.completedAt === 'string'
          ? item.completedAt.trim().slice(0, 40)
          : undefined;

      tasks.push({
        id: sanitizeId(item.id, 'task'),
        userId: targetUid,
        title: cleanTitle,
        type,
        duration,
        quadrant,
        completed,
        createdAt:
          typeof item.createdAt === 'string' && item.createdAt.length <= 40
            ? item.createdAt
            : nowIso,
        completedAt,
      });
    }
  }

  const timeBlocks: TimeBlock[] = [];
  if (Array.isArray(parsed.timeBlocks)) {
    for (const item of parsed.timeBlocks.slice(0, MAX_IMPORT_ITEMS_PER_COLLECTION)) {
      if (!isRecord(item) || typeof item.title !== 'string') continue;
      const cleanTitle = item.title.trim().slice(0, 120);
      const date = sanitizeDate(item.date);
      const startTime = sanitizeTime(item.startTime);
      const endTime = sanitizeTime(item.endTime);
      if (!cleanTitle || !date || !startTime || !endTime || startTime >= endTime) continue;

      const relatedId =
        typeof item.relatedId === 'string' && ID_REGEX.test(item.relatedId)
          ? item.relatedId
          : undefined;
      const parentId =
        typeof item.parentId === 'string' && ID_REGEX.test(item.parentId)
          ? item.parentId
          : undefined;

      timeBlocks.push({
        id: sanitizeId(item.id, 'block'),
        userId: targetUid,
        date,
        title: cleanTitle,
        startTime,
        endTime,
        color: sanitizeColor(item.color, '#2C3B4D'),
        relatedId,
        parentId,
        actualDuration:
          typeof item.actualDuration === 'number' && Number.isFinite(item.actualDuration) && item.actualDuration >= 0
            ? clampInt(item.actualDuration, 0, 1440, 0)
            : undefined,
        completed: typeof item.completed === 'boolean' ? item.completed : undefined,
        isRecurring: typeof item.isRecurring === 'boolean' ? item.isRecurring : undefined,
      });
    }
  }

  return { habits, logs, tasks, timeBlocks };
}

/**
 * Builds a deduplicated import plan against existing workspace records,
 * skipping duplicate IDs and normalized/close-matching titles while remapping
 * logs & timeBlock links to the canonical habit ID.
 */
export function buildDeduplicatedImportPlan(
  targetUid: string,
  backup: ParsedBackupPayload,
  existing: {
    habits: Habit[];
    logs: HabitLog[];
    tasks: Task[];
    timeBlocks: TimeBlock[];
  }
): DeduplicatedImportPlan {
  const allHabits: Habit[] = [...existing.habits];
  const habitIds = new Set(existing.habits.map((h) => h.id));
  const habitIdRemap = new Map<string, string>();
  const addedHabits: Habit[] = [];
  let skippedCount = 0;

  for (const raw of backup.habits) {
    if (habitIds.has(raw.id)) {
      habitIdRemap.set(raw.id, raw.id);
      skippedCount++;
      continue;
    }
    const matchingHabit = allHabits.find((h) => titlesCloselyMatch(h.name, raw.name));
    if (matchingHabit) {
      habitIdRemap.set(raw.id, matchingHabit.id);
      skippedCount++;
      continue;
    }
    const nextHabit: Habit = { ...raw, userId: targetUid };
    allHabits.push(nextHabit);
    habitIds.add(nextHabit.id);
    habitIdRemap.set(raw.id, nextHabit.id);
    addedHabits.push(nextHabit);
  }

  const existingLogIds = new Set(existing.logs.map((l) => l.id));
  const existingLogKeys = new Set(existing.logs.map((l) => `${l.habitId}__${l.date}`));
  const addedLogs: HabitLog[] = [];

  for (const raw of backup.logs) {
    const mappedHabitId = habitIdRemap.get(raw.habitId) ?? (habitIds.has(raw.habitId) ? raw.habitId : null);
    if (!mappedHabitId) {
      skippedCount++;
      continue;
    }
    const key = `${mappedHabitId}__${raw.date}`;
    if (existingLogIds.has(raw.id) || existingLogKeys.has(key)) {
      skippedCount++;
      continue;
    }
    const nextLog: HabitLog = {
      ...raw,
      userId: targetUid,
      habitId: mappedHabitId,
    };
    existingLogIds.add(nextLog.id);
    existingLogKeys.add(key);
    addedLogs.push(nextLog);
  }

  const existingTaskIds = new Set(existing.tasks.map((t) => t.id));
  const existingTaskKeys = new Set(
    existing.tasks.map((t) => `${t.quadrant}__${normalizeTitle(t.title)}`)
  );
  const addedTasks: Task[] = [];

  for (const raw of backup.tasks) {
    const key = `${raw.quadrant}__${normalizeTitle(raw.title)}`;
    if (existingTaskIds.has(raw.id) || existingTaskKeys.has(key)) {
      skippedCount++;
      continue;
    }
    const nextTask: Task = { ...raw, userId: targetUid };
    existingTaskIds.add(nextTask.id);
    existingTaskKeys.add(key);
    addedTasks.push(nextTask);
  }

  const existingBlockIds = new Set(existing.timeBlocks.map((b) => b.id));
  const existingBlockKeys = new Set(
    existing.timeBlocks.map((b) => `${b.date}__${b.startTime}__${normalizeTitle(b.title)}`)
  );
  const addedTimeBlocks: TimeBlock[] = [];

  for (const raw of backup.timeBlocks) {
    const key = `${raw.date}__${raw.startTime}__${normalizeTitle(raw.title)}`;
    if (existingBlockIds.has(raw.id) || existingBlockKeys.has(key)) {
      skippedCount++;
      continue;
    }
    const remappedRelatedId = raw.relatedId
      ? habitIdRemap.get(raw.relatedId) ??
        (existingTaskIds.has(raw.relatedId) ? raw.relatedId : undefined)
      : undefined;

    const nextBlock: TimeBlock = {
      ...raw,
      userId: targetUid,
      relatedId: remappedRelatedId,
    };
    existingBlockIds.add(nextBlock.id);
    existingBlockKeys.add(key);
    addedTimeBlocks.push(nextBlock);
  }

  return { addedHabits, addedLogs, addedTasks, addedTimeBlocks, skippedCount };
}
