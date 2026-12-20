import { Habit, HabitLog, Task, TimeBlock } from '../types';

export interface WorkspaceCacheSnapshot {
  version: 1;
  savedAt: number;
  habits: Habit[];
  logs: HabitLog[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
  displayName?: string;
  recoveryTokensRemaining?: number;
  theme?: 'light' | 'dark';
}

const CACHE_PREFIX = 'hf_workspace_cache_v1_';

export const getWorkspaceCacheKey = (uid: string): string => `${CACHE_PREFIX}${uid}`;

export function loadWorkspaceCache(uid: string): WorkspaceCacheSnapshot | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(getWorkspaceCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceCacheSnapshot> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.habits) ||
      !Array.isArray(parsed.logs) ||
      !Array.isArray(parsed.tasks) ||
      !Array.isArray(parsed.timeBlocks)
    ) {
      return null;
    }
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      habits: parsed.habits,
      logs: parsed.logs,
      tasks: parsed.tasks,
      timeBlocks: parsed.timeBlocks,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : undefined,
      recoveryTokensRemaining:
        typeof parsed.recoveryTokensRemaining === 'number'
          ? parsed.recoveryTokensRemaining
          : undefined,
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : undefined,
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceCache(
  uid: string,
  snapshot: Omit<WorkspaceCacheSnapshot, 'version' | 'savedAt'>
): void {
  if (!uid) return;
  try {
    const payload: WorkspaceCacheSnapshot = {
      version: 1,
      savedAt: Date.now(),
      habits: snapshot.habits,
      logs: snapshot.logs,
      tasks: snapshot.tasks,
      timeBlocks: snapshot.timeBlocks,
      displayName: snapshot.displayName,
      recoveryTokensRemaining: snapshot.recoveryTokensRemaining,
      theme: snapshot.theme,
    };
    localStorage.setItem(getWorkspaceCacheKey(uid), JSON.stringify(payload));
  } catch {
    // Ignore quota or privacy storage errors cleanly
  }
}

export function clearWorkspaceCache(uid?: string): void {
  try {
    if (uid) {
      localStorage.removeItem(getWorkspaceCacheKey(uid));
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

const MOTIVATION_CACHE_PREFIX = 'hf_motivation_';

export function clearMotivationCache(uid?: string): void {
  try {
    const prefix = uid ? `${MOTIVATION_CACHE_PREFIX}${uid}_` : MOTIVATION_CACHE_PREFIX;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}
