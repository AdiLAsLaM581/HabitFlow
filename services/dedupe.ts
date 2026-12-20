import { Habit, HabitLog } from '../types';

const TRAILING_NOISE_WORDS = new Set([
  'streak',
  'streaks',
  'habit',
  'habits',
  'session',
  'sessions',
  'protocol',
  'protocols',
  'routine',
  'routines',
]);

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'of',
  'for',
  'to',
  'in',
  'on',
  'at',
  'with',
  'my',
  'daily',
]);

export function normalizeTitle(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[/&\-–—_,.:;!?()[\]{}'"`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const words = cleaned.split(' ').filter(Boolean);
  while (words.length > 1 && TRAILING_NOISE_WORDS.has(words[words.length - 1])) {
    words.pop();
  }
  return words.join(' ');
}

function stemToken(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ies') && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 4) return token.slice(0, -1);
  return token;
}

function extractCoreTokens(raw: string): string[] {
  const norm = normalizeTitle(raw);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(' ')
        .filter((w) => w.length > 0 && !STOP_WORDS.has(w))
        .map(stemToken)
    )
  );
}

/**
 * Returns true if two titles are exact normalized duplicates or very close variants
 * (e.g., "No Reels Streak" vs "No Reels / Doomscrolling", "Deep Work" vs "Morning Deep Work Session").
 */
export function titlesCloselyMatch(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const tokensA = extractCoreTokens(a);
  const tokensB = extractCoreTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  if (tokensA.length === tokensB.length && tokensA.every((t) => tokensB.includes(t))) {
    return true;
  }

  const shorter = tokensA.length <= tokensB.length ? tokensA : tokensB;
  const longer = tokensA.length <= tokensB.length ? tokensB : tokensA;
  const longerSet = new Set(longer);
  const intersectionCount = shorter.filter((t) => longerSet.has(t)).length;

  // Subset match requires at least 2 meaningful shared words to avoid false positives like "Morning X" vs "Morning Y"
  if (shorter.length >= 2 && intersectionCount === shorter.length) {
    return true;
  }

  const unionCount = tokensA.length + tokensB.length - intersectionCount;
  if (unionCount >= 2 && intersectionCount / unionCount >= 0.75) {
    return true;
  }

  return false;
}

export function findMatchingHabit(
  habits: Habit[],
  candidateName: string,
  excludeId?: string
): Habit | null {
  if (!normalizeTitle(candidateName)) return null;
  return (
    habits.find((h) => h.id !== excludeId && titlesCloselyMatch(h.name, candidateName)) ?? null
  );
}

export interface DedupeResult {
  keep: Habit[];
  removed: Habit[];
  removeIds: string[];
  /** Maps removed habitId -> kept canonical habitId */
  idRemap: Map<string, string>;
}

/**
 * Groups duplicate / closely matching habits and keeps the strongest copy
 * (highest streak -> most logs -> highest bestStreak -> has lastCompleted -> earliest).
 */
export function deduplicateHabits(habits: Habit[], logs: HabitLog[]): DedupeResult {
  const logCounts = new Map<string, number>();
  for (const log of logs) {
    logCounts.set(log.habitId, (logCounts.get(log.habitId) ?? 0) + 1);
  }

  const clusters: Habit[][] = [];
  for (const habit of habits) {
    const match = clusters.find((cluster) =>
      cluster.some((member) => titlesCloselyMatch(member.name, habit.name))
    );
    if (match) {
      match.push(habit);
    } else {
      clusters.push([habit]);
    }
  }

  const keep: Habit[] = [];
  const removed: Habit[] = [];
  const removeIds: string[] = [];
  const idRemap = new Map<string, string>();

  const scoreHabit = (h: Habit): [number, number, number, number] => [
    Math.max(0, h.streak || 0),
    logCounts.get(h.id) ?? 0,
    Math.max(0, h.bestStreak || 0),
    h.lastCompleted ? 1 : 0,
  ];

  const compareScore = (a: Habit, b: Habit): number => {
    const sa = scoreHabit(a);
    const sb = scoreHabit(b);
    for (let i = 0; i < sa.length; i++) {
      if (sa[i] !== sb[i]) return sb[i] - sa[i];
    }
    return 0;
  };

  for (const cluster of clusters) {
    if (cluster.length === 1) {
      keep.push(cluster[0]);
      continue;
    }
    const sorted = [...cluster].sort(compareScore);
    const winner = sorted[0];
    keep.push(winner);
    for (let i = 1; i < sorted.length; i++) {
      const loser = sorted[i];
      removed.push(loser);
      removeIds.push(loser.id);
      idRemap.set(loser.id, winner.id);
    }
  }

  return { keep, removed, removeIds, idRemap };
}
