import {
  Frequency,
  Habit,
  HabitKind,
  HabitLog,
  HabitTier,
  HabitType,
  Task,
  TaskQuadrant,
  TimeBlock,
} from '../types';
import {
  DEFAULT_MONTHLY_RECOVERY_TOKENS,
  generateDocId,
  getCurrentMonthStr,
} from './firestoreService';

export const GUEST_STORAGE_KEY = 'hf_guest_workspace_v2';
export const GUEST_USER_ID = 'guest_local';
export const MAX_GUEST_ACTIONS = 5;

export const GUEST_STATIC_QUOTE =
  'Discipline is choosing between what you want now and what you want most.';

export interface GuestWorkspace {
  version: 1;
  guestActionCount: number;
  habits: Habit[];
  logs: HabitLog[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
  recoveryTokensRemaining: number;
  recoveryTokenMonth: string;
}

export function createStarterGuestWorkspace(dateStr?: string): GuestWorkspace {
  const cleanDate =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : new Date().toISOString().split('T')[0];
  const currentMonth = getCurrentMonthStr();
  const nowIso = new Date().toISOString();

  const habits: Habit[] = [
    {
      id: generateDocId('habit'),
      userId: GUEST_USER_ID,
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
      userId: GUEST_USER_ID,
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
      userId: GUEST_USER_ID,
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
    },
    {
      id: generateDocId('habit'),
      userId: GUEST_USER_ID,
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
      userId: GUEST_USER_ID,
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
      userId: GUEST_USER_ID,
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
  ];

  // Clean Day 1 start: no past or today completion logs
  const logs: HabitLog[] = [];

  const tasks: Task[] = [
    {
      id: generateDocId('task'),
      userId: GUEST_USER_ID,
      title: 'Finish project proposal draft',
      type: HabitType.TIMER,
      duration: 45,
      quadrant: TaskQuadrant.URGENT_IMPORTANT,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: generateDocId('task'),
      userId: GUEST_USER_ID,
      title: 'Reply to team email',
      type: HabitType.INSTANT,
      quadrant: TaskQuadrant.URGENT_IMPORTANT,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: generateDocId('task'),
      userId: GUEST_USER_ID,
      title: 'Plan weekly workout routine',
      type: HabitType.INSTANT,
      quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: generateDocId('task'),
      userId: GUEST_USER_ID,
      title: 'Review monthly budget',
      type: HabitType.TIMER,
      duration: 30,
      quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: generateDocId('task'),
      userId: GUEST_USER_ID,
      title: 'Order household groceries',
      type: HabitType.INSTANT,
      quadrant: TaskQuadrant.URGENT_NOT_IMPORTANT,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: generateDocId('task'),
      userId: GUEST_USER_ID,
      title: 'Clean up old desktop files',
      type: HabitType.INSTANT,
      quadrant: TaskQuadrant.NOT_URGENT_NOT_IMPORTANT,
      completed: false,
      createdAt: nowIso,
    },
  ];

  const findHabitId = (needle: string): string | undefined => {
    const lower = needle.toLowerCase();
    return habits.find((h) => h.name.toLowerCase().includes(lower))?.id;
  };

  const timeBlocks: TimeBlock[] = [
    {
      id: generateDocId('block'),
      userId: GUEST_USER_ID,
      date: cleanDate,
      title: 'Wake up & morning routine',
      startTime: '06:00',
      endTime: '06:30',
      color: '#A35139',
      relatedId: findHabitId('wake up'),
    },
    {
      id: generateDocId('block'),
      userId: GUEST_USER_ID,
      date: cleanDate,
      title: 'Morning Exercise & Stretch',
      startTime: '06:30',
      endTime: '07:00',
      color: '#2C3B4D',
      relatedId: findHabitId('exercise'),
    },
    {
      id: generateDocId('block'),
      userId: GUEST_USER_ID,
      date: cleanDate,
      title: 'Deep Work Session',
      startTime: '09:00',
      endTime: '11:00',
      color: '#3B4F66',
      relatedId: findHabitId('deep work'),
    },
    {
      id: generateDocId('block'),
      userId: GUEST_USER_ID,
      date: cleanDate,
      title: 'Meetings & Emails',
      startTime: '14:00',
      endTime: '15:00',
      color: '#556E8A',
    },
    {
      id: generateDocId('block'),
      userId: GUEST_USER_ID,
      date: cleanDate,
      title: 'Reading & wind down',
      startTime: '20:00',
      endTime: '20:30',
      color: '#C26B4E',
      relatedId: findHabitId('read'),
    },
  ];

  return {
    version: 1,
    guestActionCount: 0,
    habits,
    logs,
    tasks,
    timeBlocks,
    recoveryTokensRemaining: DEFAULT_MONTHLY_RECOVERY_TOKENS,
    recoveryTokenMonth: currentMonth,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidHabitEntry(value: unknown): value is Habit {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.type === 'streak' ||
      value.type === 'instant' ||
      value.type === HabitType.INSTANT ||
      value.type === HabitType.TIMER) &&
    typeof value.color === 'string' &&
    typeof value.streak === 'number'
  );
}

function parseGuestWorkspace(raw: string | null): GuestWorkspace | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return null;

    const currentMonth = getCurrentMonthStr();
    const storedMonth =
      typeof parsed.recoveryTokenMonth === 'string' && /^\d{4}-\d{2}$/.test(parsed.recoveryTokenMonth)
        ? parsed.recoveryTokenMonth
        : currentMonth;
    const rawTokens =
      typeof parsed.recoveryTokensRemaining === 'number' && Number.isFinite(parsed.recoveryTokensRemaining)
        ? Math.max(0, Math.min(5, Math.round(parsed.recoveryTokensRemaining)))
        : DEFAULT_MONTHLY_RECOVERY_TOKENS;
    const recoveryTokensRemaining =
      storedMonth === currentMonth ? rawTokens : DEFAULT_MONTHLY_RECOVERY_TOKENS;

    const rawCount =
      typeof parsed.guestActionCount === 'number' && Number.isFinite(parsed.guestActionCount)
        ? Math.max(0, Math.min(MAX_GUEST_ACTIONS, Math.floor(parsed.guestActionCount)))
        : 0;

    const habits = Array.isArray(parsed.habits) ? parsed.habits.filter(isValidHabitEntry) : [];
    const logs = Array.isArray(parsed.logs)
      ? (parsed.logs.filter(
          (l): l is HabitLog =>
            isRecord(l) &&
            typeof l.id === 'string' &&
            typeof l.habitId === 'string' &&
            typeof l.date === 'string'
        ) as HabitLog[])
      : [];
    const tasks = Array.isArray(parsed.tasks)
      ? (parsed.tasks.filter(
          (t): t is Task =>
            isRecord(t) &&
            typeof t.id === 'string' &&
            typeof t.title === 'string' &&
            typeof t.quadrant === 'string'
        ) as Task[])
      : [];
    const timeBlocks = Array.isArray(parsed.timeBlocks)
      ? (parsed.timeBlocks.filter(
          (b): b is TimeBlock =>
            isRecord(b) &&
            typeof b.id === 'string' &&
            typeof b.title === 'string' &&
            typeof b.date === 'string' &&
            typeof b.startTime === 'string' &&
            typeof b.endTime === 'string'
        ) as TimeBlock[])
      : [];

    // Ensure normalized habit fields
    const normalizedHabits: Habit[] = habits.map((h) => ({
      ...h,
      type: h.type as HabitType | HabitKind,
      tier: ([1, 2, 3].includes(h.tier) ? h.tier : 1) as HabitTier,
      streak: Math.max(0, Math.round(h.streak)),
      bestStreak: Math.max(Math.round(h.bestStreak ?? h.streak), Math.round(h.streak)),
      lastCompleted: typeof h.lastCompleted === 'string' ? h.lastCompleted : null,
    }));

    return {
      version: 1,
      guestActionCount: rawCount,
      habits: normalizedHabits,
      logs,
      tasks,
      timeBlocks,
      recoveryTokensRemaining,
      recoveryTokenMonth: currentMonth,
    };
  } catch {
    return null;
  }
}

export function loadRawGuestWorkspace(): GuestWorkspace | null {
  try {
    return parseGuestWorkspace(localStorage.getItem(GUEST_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function createEmptyGuestWorkspace(): GuestWorkspace {
  return {
    version: 1,
    guestActionCount: 0,
    habits: [],
    logs: [],
    tasks: [],
    timeBlocks: [],
    recoveryTokensRemaining: DEFAULT_MONTHLY_RECOVERY_TOKENS,
    recoveryTokenMonth: getCurrentMonthStr(),
  };
}

export function loadGuestWorkspace(_dateStr?: string): GuestWorkspace {
  const existing = loadRawGuestWorkspace();
  if (existing) return existing;
  const empty = createEmptyGuestWorkspace();
  saveGuestWorkspace(empty);
  return empty;
}

export function saveGuestWorkspace(workspace: GuestWorkspace): void {
  try {
    const safe: GuestWorkspace = {
      ...workspace,
      version: 1,
      guestActionCount: Math.max(0, Math.min(MAX_GUEST_ACTIONS, Math.floor(workspace.guestActionCount))),
      recoveryTokensRemaining: Math.max(0, Math.min(5, Math.round(workspace.recoveryTokensRemaining))),
    };
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function clearGuestWorkspace(): void {
  try {
    localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasGuestProgressToMigrate(workspace: GuestWorkspace | null): boolean {
  return Boolean(workspace && workspace.guestActionCount > 0);
}
