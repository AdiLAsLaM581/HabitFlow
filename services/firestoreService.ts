import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { Frequency, Habit, HabitKind, HabitLog, HabitLogStatus, HabitTier, HabitType, Task, TaskQuadrant, TimeBlock } from '../types';
import { normalizeTitle, titlesCloselyMatch } from './dedupe';
import type { DeduplicatedImportPlan } from './backupImport';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function assertDb() {
  if (!db) throw new Error('Firebase Firestore is not configured.');
  return db;
}

export function generateDocId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const raw = `${prefix}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 128);
}

function sanitizeColor(color?: string): string {
  if (color && HEX_COLOR_REGEX.test(color)) return color;
  return '#2563eb';
}

function sanitizeTime(time?: string): string | undefined {
  if (time && TIME_REGEX.test(time)) return time;
  return undefined;
}

function sanitizeDate(date?: string | null): string | null {
  if (date && DATE_REGEX.test(date)) return date;
  return null;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeId(value?: string): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || !ID_REGEX.test(trimmed)) return undefined;
  return trimmed.slice(0, 128);
}

export interface UserWorkspaceData {
  theme: 'light' | 'dark';
  habits: Habit[];
  logs: HabitLog[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
}

export interface UserProfileBootInfo {
  theme: 'light' | 'dark';
  hasSeededExamples: boolean;
  hasCompletedOnboarding: boolean;
  displayName: string;
  recoveryTokensRemaining: number;
  recoveryTokenMonth: string;
}

export interface SeedSectionResult {
  addedHabits: Habit[];
  addedLogs: HabitLog[];
  addedTasks: Task[];
  addedTimeBlocks: TimeBlock[];
}

export const DEFAULT_MONTHLY_RECOVERY_TOKENS = 2;

export function getDateOffsetStr(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

export function getCurrentMonthStr(): string {
  return new Date().toISOString().slice(0, 7);
}

export function isStreakHabit(habit: Pick<Habit, 'type' | 'name'>): boolean {
  if (habit.type === 'streak') return true;
  if (habit.type === 'instant') return false;
  // Backward-compatible default for legacy INSTANT/TIMER docs
  const lower = habit.name.toLowerCase();
  return (
    lower.includes('wake up') ||
    lower.includes('no screens') ||
    lower.includes('no reels') ||
    lower.includes('no junk') ||
    lower.includes('streak')
  );
}

export async function ensureUserProfileAndDefaults(
  fbUser: FirebaseUser,
  preferredTheme: 'light' | 'dark'
): Promise<UserProfileBootInfo> {
  const firestore = assertDb();
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(firestore, 'users', uid);
  const currentMonth = getCurrentMonthStr();

  const withTokenRetry = async <T>(op: () => Promise<T>): Promise<T> => {
    try {
      return await op();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'permission-denied') {
        await fbUser.getIdToken(true);
        return await op();
      }
      if (code === 'unavailable') {
        await new Promise((resolve) => window.setTimeout(resolve, 600));
        return await op();
      }
      throw error;
    }
  };

  let snap;
  try {
    snap = await withTokenRetry(() => getDoc(userRef));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const fallbackName = (
    fbUser.displayName?.trim() ||
    fbUser.email?.split('@')[0]?.trim() ||
    'Member'
  ).slice(0, 80);
  const email = (fbUser.email || '').trim().slice(0, 254);
  const photoURL = fbUser.photoURL ? fbUser.photoURL.trim().slice(0, 500) : undefined;
  const validHttpsPhoto = photoURL && photoURL.startsWith('https://') ? photoURL : undefined;

  if (!snap.exists()) {
    const profilePayload: Record<string, unknown> = {
      uid,
      email,
      displayName: fallbackName,
      theme: preferredTheme,
      initialized: true,
      hasSeededExamples: false,
      hasCompletedOnboarding: false,
      recoveryTokensRemaining: DEFAULT_MONTHLY_RECOVERY_TOKENS,
      recoveryTokenMonth: currentMonth,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (validHttpsPhoto) {
      profilePayload.photoURL = validHttpsPhoto;
    }
    try {
      await withTokenRetry(() => setDoc(userRef, profilePayload));
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    return {
      theme: preferredTheme,
      hasSeededExamples: false,
      hasCompletedOnboarding: false,
      displayName: fallbackName,
      recoveryTokensRemaining: DEFAULT_MONTHLY_RECOVERY_TOKENS,
      recoveryTokenMonth: currentMonth,
    };
  }

  const existing = snap.data();
  const existingTheme = existing.theme === 'dark' ? 'dark' : 'light';
  const hasSeededExamples = existing.hasSeededExamples === true;
  const hasCompletedOnboarding =
    existing.hasCompletedOnboarding === true || existing.hasSeededExamples === true;
  const nextEmail = (email || (typeof existing.email === 'string' ? existing.email.trim() : '')).slice(0, 254);
  const existingName = typeof existing.displayName === 'string' ? existing.displayName.trim() : '';
  const nextDisplayName = (fbUser.displayName?.trim() || existingName || fallbackName).slice(0, 80);
  const profileChanged =
    nextEmail.length >= 3 &&
    nextDisplayName.length >= 1 &&
    (existing.email !== nextEmail ||
      existing.displayName !== nextDisplayName ||
      Boolean(validHttpsPhoto && existing.photoURL !== validHttpsPhoto));

  if (profileChanged) {
    const updatePayload: Record<string, unknown> = {
      email: nextEmail,
      displayName: nextDisplayName,
      updatedAt: serverTimestamp(),
    };
    if (validHttpsPhoto) {
      updatePayload.photoURL = validHttpsPhoto;
    }
    try {
      await updateDoc(userRef, updatePayload);
    } catch (error) {
      console.warn('Skipping optional profile sync update:', (error as { code?: string })?.code ?? 'unknown');
    }
  }

  // Monthly recovery tokens: initialize or reset when month rolls over (separate update matches firestore.rules affectedKeys)
  const storedMonth = typeof existing.recoveryTokenMonth === 'string' ? existing.recoveryTokenMonth : '';
  const storedTokens =
    typeof existing.recoveryTokensRemaining === 'number' && Number.isInteger(existing.recoveryTokensRemaining)
      ? clampNumber(existing.recoveryTokensRemaining, 0, 5, DEFAULT_MONTHLY_RECOVERY_TOKENS)
      : null;

  let recoveryTokensRemaining = storedTokens ?? DEFAULT_MONTHLY_RECOVERY_TOKENS;
  if (storedMonth !== currentMonth || storedTokens === null) {
    recoveryTokensRemaining = DEFAULT_MONTHLY_RECOVERY_TOKENS;
    try {
      await updateDoc(userRef, {
        recoveryTokensRemaining,
        recoveryTokenMonth: currentMonth,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('Skipping recovery token rollover update:', (error as { code?: string })?.code ?? 'unknown');
    }
  }

  return {
    theme: existingTheme,
    hasSeededExamples,
    hasCompletedOnboarding,
    displayName: nextDisplayName,
    recoveryTokensRemaining,
    recoveryTokenMonth: currentMonth,
  };
}

export async function updateUserDisplayName(
  fbUser: FirebaseUser,
  nextName: string
): Promise<string> {
  const cleanName = nextName.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Display name cannot be empty.');
  }
  const firestore = assertDb();
  const path = `users/${fbUser.uid}`;

  try {
    await Promise.all([
      updateProfile(fbUser, { displayName: cleanName }),
      updateDoc(doc(firestore, 'users', fbUser.uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      }),
    ]);
    return cleanName;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedMissingWorkspaceSections(
  uid: string,
  dateStr: string,
  existing: {
    habits: Habit[];
    logs: HabitLog[];
    tasks: Task[];
    timeBlocks: TimeBlock[];
  },
  options?: { markHasSeeded?: boolean }
): Promise<SeedSectionResult> {
  const firestore = assertDb();
  const cleanDate = sanitizeDate(dateStr) ?? new Date().toISOString().split('T')[0];

  const addedHabits: Habit[] = [];
  const addedLogs: HabitLog[] = [];
  const addedTasks: Task[] = [];
  const addedTimeBlocks: TimeBlock[] = [];

  const needHabits = existing.habits.length === 0;
  const needTasks = existing.tasks.length === 0;
  const needTimeBlocks = existing.timeBlocks.length === 0;
  const shouldMarkSeeded = Boolean(options?.markHasSeeded);

  if (!needHabits && !needTasks && !needTimeBlocks && !shouldMarkSeeded) {
    return { addedHabits, addedLogs, addedTasks, addedTimeBlocks };
  }

  // 1. Seed Dashboard Active Protocols & Streak Habits at Day 1 (all uncompleted) only when habits list is empty
  if (needHabits) {
    addedHabits.push(
      {
        id: generateDocId('habit'),
        userId: uid,
        name: 'No Reels Streak',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        frequency: Frequency.DAILY,
        goalValue: 1,
        icon: '📵',
        color: '#C26B4E',
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: 1,
      },
      {
        id: generateDocId('habit'),
        userId: uid,
        name: 'Wake up at 6:00 AM',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        targetTime: '06:00',
        frequency: Frequency.DAILY,
        goalValue: 1,
        icon: '🌅',
        color: '#C9C1B1',
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: 1,
      },
      {
        id: generateDocId('habit'),
        userId: uid,
        name: 'Morning Exercise & Stretch',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 30,
        frequency: Frequency.DAILY,
        goalValue: 1,
        icon: '🏃',
        color: '#2C3B4D',
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: 1,
      },
      {
        id: generateDocId('habit'),
        userId: uid,
        name: 'Deep Work Session',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 60,
        frequency: Frequency.DAILY,
        goalValue: 1,
        icon: '🎯',
        color: '#3B4F66',
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: 1,
      },
      {
        id: generateDocId('habit'),
        userId: uid,
        name: 'Read 20 Pages',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 20,
        frequency: Frequency.DAILY,
        goalValue: 1,
        icon: '📖',
        color: '#556E8A',
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: 2,
      },
      {
        id: generateDocId('habit'),
        userId: uid,
        name: 'No Screens Before Bed',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        targetTime: '22:30',
        frequency: Frequency.DAILY,
        goalValue: 1,
        icon: '🌙',
        color: '#C26B4E',
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: 2,
      }
    );
  }

  // Habits available to attach time block links (never overwriting existing ones)
  const availableHabits = needHabits ? addedHabits : existing.habits;

  // 2. Clean Day 1 start: do NOT seed past or today completion logs (addedLogs stays empty)

  // 3. Seed Priorities across all 4 quadrants only when tasks list is empty
  if (needTasks) {
    const nowIso = new Date().toISOString();
    addedTasks.push(
      {
        id: generateDocId('task'),
        userId: uid,
        title: 'Finish project proposal draft',
        type: HabitType.TIMER,
        duration: 45,
        quadrant: TaskQuadrant.URGENT_IMPORTANT,
        completed: false,
        createdAt: nowIso,
      },
      {
        id: generateDocId('task'),
        userId: uid,
        title: 'Reply to team email',
        type: HabitType.INSTANT,
        quadrant: TaskQuadrant.URGENT_IMPORTANT,
        completed: false,
        createdAt: nowIso,
      },
      {
        id: generateDocId('task'),
        userId: uid,
        title: 'Plan weekly workout routine',
        type: HabitType.INSTANT,
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        completed: false,
        createdAt: nowIso,
      },
      {
        id: generateDocId('task'),
        userId: uid,
        title: 'Review monthly budget',
        type: HabitType.TIMER,
        duration: 30,
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        completed: false,
        createdAt: nowIso,
      },
      {
        id: generateDocId('task'),
        userId: uid,
        title: 'Order household groceries',
        type: HabitType.INSTANT,
        quadrant: TaskQuadrant.URGENT_NOT_IMPORTANT,
        completed: false,
        createdAt: nowIso,
      },
      {
        id: generateDocId('task'),
        userId: uid,
        title: 'Clean up old desktop files',
        type: HabitType.INSTANT,
        quadrant: TaskQuadrant.NOT_URGENT_NOT_IMPORTANT,
        completed: false,
        createdAt: nowIso,
      }
    );
  }

  // 4. Seed Schedule time blocks only when timeBlocks list is empty
  if (needTimeBlocks) {
    const findHabitId = (needle: string): string | undefined => {
      const lower = needle.toLowerCase();
      return availableHabits.find((h) => h.name.toLowerCase().includes(lower))?.id;
    };

    addedTimeBlocks.push(
      {
        id: generateDocId('block'),
        userId: uid,
        date: cleanDate,
        title: 'Wake up & morning routine',
        startTime: '06:00',
        endTime: '06:30',
        color: '#A35139',
        relatedId: findHabitId('wake up'),
      },
      {
        id: generateDocId('block'),
        userId: uid,
        date: cleanDate,
        title: 'Morning Exercise & Stretch',
        startTime: '06:30',
        endTime: '07:00',
        color: '#2C3B4D',
        relatedId: findHabitId('exercise'),
      },
      {
        id: generateDocId('block'),
        userId: uid,
        date: cleanDate,
        title: 'Deep Work Session',
        startTime: '09:00',
        endTime: '11:00',
        color: '#3B4F66',
        relatedId: findHabitId('deep work'),
      },
      {
        id: generateDocId('block'),
        userId: uid,
        date: cleanDate,
        title: 'Meetings & Emails',
        startTime: '14:00',
        endTime: '15:00',
        color: '#556E8A',
      },
      {
        id: generateDocId('block'),
        userId: uid,
        date: cleanDate,
        title: 'Reading & wind down',
        startTime: '20:00',
        endTime: '20:30',
        color: '#C26B4E',
        relatedId: findHabitId('read'),
      }
    );
  }

  try {
    // Batch 1: habits, tasks, timeBlocks, and optional hasSeededExamples flag
    if (addedHabits.length > 0 || addedTasks.length > 0 || addedTimeBlocks.length > 0 || shouldMarkSeeded) {
      const primaryBatch = writeBatch(firestore);

      for (const h of addedHabits) {
        const payload: Record<string, unknown> = {
          id: h.id,
          userId: uid,
          name: h.name,
          type: h.type,
          frequency: h.frequency,
          goalValue: h.goalValue,
          icon: h.icon,
          color: h.color,
          streak: h.streak,
          bestStreak: Math.max(h.bestStreak ?? h.streak, h.streak),
          lastCompleted: h.lastCompleted,
          tier: h.tier,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (h.inputMode) payload.inputMode = h.inputMode;
        if (h.targetDuration !== undefined) payload.targetDuration = h.targetDuration;
        if (h.targetTime !== undefined) payload.targetTime = h.targetTime;
        primaryBatch.set(doc(firestore, 'users', uid, 'habits', h.id), payload);
      }

      for (const t of addedTasks) {
        const payload: Record<string, unknown> = {
          id: t.id,
          userId: uid,
          title: t.title,
          type: t.type,
          quadrant: t.quadrant,
          completed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (t.duration !== undefined) payload.duration = t.duration;
        primaryBatch.set(doc(firestore, 'users', uid, 'tasks', t.id), payload);
      }

      for (const b of addedTimeBlocks) {
        const payload: Record<string, unknown> = {
          id: b.id,
          userId: uid,
          date: b.date,
          title: b.title,
          startTime: b.startTime,
          endTime: b.endTime,
          color: b.color,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (b.relatedId) payload.relatedId = b.relatedId;
        primaryBatch.set(doc(firestore, 'users', uid, 'timeBlocks', b.id), payload);
      }

      if (shouldMarkSeeded) {
        primaryBatch.update(doc(firestore, 'users', uid), {
          hasSeededExamples: true,
          updatedAt: serverTimestamp(),
        });
      }

      await primaryBatch.commit();
    }

    // Batch 2: logs MUST commit after habits exist so Firestore exists() rule succeeds
    if (addedLogs.length > 0) {
      const logsBatch = writeBatch(firestore);
      for (const l of addedLogs) {
        const payload: Record<string, unknown> = {
          id: l.id,
          userId: uid,
          habitId: l.habitId,
          date: l.date,
          completedAt: l.completedAt,
          completed: true,
          status: l.status ?? 'completed',
          earnedPoints: l.earnedPoints,
          createdAt: serverTimestamp(),
        };
        if (l.actualDuration !== undefined) payload.actualDuration = l.actualDuration;
        logsBatch.set(doc(firestore, 'users', uid, 'logs', l.id), payload);
      }
      await logsBatch.commit();
    }

    return { addedHabits, addedLogs, addedTasks, addedTimeBlocks };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function ensureStarterStreakExamples(
  uid: string,
  existingHabits: Habit[]
): Promise<{ addedHabits: Habit[]; addedLogs: HabitLog[] }> {
  const firestore = assertDb();
  const hasNoReels = existingHabits.some((h) => h.name.toLowerCase().includes('no reels'));
  const hasWakeUp = existingHabits.some((h) => h.name.toLowerCase().includes('wake up'));

  const addedHabits: Habit[] = [];
  const addedLogs: HabitLog[] = [];

  if (!hasNoReels) {
    addedHabits.push({
      id: generateDocId('habit'),
      userId: uid,
      name: 'No Reels Streak',
      type: 'streak',
      inputMode: HabitType.INSTANT,
      frequency: Frequency.DAILY,
      goalValue: 1,
      icon: '📵',
      color: '#C26B4E',
      streak: 0,
      bestStreak: 0,
      lastCompleted: null,
      tier: 1,
    });
  }

  if (!hasWakeUp) {
    addedHabits.push({
      id: generateDocId('habit'),
      userId: uid,
      name: 'Wake up at 6:00 AM',
      type: 'streak',
      inputMode: HabitType.INSTANT,
      targetTime: '06:00',
      frequency: Frequency.DAILY,
      goalValue: 1,
      icon: '🌅',
      color: '#C9C1B1',
      streak: 0,
      bestStreak: 0,
      lastCompleted: null,
      tier: 1,
    });
  }

  if (addedHabits.length === 0) {
    return { addedHabits, addedLogs };
  }

  try {
    // Clean Day 1 start: commit starter streak habits at streak 0 with no backfilled logs
    const habitsBatch = writeBatch(firestore);
    for (const h of addedHabits) {
      const payload: Record<string, unknown> = {
        id: h.id,
        userId: uid,
        name: h.name,
        type: h.type,
        inputMode: h.inputMode ?? HabitType.INSTANT,
        frequency: h.frequency,
        goalValue: h.goalValue,
        icon: h.icon,
        color: h.color,
        streak: 0,
        bestStreak: 0,
        lastCompleted: null,
        tier: h.tier,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (h.targetTime) payload.targetTime = h.targetTime;
      habitsBatch.set(doc(firestore, 'users', uid, 'habits', h.id), payload);
    }
    await habitsBatch.commit();

    return { addedHabits, addedLogs };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/habits`);
  }
}

export async function seedExampleWorkspace(
  uid: string,
  dateStr: string
): Promise<Pick<UserWorkspaceData, 'habits' | 'tasks' | 'timeBlocks'>> {
  const result = await seedMissingWorkspaceSections(
    uid,
    dateStr,
    { habits: [], logs: [], tasks: [], timeBlocks: [] },
    { markHasSeeded: true }
  );
  return {
    habits: result.addedHabits,
    tasks: result.addedTasks,
    timeBlocks: result.addedTimeBlocks,
  };
}

export async function updateUserThemePreference(uid: string, theme: 'light' | 'dark'): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(firestore, 'users', uid), {
      theme,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserWorkspace(uid: string): Promise<Omit<UserWorkspaceData, 'theme'>> {
  const firestore = assertDb();

  const habitsPath = `users/${uid}/habits`;
  const logsPath = `users/${uid}/logs`;
  const tasksPath = `users/${uid}/tasks`;
  const blocksPath = `users/${uid}/timeBlocks`;

  const ninetyDaysAgo = getDateOffsetStr(-90);
  const thirtyDaysAgo = getDateOffsetStr(-30);

  // Single-field indexes only (no composite index required) + strict date/limit bounds
  const [habitsSnap, logsSnap, tasksSnap, blocksSnap] = await Promise.all([
    getDocs(query(collection(firestore, habitsPath), limit(100))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, habitsPath)
    ),
    getDocs(
      query(
        collection(firestore, logsPath),
        where('date', '>=', ninetyDaysAgo),
        orderBy('date', 'desc'),
        limit(500)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, logsPath)),
    getDocs(
      query(
        collection(firestore, tasksPath),
        orderBy('createdAt', 'desc'),
        limit(200)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, tasksPath)),
    getDocs(
      query(
        collection(firestore, blocksPath),
        where('date', '>=', thirtyDaysAgo),
        orderBy('date', 'asc'),
        limit(200)
      )
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, blocksPath)),
  ]);

  const habits: Habit[] = habitsSnap.docs.map((d) => {
    const data = d.data();
    const streakVal = typeof data.streak === 'number' ? data.streak : 0;
    return {
      id: data.id,
      userId: data.userId,
      name: data.name,
      type: data.type as HabitType | HabitKind,
      inputMode:
        data.inputMode === HabitType.TIMER || data.inputMode === HabitType.INSTANT
          ? (data.inputMode as HabitType)
          : undefined,
      targetDuration: typeof data.targetDuration === 'number' ? data.targetDuration : undefined,
      targetTime: typeof data.targetTime === 'string' ? data.targetTime : undefined,
      frequency: data.frequency as Frequency,
      goalValue: typeof data.goalValue === 'number' ? data.goalValue : 1,
      icon: data.icon,
      color: data.color,
      streak: streakVal,
      bestStreak: typeof data.bestStreak === 'number' ? Math.max(data.bestStreak, streakVal) : streakVal,
      lastCompleted: data.lastCompleted ?? null,
      tier: ([1, 2, 3].includes(data.tier) ? data.tier : 1) as HabitTier,
    };
  });

  const logs: HabitLog[] = logsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: data.id,
      userId: data.userId,
      habitId: data.habitId,
      date: data.date,
      completedAt: data.completedAt,
      completed: Boolean(data.completed),
      status: data.status === 'recovered' ? ('recovered' as HabitLogStatus) : ('completed' as HabitLogStatus),
      actualDuration: typeof data.actualDuration === 'number' ? data.actualDuration : undefined,
      earnedPoints: typeof data.earnedPoints === 'number' ? data.earnedPoints : 0,
      penaltyReason: typeof data.penaltyReason === 'string' ? data.penaltyReason : undefined,
      lateMins: typeof data.lateMins === 'number' ? data.lateMins : undefined,
    };
  });

  const tasks: Task[] = tasksSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: data.id,
        userId: data.userId,
        title: data.title,
        type: data.type as HabitType,
        duration: typeof data.duration === 'number' ? data.duration : undefined,
        quadrant: data.quadrant as TaskQuadrant,
        completed: Boolean(data.completed),
        createdAt: typeof data.createdAt?.toDate === 'function'
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString(),
        completedAt: typeof data.completedAt === 'string' ? data.completedAt : undefined,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const timeBlocks: TimeBlock[] = blocksSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: data.id,
      userId: data.userId,
      date: data.date,
      title: data.title,
      startTime: data.startTime,
      endTime: data.endTime,
      color: data.color,
      relatedId: typeof data.relatedId === 'string' && data.relatedId ? data.relatedId : undefined,
      parentId: typeof data.parentId === 'string' && data.parentId ? data.parentId : undefined,
      actualDuration: typeof data.actualDuration === 'number' ? data.actualDuration : undefined,
      completed: typeof data.completed === 'boolean' ? data.completed : undefined,
      isRecurring: data.isRecurring === true,
    };
  });

  return { habits, logs, tasks, timeBlocks };
}

export function doesTimeBlockMatchHabit(block: TimeBlock, habit: Habit, dateStr: string): boolean {
  if (block.date !== dateStr || block.parentId) return false;
  if (block.relatedId && block.relatedId === habit.id) return true;
  const blockTitle = block.title.trim().toLowerCase();
  const habitName = habit.name.trim().toLowerCase();
  if (!blockTitle || !habitName) return false;
  if (blockTitle === habitName) return true;
  if (blockTitle.length >= 4 && habitName.length >= 4) {
    if (blockTitle.includes(habitName) || habitName.includes(blockTitle)) return true;
  }
  return false;
}

export function findMatchingTimeBlocksForHabit(
  blocks: TimeBlock[],
  habit: Habit,
  dateStr: string
): TimeBlock[] {
  return blocks.filter((b) => doesTimeBlockMatchHabit(b, habit, dateStr));
}

export async function createHabit(
  uid: string,
  input: Omit<Habit, 'id' | 'userId' | 'streak' | 'lastCompleted'>,
  presetId?: string
): Promise<Habit> {
  const firestore = assertDb();
  const id = sanitizeId(presetId) ?? generateDocId('habit');
  const path = `users/${uid}/habits/${id}`;

  const cleanHabit: Habit = {
    id,
    userId: uid,
    name: input.name.trim().slice(0, 100),
    type: input.type,
    inputMode: input.inputMode,
    frequency: input.frequency,
    goalValue: clampNumber(input.goalValue, 1, 1000, 1),
    icon: (input.icon || '⚡').trim().slice(0, 16) || '⚡',
    color: sanitizeColor(input.color),
    streak: 0,
    bestStreak: 0,
    lastCompleted: null,
    tier: ([1, 2, 3].includes(input.tier) ? input.tier : 1) as HabitTier,
    targetDuration: input.targetDuration ? clampNumber(Math.round(input.targetDuration), 1, 1440, 30) : undefined,
    targetTime: sanitizeTime(input.targetTime),
  };

  const payload: Record<string, unknown> = {
    id: cleanHabit.id,
    userId: uid,
    name: cleanHabit.name,
    type: cleanHabit.type,
    frequency: cleanHabit.frequency,
    goalValue: cleanHabit.goalValue,
    icon: cleanHabit.icon,
    color: cleanHabit.color,
    streak: 0,
    bestStreak: 0,
    lastCompleted: null,
    tier: cleanHabit.tier,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanHabit.inputMode) payload.inputMode = cleanHabit.inputMode;
  if (cleanHabit.targetDuration !== undefined) payload.targetDuration = cleanHabit.targetDuration;
  if (cleanHabit.targetTime !== undefined) payload.targetTime = cleanHabit.targetTime;

  try {
    await setDoc(doc(firestore, 'users', uid, 'habits', id), payload);
    return cleanHabit;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHabitDetails(
  uid: string,
  habitId: string,
  updates: {
    name: string;
    type: HabitType | HabitKind;
    inputMode?: HabitType;
    tier: HabitTier;
    icon: string;
    color: string;
    targetDuration?: number;
    targetTime?: string;
    frequency?: Frequency;
    goalValue?: number;
  }
): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}/habits/${habitId}`;

  const payload: Record<string, unknown> = {
    name: updates.name.trim().slice(0, 100),
    type: updates.type,
    tier: ([1, 2, 3].includes(updates.tier) ? updates.tier : 1) as HabitTier,
    icon: (updates.icon || '⚡').trim().slice(0, 16) || '⚡',
    color: sanitizeColor(updates.color),
    frequency: updates.frequency ?? Frequency.DAILY,
    goalValue: clampNumber(updates.goalValue, 1, 1000, 1),
    updatedAt: serverTimestamp(),
  };

  if (updates.inputMode) {
    payload.inputMode = updates.inputMode;
  } else {
    payload.inputMode = deleteField();
  }

  if (updates.targetDuration && Number.isFinite(updates.targetDuration) && updates.targetDuration >= 1) {
    payload.targetDuration = clampNumber(Math.round(updates.targetDuration), 1, 1440, 30);
  } else {
    payload.targetDuration = deleteField();
  }

  const validTime = sanitizeTime(updates.targetTime);
  if (validTime) {
    payload.targetTime = validTime;
  } else {
    payload.targetTime = deleteField();
  }

  try {
    await updateDoc(doc(firestore, 'users', uid, 'habits', habitId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeHabit(uid: string, habitId: string): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}/habits/${habitId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'habits', habitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordHabitCompletion(
  uid: string,
  habit: Habit,
  date: string,
  earnedPoints: number,
  actualDuration?: number,
  lateMins?: number,
  penaltyReason?: string,
  presetLogId?: string,
  linkedBlockIds?: string[]
): Promise<HabitLog> {
  const firestore = assertDb();
  const logId = sanitizeId(presetLogId) ?? generateDocId('log');
  const logPath = `users/${uid}/logs/${logId}`;
  const completedAt = new Date().toISOString();

  const logPayload: Record<string, unknown> = {
    id: logId,
    userId: uid,
    habitId: habit.id,
    date: sanitizeDate(date) ?? new Date().toISOString().split('T')[0],
    completedAt,
    completed: true,
    earnedPoints: clampNumber(Math.round(earnedPoints), 0, 500, 2),
    createdAt: serverTimestamp(),
  };

  const cleanDuration = actualDuration !== undefined && Number.isFinite(actualDuration) && actualDuration >= 0
    ? clampNumber(Math.round(actualDuration), 0, 1440, 0)
    : undefined;
  const cleanLate = lateMins !== undefined && Number.isFinite(lateMins) && lateMins >= 0
    ? clampNumber(Math.round(lateMins), 0, 1440, 0)
    : undefined;
  const cleanPenalty = penaltyReason ? penaltyReason.trim().slice(0, 120) : undefined;

  if (cleanDuration !== undefined) logPayload.actualDuration = cleanDuration;
  if (cleanLate !== undefined) logPayload.lateMins = cleanLate;
  if (cleanPenalty) logPayload.penaltyReason = cleanPenalty;

  const nextStreak = clampNumber(habit.streak + 1, 0, 100000, 1);
  const nextBestStreak = Math.max(habit.bestStreak ?? habit.streak, nextStreak);
  logPayload.status = 'completed';

  try {
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'users', uid, 'logs', logId), logPayload);
    batch.update(doc(firestore, 'users', uid, 'habits', habit.id), {
      streak: nextStreak,
      bestStreak: nextBestStreak,
      lastCompleted: logPayload.date,
      updatedAt: serverTimestamp(),
    });
    if (linkedBlockIds && linkedBlockIds.length > 0) {
      const seenBlocks = new Set<string>();
      for (const rawBlockId of linkedBlockIds) {
        const blockId = sanitizeId(rawBlockId);
        if (!blockId || seenBlocks.has(blockId)) continue;
        seenBlocks.add(blockId);
        const blockUpdate: Record<string, unknown> = {
          completed: true,
          updatedAt: serverTimestamp(),
        };
        if (cleanDuration !== undefined) {
          blockUpdate.actualDuration = cleanDuration;
        }
        batch.update(doc(firestore, 'users', uid, 'timeBlocks', blockId), blockUpdate);
      }
    }
    await batch.commit();

    return {
      id: logId,
      userId: uid,
      habitId: habit.id,
      date: logPayload.date as string,
      completedAt,
      completed: true,
      status: 'completed',
      actualDuration: cleanDuration,
      earnedPoints: logPayload.earnedPoints as number,
      penaltyReason: cleanPenalty,
      lateMins: cleanLate,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, logPath);
  }
}

export async function recoverHabitStreak(
  uid: string,
  habit: Habit,
  yesterdayStr: string,
  nextTokensRemaining: number,
  currentMonthStr: string,
  presetLogId?: string
): Promise<HabitLog> {
  const firestore = assertDb();
  const logId = sanitizeId(presetLogId) ?? generateDocId('log');
  const logPath = `users/${uid}/logs/${logId}`;
  const cleanYesterday = sanitizeDate(yesterdayStr) ?? getDateOffsetStr(-1);
  const cleanTokens = clampNumber(Math.round(nextTokensRemaining), 0, 5, 0);
  const completedAt = new Date().toISOString();

  const logPayload: Record<string, unknown> = {
    id: logId,
    userId: uid,
    habitId: habit.id,
    date: cleanYesterday,
    completedAt,
    completed: true,
    status: 'recovered',
    earnedPoints: 0,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(firestore);
    batch.set(doc(firestore, 'users', uid, 'logs', logId), logPayload);
    batch.update(doc(firestore, 'users', uid), {
      recoveryTokensRemaining: cleanTokens,
      recoveryTokenMonth: currentMonthStr,
      updatedAt: serverTimestamp(),
    });
    if (!habit.lastCompleted || habit.lastCompleted < cleanYesterday) {
      batch.update(doc(firestore, 'users', uid, 'habits', habit.id), {
        streak: habit.streak,
        bestStreak: Math.max(habit.bestStreak ?? habit.streak, habit.streak),
        lastCompleted: cleanYesterday,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      id: logId,
      userId: uid,
      habitId: habit.id,
      date: cleanYesterday,
      completedAt,
      completed: true,
      status: 'recovered',
      earnedPoints: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, logPath);
  }
}

export async function undoHabitCompletion(
  uid: string,
  habit: Habit,
  logIds: string[],
  linkedBlockIds?: string[]
): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}/logs`;
  try {
    const batch = writeBatch(firestore);
    for (const logId of logIds) {
      batch.delete(doc(firestore, 'users', uid, 'logs', logId));
    }
    batch.update(doc(firestore, 'users', uid, 'habits', habit.id), {
      streak: Math.max(0, habit.streak - 1),
      lastCompleted: habit.lastCompleted,
      updatedAt: serverTimestamp(),
    });
    if (linkedBlockIds && linkedBlockIds.length > 0) {
      const seenBlocks = new Set<string>();
      for (const rawBlockId of linkedBlockIds) {
        const blockId = sanitizeId(rawBlockId);
        if (!blockId || seenBlocks.has(blockId)) continue;
        seenBlocks.add(blockId);
        batch.update(doc(firestore, 'users', uid, 'timeBlocks', blockId), {
          completed: false,
          actualDuration: deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTask(
  uid: string,
  title: string,
  quadrant: TaskQuadrant,
  type: HabitType = HabitType.INSTANT,
  duration?: number,
  presetId?: string
): Promise<Task> {
  const firestore = assertDb();
  const id = sanitizeId(presetId) ?? generateDocId('task');
  const path = `users/${uid}/tasks/${id}`;
  const cleanTitle = title.trim().slice(0, 160);
  const cleanDuration = duration && Number.isFinite(duration) && duration >= 1
    ? clampNumber(Math.round(duration), 1, 1440, 30)
    : undefined;

  const payload: Record<string, unknown> = {
    id,
    userId: uid,
    title: cleanTitle,
    type,
    quadrant,
    completed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDuration !== undefined) payload.duration = cleanDuration;

  try {
    await setDoc(doc(firestore, 'users', uid, 'tasks', id), payload);
    return {
      id,
      userId: uid,
      title: cleanTitle,
      type,
      duration: cleanDuration,
      quadrant,
      completed: false,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleTaskCompletion(
  uid: string,
  taskId: string,
  nextCompleted: boolean
): Promise<string | undefined> {
  const firestore = assertDb();
  const path = `users/${uid}/tasks/${taskId}`;
  const completedAt = nextCompleted ? new Date().toISOString() : undefined;

  try {
    await updateDoc(doc(firestore, 'users', uid, 'tasks', taskId), {
      completed: nextCompleted,
      completedAt: nextCompleted ? completedAt : deleteField(),
      updatedAt: serverTimestamp(),
    });
    return completedAt;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTask(uid: string, taskId: string): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTimeBlock(
  uid: string,
  input: {
    id?: string;
    date: string;
    title: string;
    startTime: string;
    endTime: string;
    color: string;
    relatedId?: string;
    parentId?: string;
    actualDuration?: number;
    completed?: boolean;
    isRecurring?: boolean;
  },
  isEditOverride?: boolean
): Promise<TimeBlock> {
  const firestore = assertDb();
  const isEdit = isEditOverride ?? Boolean(input.id);
  const id = sanitizeId(input.id) ?? generateDocId('block');
  const path = `users/${uid}/timeBlocks/${id}`;

  const cleanDate = sanitizeDate(input.date) ?? new Date().toISOString().split('T')[0];
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanStart = sanitizeTime(input.startTime) ?? '09:00';
  const cleanEnd = sanitizeTime(input.endTime) ?? '10:00';
  const cleanColor = sanitizeColor(input.color);
  const cleanRelated = sanitizeId(input.relatedId);
  const cleanParent = sanitizeId(input.parentId);
  const cleanActualDuration =
    typeof input.actualDuration === 'number' && Number.isFinite(input.actualDuration) && input.actualDuration >= 0
      ? Math.round(clampNumber(input.actualDuration, 0, 1440, 0))
      : undefined;
  const cleanCompleted = typeof input.completed === 'boolean' ? input.completed : undefined;
  const cleanIsRecurring = typeof input.isRecurring === 'boolean' ? input.isRecurring : undefined;

  try {
    if (isEdit) {
      const updatePayload: Record<string, unknown> = {
        date: cleanDate,
        title: cleanTitle,
        startTime: cleanStart,
        endTime: cleanEnd,
        color: cleanColor,
        relatedId: cleanRelated ?? deleteField(),
        parentId: cleanParent ?? deleteField(),
        updatedAt: serverTimestamp(),
      };
      if (cleanIsRecurring !== undefined) {
        updatePayload.isRecurring = cleanIsRecurring;
      }
      await updateDoc(doc(firestore, 'users', uid, 'timeBlocks', id), updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        id,
        userId: uid,
        date: cleanDate,
        title: cleanTitle,
        startTime: cleanStart,
        endTime: cleanEnd,
        color: cleanColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanRelated) createPayload.relatedId = cleanRelated;
      if (cleanParent) createPayload.parentId = cleanParent;
      if (cleanActualDuration !== undefined) createPayload.actualDuration = cleanActualDuration;
      if (cleanCompleted !== undefined) createPayload.completed = cleanCompleted;
      if (cleanIsRecurring !== undefined) createPayload.isRecurring = cleanIsRecurring;
      await setDoc(doc(firestore, 'users', uid, 'timeBlocks', id), createPayload);
    }

    return {
      id,
      userId: uid,
      date: cleanDate,
      title: cleanTitle,
      startTime: cleanStart,
      endTime: cleanEnd,
      color: cleanColor,
      relatedId: cleanRelated,
      parentId: cleanParent,
      actualDuration: cleanActualDuration,
      completed: cleanCompleted,
      isRecurring: cleanIsRecurring,
    };
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeTimeBlock(uid: string, blockId: string): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}/timeBlocks/${blockId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'timeBlocks', blockId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface GuestMigrationInput {
  habits: Habit[];
  logs: HabitLog[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
  recoveryTokensRemaining: number;
  recoveryTokenMonth: string;
}

export interface GuestMigrationResult {
  addedHabits: Habit[];
  addedLogs: HabitLog[];
  addedTasks: Task[];
  addedTimeBlocks: TimeBlock[];
  migratedCount: number;
}

async function commitBatchedWrites(
  firestore: ReturnType<typeof assertDb>,
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  chunkSize = 400
): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(firestore);
    const slice = ops.slice(i, i + chunkSize);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

/**
 * Safely migrates a guest localStorage workspace into users/{uid}.
 * Preserves existing Firestore docs (deduplicating by normalized key),
 * commits habits/tasks/timeBlocks before logs so firestore.rules exists() passes,
 * and marks hasSeededExamples: true on users/{uid}.
 */
export async function migrateGuestWorkspaceToFirestore(
  uid: string,
  guest: GuestMigrationInput,
  existing: {
    habits: Habit[];
    logs: HabitLog[];
    tasks: Task[];
    timeBlocks: TimeBlock[];
  },
  options?: { markHasSeeded?: boolean }
): Promise<GuestMigrationResult> {
  const firestore = assertDb();

  const existingHabitIds = new Set(existing.habits.map((h) => h.id));
  const existingHabitNameToId = new Map<string, string>();
  for (const h of existing.habits) {
    existingHabitNameToId.set(h.name.trim().toLowerCase(), h.id);
  }

  const existingTaskKeys = new Set(
    existing.tasks.map((t) => `${t.quadrant}__${t.title.trim().toLowerCase()}`)
  );
  const existingBlockKeys = new Set(
    existing.timeBlocks.map(
      (b) => `${b.date}__${b.startTime}__${b.endTime}__${b.title.trim().toLowerCase()}`
    )
  );
  const existingLogKeys = new Set(existing.logs.map((l) => `${l.habitId}__${l.date}`));

  const habitIdMap = new Map<string, string>();
  const taskIdMap = new Map<string, string>();
  const addedHabits: Habit[] = [];
  const addedLogs: HabitLog[] = [];
  const addedTasks: Task[] = [];
  const addedTimeBlocks: TimeBlock[] = [];
  const committedHabitIds = new Set<string>(existingHabitIds);

  const validTypes = new Set<string>([
    HabitType.INSTANT,
    HabitType.TIMER,
    'streak',
    'instant',
  ]);
  const validFrequencies = new Set<string>([
    Frequency.DAILY,
    Frequency.WEEKLY,
    Frequency.MONTHLY,
  ]);
  const validQuadrants = new Set<string>([
    TaskQuadrant.URGENT_IMPORTANT,
    TaskQuadrant.NOT_URGENT_IMPORTANT,
    TaskQuadrant.URGENT_NOT_IMPORTANT,
    TaskQuadrant.NOT_URGENT_NOT_IMPORTANT,
  ]);

  // 1. Prepare habits to migrate
  for (const raw of guest.habits) {
    const cleanName = (raw.name || '').trim().slice(0, 100);
    if (!cleanName) continue;
    const nameKey = cleanName.toLowerCase();

    if (existingHabitIds.has(raw.id)) {
      habitIdMap.set(raw.id, raw.id);
      continue;
    }
    const existingByName = existingHabitNameToId.get(nameKey);
    if (existingByName) {
      habitIdMap.set(raw.id, existingByName);
      continue;
    }

    const newId = sanitizeId(raw.id) ?? generateDocId('habit');
    const cleanStreak = Math.round(clampNumber(raw.streak, 0, 100000, 0));
    const cleanBestStreak = Math.max(
      cleanStreak,
      Math.round(clampNumber(raw.bestStreak ?? cleanStreak, 0, 100000, cleanStreak))
    );
    const cleanDuration =
      typeof raw.targetDuration === 'number' && Number.isFinite(raw.targetDuration) && raw.targetDuration >= 1
        ? Math.round(clampNumber(raw.targetDuration, 1, 1440, 30))
        : undefined;

    const cleanHabit: Habit = {
      id: newId,
      userId: uid,
      name: cleanName,
      type: (validTypes.has(raw.type) ? raw.type : 'instant') as HabitType | HabitKind,
      inputMode:
        raw.inputMode === HabitType.TIMER || raw.inputMode === HabitType.INSTANT
          ? raw.inputMode
          : undefined,
      targetDuration: cleanDuration,
      targetTime: sanitizeTime(raw.targetTime),
      frequency: (validFrequencies.has(raw.frequency) ? raw.frequency : Frequency.DAILY) as Frequency,
      goalValue: Math.round(clampNumber(raw.goalValue, 1, 1000, 1)),
      icon: (raw.icon || '⚡').trim().slice(0, 16) || '⚡',
      color: sanitizeColor(raw.color),
      streak: cleanStreak,
      bestStreak: cleanBestStreak,
      lastCompleted: sanitizeDate(raw.lastCompleted),
      tier: ([1, 2, 3].includes(raw.tier) ? raw.tier : 1) as HabitTier,
    };

    habitIdMap.set(raw.id, newId);
    existingHabitNameToId.set(nameKey, newId);
    committedHabitIds.add(newId);
    addedHabits.push(cleanHabit);
  }

  // 2. Prepare tasks to migrate
  const nowIso = new Date().toISOString();
  for (const raw of guest.tasks) {
    const cleanTitle = (raw.title || '').trim().slice(0, 160);
    if (!cleanTitle) continue;
    const quadrant = (
      validQuadrants.has(raw.quadrant) ? raw.quadrant : TaskQuadrant.NOT_URGENT_IMPORTANT
    ) as TaskQuadrant;
    const taskKey = `${quadrant}__${cleanTitle.toLowerCase()}`;
    if (existingTaskKeys.has(taskKey)) continue;

    const newId = sanitizeId(raw.id) ?? generateDocId('task');
    const cleanDuration =
      typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration >= 1
        ? Math.round(clampNumber(raw.duration, 1, 1440, 30))
        : undefined;
    const cleanCompletedAt =
      raw.completed && typeof raw.completedAt === 'string' && raw.completedAt.length > 0
        ? raw.completedAt.slice(0, 40)
        : undefined;

    const cleanTask: Task = {
      id: newId,
      userId: uid,
      title: cleanTitle,
      type: raw.type === HabitType.TIMER ? HabitType.TIMER : HabitType.INSTANT,
      duration: cleanDuration,
      quadrant,
      completed: Boolean(raw.completed),
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
      completedAt: cleanCompletedAt,
    };

    taskIdMap.set(raw.id, newId);
    existingTaskKeys.add(taskKey);
    addedTasks.push(cleanTask);
  }

  // 3. Prepare timeBlocks to migrate
  for (const raw of guest.timeBlocks) {
    const cleanTitle = (raw.title || '').trim().slice(0, 120);
    const cleanDate = sanitizeDate(raw.date);
    const cleanStart = sanitizeTime(raw.startTime);
    const cleanEnd = sanitizeTime(raw.endTime);
    if (!cleanTitle || !cleanDate || !cleanStart || !cleanEnd || cleanStart >= cleanEnd) continue;

    const blockKey = `${cleanDate}__${cleanStart}__${cleanEnd}__${cleanTitle.toLowerCase()}`;
    if (existingBlockKeys.has(blockKey)) continue;

    const newId = sanitizeId(raw.id) ?? generateDocId('block');
    const remappedRelated = raw.relatedId
      ? habitIdMap.get(raw.relatedId) ?? taskIdMap.get(raw.relatedId) ?? sanitizeId(raw.relatedId)
      : undefined;

    const cleanBlock: TimeBlock = {
      id: newId,
      userId: uid,
      date: cleanDate,
      title: cleanTitle,
      startTime: cleanStart,
      endTime: cleanEnd,
      color: sanitizeColor(raw.color),
      relatedId: remappedRelated,
      parentId: sanitizeId(raw.parentId),
      actualDuration:
        typeof raw.actualDuration === 'number' && Number.isFinite(raw.actualDuration) && raw.actualDuration >= 0
          ? Math.round(clampNumber(raw.actualDuration, 0, 1440, 0))
          : undefined,
      completed: typeof raw.completed === 'boolean' ? raw.completed : undefined,
      isRecurring: typeof raw.isRecurring === 'boolean' ? raw.isRecurring : undefined,
    };

    existingBlockKeys.add(blockKey);
    addedTimeBlocks.push(cleanBlock);
  }

  // 4. Prepare logs referencing valid committed/existing habit IDs
  for (const raw of guest.logs) {
    const targetHabitId = habitIdMap.get(raw.habitId);
    if (!targetHabitId || !committedHabitIds.has(targetHabitId)) continue;
    const cleanDate = sanitizeDate(raw.date);
    if (!cleanDate) continue;

    const logKey = `${targetHabitId}__${cleanDate}`;
    if (existingLogKeys.has(logKey)) continue;

    const newId = sanitizeId(raw.id) ?? generateDocId('log');
    const cleanCompletedAt =
      typeof raw.completedAt === 'string' && raw.completedAt.length >= 1
        ? raw.completedAt.slice(0, 40)
        : `${cleanDate}T09:00:00.000Z`;
    const cleanDuration =
      typeof raw.actualDuration === 'number' && Number.isFinite(raw.actualDuration) && raw.actualDuration >= 0
        ? Math.round(clampNumber(raw.actualDuration, 0, 1440, 0))
        : undefined;
    const cleanLate =
      typeof raw.lateMins === 'number' && Number.isFinite(raw.lateMins) && raw.lateMins >= 0
        ? Math.round(clampNumber(raw.lateMins, 0, 1440, 0))
        : undefined;
    const cleanPenalty =
      typeof raw.penaltyReason === 'string' && raw.penaltyReason.trim()
        ? raw.penaltyReason.trim().slice(0, 120)
        : undefined;

    const cleanLog: HabitLog = {
      id: newId,
      userId: uid,
      habitId: targetHabitId,
      date: cleanDate,
      completedAt: cleanCompletedAt,
      completed: true,
      status: raw.status === 'recovered' ? 'recovered' : 'completed',
      actualDuration: cleanDuration,
      earnedPoints: Math.round(clampNumber(raw.earnedPoints, 0, 500, 0)),
      penaltyReason: cleanPenalty,
      lateMins: cleanLate,
    };

    existingLogKeys.add(logKey);
    addedLogs.push(cleanLog);
  }

  try {
    // Batch phase 1: habits, tasks, timeBlocks (and hasSeededExamples flag)
    const primaryOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    for (const h of addedHabits) {
      const payload: Record<string, unknown> = {
        id: h.id,
        userId: uid,
        name: h.name,
        type: h.type,
        frequency: h.frequency,
        goalValue: h.goalValue,
        icon: h.icon,
        color: h.color,
        streak: h.streak,
        bestStreak: h.bestStreak ?? h.streak,
        lastCompleted: h.lastCompleted,
        tier: h.tier,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (h.inputMode) payload.inputMode = h.inputMode;
      if (h.targetDuration !== undefined) payload.targetDuration = h.targetDuration;
      if (h.targetTime !== undefined) payload.targetTime = h.targetTime;
      primaryOps.push((batch) => batch.set(doc(firestore, 'users', uid, 'habits', h.id), payload));
    }

    for (const t of addedTasks) {
      const payload: Record<string, unknown> = {
        id: t.id,
        userId: uid,
        title: t.title,
        type: t.type,
        quadrant: t.quadrant,
        completed: t.completed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (t.duration !== undefined) payload.duration = t.duration;
      if (t.completedAt) payload.completedAt = t.completedAt;
      primaryOps.push((batch) => batch.set(doc(firestore, 'users', uid, 'tasks', t.id), payload));
    }

    for (const b of addedTimeBlocks) {
      const payload: Record<string, unknown> = {
        id: b.id,
        userId: uid,
        date: b.date,
        title: b.title,
        startTime: b.startTime,
        endTime: b.endTime,
        color: b.color,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (b.relatedId) payload.relatedId = b.relatedId;
      if (b.parentId) payload.parentId = b.parentId;
      if (b.actualDuration !== undefined) payload.actualDuration = b.actualDuration;
      if (b.completed !== undefined) payload.completed = b.completed;
      if (b.isRecurring !== undefined) payload.isRecurring = b.isRecurring;
      primaryOps.push((batch) =>
        batch.set(doc(firestore, 'users', uid, 'timeBlocks', b.id), payload)
      );
    }

    if (options?.markHasSeeded) {
      primaryOps.push((batch) =>
        batch.update(doc(firestore, 'users', uid), {
          hasSeededExamples: true,
          updatedAt: serverTimestamp(),
        })
      );
    }

    if (primaryOps.length > 0) {
      await commitBatchedWrites(firestore, primaryOps);
    }

    // Batch phase 2: logs MUST commit after habits exist so firestore.rules exists() succeeds
    if (addedLogs.length > 0) {
      const logOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const l of addedLogs) {
        const payload: Record<string, unknown> = {
          id: l.id,
          userId: uid,
          habitId: l.habitId,
          date: l.date,
          completedAt: l.completedAt,
          completed: true,
          status: l.status ?? 'completed',
          earnedPoints: l.earnedPoints,
          createdAt: serverTimestamp(),
        };
        if (l.actualDuration !== undefined) payload.actualDuration = l.actualDuration;
        if (l.penaltyReason) payload.penaltyReason = l.penaltyReason;
        if (l.lateMins !== undefined) payload.lateMins = l.lateMins;
        logOps.push((batch) => batch.set(doc(firestore, 'users', uid, 'logs', l.id), payload));
      }
      await commitBatchedWrites(firestore, logOps);
    }

    return {
      addedHabits,
      addedLogs,
      addedTasks,
      addedTimeBlocks,
      migratedCount:
        addedHabits.length + addedLogs.length + addedTasks.length + addedTimeBlocks.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function markOnboardingCompleted(
  uid: string,
  options?: { markHasSeeded?: boolean }
): Promise<void> {
  const firestore = assertDb();
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    hasCompletedOnboarding: true,
    updatedAt: serverTimestamp(),
  };
  if (options?.markHasSeeded) {
    payload.hasSeededExamples = true;
  }
  try {
    await updateDoc(doc(firestore, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function applyGoalTemplatesToWorkspace(
  uid: string,
  dateStr: string,
  selected: {
    habits: Array<{
      key: string;
      name: string;
      type: 'streak' | 'instant';
      inputMode: HabitType;
      targetDuration?: number;
      targetTime?: string;
      tier: HabitTier;
      icon: string;
      color: string;
    }>;
    tasks: Array<{
      title: string;
      quadrant: TaskQuadrant;
      type: HabitType;
      duration?: number;
    }>;
    blocks: Array<{
      title: string;
      startTime: string;
      endTime: string;
      color: string;
      habitKey?: string;
      isRecurring: boolean;
    }>;
  },
  existing: {
    habits: Habit[];
    tasks: Task[];
    timeBlocks: TimeBlock[];
  },
  options?: { markOnboarding?: boolean }
): Promise<{
  addedHabits: Habit[];
  addedTasks: Task[];
  addedTimeBlocks: TimeBlock[];
}> {
  const firestore = assertDb();
  const cleanDate = sanitizeDate(dateStr) ?? new Date().toISOString().split('T')[0];

  const existingHabitsSnapshot: Habit[] = [...existing.habits];
  const existingTaskKeys = new Set(
    existing.tasks.map((t) => `${t.quadrant}__${normalizeTitle(t.title)}`)
  );
  const existingBlockKeys = new Set(
    existing.timeBlocks.map(
      (b) => `${b.startTime}__${normalizeTitle(b.title)}`
    )
  );

  const habitKeyToId = new Map<string, string>();
  const addedHabits: Habit[] = [];
  const addedTasks: Task[] = [];
  const addedTimeBlocks: TimeBlock[] = [];

  for (const raw of selected.habits) {
    const cleanName = raw.name.trim().slice(0, 100);
    if (!cleanName) continue;
    const matchedHabit = existingHabitsSnapshot.find((h) =>
      titlesCloselyMatch(h.name, cleanName)
    );
    if (matchedHabit) {
      habitKeyToId.set(raw.key, matchedHabit.id);
      continue;
    }

    const id = generateDocId('habit');
    const cleanHabit: Habit = {
      id,
      userId: uid,
      name: cleanName,
      type: raw.type,
      inputMode: raw.inputMode,
      targetDuration: raw.targetDuration
        ? Math.round(clampNumber(raw.targetDuration, 1, 1440, 30))
        : undefined,
      targetTime: sanitizeTime(raw.targetTime),
      frequency: Frequency.DAILY,
      goalValue: 1,
      icon: (raw.icon || '⚡').trim().slice(0, 16) || '⚡',
      color: sanitizeColor(raw.color),
      streak: 0,
      bestStreak: 0,
      lastCompleted: null,
      tier: ([1, 2, 3].includes(raw.tier) ? raw.tier : 1) as HabitTier,
    };

    existingHabitsSnapshot.push(cleanHabit);
    habitKeyToId.set(raw.key, id);
    addedHabits.push(cleanHabit);
  }

  const nowIso = new Date().toISOString();
  for (const raw of selected.tasks) {
    const cleanTitle = raw.title.trim().slice(0, 160);
    if (!cleanTitle) continue;
    const taskKey = `${raw.quadrant}__${normalizeTitle(cleanTitle)}`;
    if (existingTaskKeys.has(taskKey)) continue;

    const cleanTask: Task = {
      id: generateDocId('task'),
      userId: uid,
      title: cleanTitle,
      type: raw.type,
      duration: raw.duration
        ? Math.round(clampNumber(raw.duration, 1, 1440, 30))
        : undefined,
      quadrant: raw.quadrant,
      completed: false,
      createdAt: nowIso,
    };
    existingTaskKeys.add(taskKey);
    addedTasks.push(cleanTask);
  }

  for (const raw of selected.blocks) {
    const cleanTitle = raw.title.trim().slice(0, 120);
    const cleanStart = sanitizeTime(raw.startTime) ?? '09:00';
    const cleanEnd = sanitizeTime(raw.endTime) ?? '10:00';
    if (!cleanTitle || cleanStart >= cleanEnd) continue;
    const blockKey = `${cleanStart}__${normalizeTitle(cleanTitle)}`;
    if (existingBlockKeys.has(blockKey)) continue;

    const linkedId = raw.habitKey ? habitKeyToId.get(raw.habitKey) : undefined;
    const cleanBlock: TimeBlock = {
      id: generateDocId('block'),
      userId: uid,
      date: cleanDate,
      title: cleanTitle,
      startTime: cleanStart,
      endTime: cleanEnd,
      color: sanitizeColor(raw.color),
      relatedId: linkedId,
      isRecurring: Boolean(raw.isRecurring),
    };
    existingBlockKeys.add(blockKey);
    addedTimeBlocks.push(cleanBlock);
  }

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const h of addedHabits) {
    const payload: Record<string, unknown> = {
      id: h.id,
      userId: uid,
      name: h.name,
      type: h.type,
      frequency: h.frequency,
      goalValue: h.goalValue,
      icon: h.icon,
      color: h.color,
      streak: 0,
      bestStreak: 0,
      lastCompleted: null,
      tier: h.tier,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (h.inputMode) payload.inputMode = h.inputMode;
    if (h.targetDuration !== undefined) payload.targetDuration = h.targetDuration;
    if (h.targetTime !== undefined) payload.targetTime = h.targetTime;
    ops.push((batch) => batch.set(doc(firestore, 'users', uid, 'habits', h.id), payload));
  }

  for (const t of addedTasks) {
    const payload: Record<string, unknown> = {
      id: t.id,
      userId: uid,
      title: t.title,
      type: t.type,
      quadrant: t.quadrant,
      completed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (t.duration !== undefined) payload.duration = t.duration;
    ops.push((batch) => batch.set(doc(firestore, 'users', uid, 'tasks', t.id), payload));
  }

  for (const b of addedTimeBlocks) {
    const payload: Record<string, unknown> = {
      id: b.id,
      userId: uid,
      date: b.date,
      title: b.title,
      startTime: b.startTime,
      endTime: b.endTime,
      color: b.color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (b.relatedId) payload.relatedId = b.relatedId;
    if (b.isRecurring !== undefined) payload.isRecurring = b.isRecurring;
    ops.push((batch) => batch.set(doc(firestore, 'users', uid, 'timeBlocks', b.id), payload));
  }

  if (options?.markOnboarding) {
    ops.push((batch) =>
      batch.update(doc(firestore, 'users', uid), {
        hasCompletedOnboarding: true,
        hasSeededExamples: true,
        updatedAt: serverTimestamp(),
      })
    );
  }

  try {
    if (ops.length > 0) {
      await commitBatchedWrites(firestore, ops);
    }
    return { addedHabits, addedTasks, addedTimeBlocks };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function deleteDuplicateHabits(
  uid: string,
  habitIds: string[]
): Promise<void> {
  if (habitIds.length === 0) return;
  const firestore = assertDb();
  const validIds = habitIds.filter((id) => ID_REGEX.test(id));
  if (validIds.length === 0) return;
  const ops = validIds.map(
    (id) => (batch: ReturnType<typeof writeBatch>) =>
      batch.delete(doc(firestore, 'users', uid, 'habits', id))
  );
  try {
    await commitBatchedWrites(firestore, ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/habits`);
  }
}

/**
 * Commits a validated, deduplicated backup plan into users/{uid}.
 * Habits, tasks, and timeBlocks are committed BEFORE logs so firestore.rules
 * exists(/users/{uid}/habits/{habitId}) passes on every imported log.
 */
export async function commitImportedBackupToFirestore(
  uid: string,
  plan: DeduplicatedImportPlan
): Promise<void> {
  const firestore = assertDb();
  const primaryOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const h of plan.addedHabits) {
    const payload: Record<string, unknown> = {
      id: h.id,
      userId: uid,
      name: h.name,
      type: h.type,
      frequency: h.frequency,
      goalValue: h.goalValue,
      icon: h.icon,
      color: sanitizeColor(h.color),
      streak: Math.max(0, Math.round(h.streak)),
      bestStreak: Math.max(Math.round(h.bestStreak ?? h.streak), Math.round(h.streak)),
      lastCompleted: sanitizeDate(h.lastCompleted ?? undefined) ?? null,
      tier: ([1, 2, 3].includes(h.tier) ? h.tier : 1) as HabitTier,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (h.inputMode) payload.inputMode = h.inputMode;
    if (h.targetDuration !== undefined) payload.targetDuration = Math.round(clampNumber(h.targetDuration, 1, 1440, 30));
    if (h.targetTime !== undefined) {
      const cleanTime = sanitizeTime(h.targetTime);
      if (cleanTime) payload.targetTime = cleanTime;
    }
    primaryOps.push((batch) => batch.set(doc(firestore, 'users', uid, 'habits', h.id), payload));
  }

  for (const t of plan.addedTasks) {
    const payload: Record<string, unknown> = {
      id: t.id,
      userId: uid,
      title: t.title,
      type: t.type,
      quadrant: t.quadrant,
      completed: Boolean(t.completed),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (t.duration !== undefined) payload.duration = Math.round(clampNumber(t.duration, 1, 1440, 30));
    if (t.completed && t.completedAt) payload.completedAt = t.completedAt.slice(0, 40);
    primaryOps.push((batch) => batch.set(doc(firestore, 'users', uid, 'tasks', t.id), payload));
  }

  for (const b of plan.addedTimeBlocks) {
    const payload: Record<string, unknown> = {
      id: b.id,
      userId: uid,
      date: b.date,
      title: b.title,
      startTime: b.startTime,
      endTime: b.endTime,
      color: sanitizeColor(b.color),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (b.relatedId && ID_REGEX.test(b.relatedId)) payload.relatedId = b.relatedId;
    if (b.parentId && ID_REGEX.test(b.parentId)) payload.parentId = b.parentId;
    if (b.actualDuration !== undefined) payload.actualDuration = Math.round(clampNumber(b.actualDuration, 0, 1440, 0));
    if (b.completed !== undefined) payload.completed = Boolean(b.completed);
    if (b.isRecurring !== undefined) payload.isRecurring = Boolean(b.isRecurring);
    primaryOps.push((batch) => batch.set(doc(firestore, 'users', uid, 'timeBlocks', b.id), payload));
  }

  if (
    plan.addedHabits.length > 0 ||
    plan.addedTasks.length > 0 ||
    plan.addedTimeBlocks.length > 0
  ) {
    primaryOps.push((batch) =>
      batch.update(doc(firestore, 'users', uid), {
        hasCompletedOnboarding: true,
        hasSeededExamples: true,
        updatedAt: serverTimestamp(),
      })
    );
  }

  try {
    if (primaryOps.length > 0) {
      await commitBatchedWrites(firestore, primaryOps);
    }

    if (plan.addedLogs.length > 0) {
      const logOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = plan.addedLogs.map(
        (l) => {
          const payload: Record<string, unknown> = {
            id: l.id,
            userId: uid,
            habitId: l.habitId,
            date: l.date,
            completedAt: l.completedAt.slice(0, 40),
            completed: true,
            earnedPoints: Math.round(clampNumber(l.earnedPoints, 0, 500, 10)),
            createdAt: serverTimestamp(),
          };
          if (l.status) payload.status = l.status;
          if (l.actualDuration !== undefined) {
            payload.actualDuration = Math.round(clampNumber(l.actualDuration, 0, 1440, 0));
          }
          if (l.penaltyReason) payload.penaltyReason = l.penaltyReason.slice(0, 120);
          if (l.lateMins !== undefined) {
            payload.lateMins = Math.round(clampNumber(l.lateMins, 0, 1440, 0));
          }
          return (batch: ReturnType<typeof writeBatch>) =>
            batch.set(doc(firestore, 'users', uid, 'logs', l.id), payload);
        }
      );
      await commitBatchedWrites(firestore, logOps);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

async function deleteSubcollectionDocs(
  firestore: ReturnType<typeof assertDb>,
  uid: string,
  subcollection: 'logs' | 'habits' | 'tasks' | 'timeBlocks'
): Promise<void> {
  const colRef = collection(firestore, 'users', uid, subcollection);
  while (true) {
    const snap = await getDocs(query(colRef, limit(400)));
    if (snap.empty) break;
    const batch = writeBatch(firestore);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    if (snap.size < 400) break;
  }
}

/**
 * Deletes all habits, logs, tasks, and timeBlocks under users/{uid}
 * while preserving the user profile & auth account, and resets onboarding.
 */
export async function resetUserWorkspace(uid: string): Promise<void> {
  const firestore = assertDb();
  try {
    await deleteSubcollectionDocs(firestore, uid, 'logs');
    await deleteSubcollectionDocs(firestore, uid, 'habits');
    await deleteSubcollectionDocs(firestore, uid, 'tasks');
    await deleteSubcollectionDocs(firestore, uid, 'timeBlocks');
    await updateDoc(doc(firestore, 'users', uid), {
      hasCompletedOnboarding: false,
      hasSeededExamples: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

/**
 * Permanently removes all Firestore subcollection documents and the users/{uid} profile document.
 */
export async function deleteAllUserFirestoreData(uid: string): Promise<void> {
  const firestore = assertDb();
  try {
    await deleteSubcollectionDocs(firestore, uid, 'logs');
    await deleteSubcollectionDocs(firestore, uid, 'habits');
    await deleteSubcollectionDocs(firestore, uid, 'tasks');
    await deleteSubcollectionDocs(firestore, uid, 'timeBlocks');
    await deleteDoc(doc(firestore, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}


