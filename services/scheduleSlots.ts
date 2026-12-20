import { TimeBlock } from '../types';
import { normalizeTitle } from './dedupe';

export interface SuggestedSlot {
  startTime: string;
  endTime: string;
  label: string;
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const total = timeToMinutes(hhmm);
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function computeDurationMinutes(startTime: string, endTime: string): number {
  return timeToMinutes(endTime) - timeToMinutes(startTime);
}

/**
 * Returns top-level schedule blocks active on `dateStr` (direct blocks plus non-overridden
 * recurring daily routines originating from earlier dates).
 */
export function getActiveBlocksForDate(
  blocks: TimeBlock[],
  dateStr: string,
  excludeIds?: Set<string>
): TimeBlock[] {
  const direct = blocks.filter(
    (b) => !b.parentId && b.date === dateStr && !(excludeIds?.has(b.id))
  );
  const directKeys = new Set(
    direct.map((b) => `${b.startTime}__${normalizeTitle(b.title)}`)
  );

  const recurring = blocks.filter((b) => {
    if (b.parentId || !b.isRecurring || b.date >= dateStr) return false;
    if (excludeIds?.has(b.id)) return false;
    const key = `${b.startTime}__${normalizeTitle(b.title)}`;
    return !directKeys.has(key);
  });

  return [...direct, ...recurring];
}

export function findScheduleConflict(
  blocks: TimeBlock[],
  dateStr: string,
  startTime: string,
  endTime: string,
  excludeIds?: Set<string>
): TimeBlock | null {
  const startM = timeToMinutes(startTime);
  const endM = timeToMinutes(endTime);
  if (endM <= startM) return null;

  const active = getActiveBlocksForDate(blocks, dateStr, excludeIds);
  for (const block of active) {
    const bStart = timeToMinutes(block.startTime);
    const bEnd = timeToMinutes(block.endTime);
    if (startM < bEnd && endM > bStart) {
      return block;
    }
  }
  return null;
}

/**
 * Finds the nearest available non-overlapping time slots of exact `durationMins`
 * on `dateStr`, checking right around existing block edges as well as 15/30-min grid steps.
 */
export function suggestOpenTimeSlots(
  blocks: TimeBlock[],
  dateStr: string,
  preferredStart: string,
  durationMins: number,
  excludeIds?: Set<string>,
  maxSuggestions = 3
): SuggestedSlot[] {
  const safeDuration = Math.max(1, Math.min(1440, Math.round(durationMins)));
  const minStart = 5 * 60; // 05:00 AM
  const maxEnd = 23 * 60 + 59; // 11:59 PM
  const maxStart = maxEnd - safeDuration;
  if (maxStart < minStart) return [];

  const preferredM = timeToMinutes(preferredStart);
  const active = getActiveBlocksForDate(blocks, dateStr, excludeIds);
  const intervals = active
    .map((b) => ({ s: timeToMinutes(b.startTime), e: timeToMinutes(b.endTime) }))
    .sort((a, b) => a.s - b.s);

  const isFree = (startM: number): boolean => {
    const endM = startM + safeDuration;
    if (startM < minStart || endM > maxEnd) return false;
    return intervals.every((iv) => endM <= iv.s || startM >= iv.e);
  };

  const candidateSet = new Set<number>();

  // 1) Exact block boundaries (immediately after or before any existing block)
  for (const iv of intervals) {
    if (iv.e >= minStart && iv.e <= maxStart) candidateSet.add(iv.e);
    const beforeStart = iv.s - safeDuration;
    if (beforeStart >= minStart && beforeStart <= maxStart) candidateSet.add(beforeStart);
  }

  // 2) 30-minute grid across the day (falling back to 15-minute steps if needed)
  for (let m = minStart; m <= maxStart; m += 30) {
    candidateSet.add(m);
  }

  const pickSorted = (candidates: number[]): number[] =>
    candidates
      .filter(isFree)
      .sort((a, b) => {
        const distA = Math.abs(a - preferredM);
        const distB = Math.abs(b - preferredM);
        if (distA !== distB) return distA - distB;
        // Prefer forward slots on exact distance tie
        if (a >= preferredM && b < preferredM) return -1;
        if (b >= preferredM && a < preferredM) return 1;
        return a - b;
      });

  let freeStarts = pickSorted(Array.from(candidateSet));

  if (freeStarts.length < maxSuggestions) {
    for (let m = minStart; m <= maxStart; m += 15) {
      candidateSet.add(m);
    }
    freeStarts = pickSorted(Array.from(candidateSet));
  }

  const picked: SuggestedSlot[] = [];
  for (const startM of freeStarts) {
    if (picked.length >= maxSuggestions) break;
    // Avoid suggesting nearly identical overlapping chips (require >= 30m separation when possible)
    const tooClose = picked.some(
      (p) => Math.abs(timeToMinutes(p.startTime) - startM) < Math.min(30, safeDuration)
    );
    if (tooClose) continue;
    const startTime = minutesToTime(startM);
    const endTime = minutesToTime(startM + safeDuration);
    picked.push({
      startTime,
      endTime,
      label: `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`,
    });
  }

  // Fallback fill if spacing filter was too strict
  if (picked.length < maxSuggestions) {
    for (const startM of freeStarts) {
      if (picked.length >= maxSuggestions) break;
      const startTime = minutesToTime(startM);
      if (picked.some((p) => p.startTime === startTime)) continue;
      const endTime = minutesToTime(startM + safeDuration);
      picked.push({
        startTime,
        endTime,
        label: `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`,
      });
    }
  }

  return picked;
}
