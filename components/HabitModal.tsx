import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Flame,
  Clock,
  CalendarCheck2,
  AlertTriangle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { Habit, HabitKind, HabitTier, TimeBlock } from '../types';
import { findMatchingHabit } from '../services/dedupe';
import { isStreakHabit } from '../services/firestoreService';
import {
  computeDurationMinutes,
  findScheduleConflict,
  formatTime12h,
  minutesToTime,
  suggestOpenTimeSlots,
  timeToMinutes,
} from '../services/scheduleSlots';

export interface UnifiedHabitSavePayload {
  name: string;
  kind: HabitKind; // 'streak' (Instant / Streak) | 'instant' (Time-Based Protocol)
  tier: HabitTier;
  icon: string;
  color: string;
  startTime?: string;
  endTime?: string;
  targetDuration?: number;
  mapToSchedule: boolean;
}

interface HabitModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingHabit: Habit | null;
  initialKind: HabitKind;
  habits: Habit[];
  timeBlocks: TimeBlock[];
  scheduleDate: string;
  isSaving: boolean;
  onConflictNotify: (conflictTitle: string, startTime: string, endTime: string) => void;
  onSave: (payload: UnifiedHabitSavePayload) => void;
}

const DEFAULT_START = '09:00';
const DEFAULT_END = '10:00';

const HabitModal: React.FC<HabitModalProps> = ({
  isOpen,
  onClose,
  editingHabit,
  initialKind,
  habits,
  timeBlocks,
  scheduleDate,
  isSaving,
  onConflictNotify,
  onSave,
}) => {
  const [kind, setKind] = useState<HabitKind>(initialKind);
  const [name, setName] = useState('');
  const [tier, setTier] = useState<HabitTier>(1);
  const [icon, setIcon] = useState('🔥');
  const [color, setColor] = useState('#C26B4E');
  const [startTime, setStartTime] = useState(DEFAULT_START);
  const [endTime, setEndTime] = useState(DEFAULT_END);
  const [mapToSchedule, setMapToSchedule] = useState(true);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const lastToastedConflictRef = useRef<string | null>(null);

  // Exclude the edited habit's own linked top-level schedule block(s) from conflict checks
  const excludeBlockIds = useMemo(() => {
    if (!editingHabit) return new Set<string>();
    return new Set(
      timeBlocks
        .filter((b) => !b.parentId && b.relatedId === editingHabit.id)
        .map((b) => b.id)
    );
  }, [editingHabit, timeBlocks]);

  const linkedEditingBlock = useMemo(() => {
    if (!editingHabit) return null;
    return (
      timeBlocks.find((b) => !b.parentId && b.relatedId === editingHabit.id && b.isRecurring) ??
      timeBlocks.find((b) => !b.parentId && b.relatedId === editingHabit.id) ??
      null
    );
  }, [editingHabit, timeBlocks]);

  useEffect(() => {
    if (!isOpen) return;
    setSubmitAttempted(false);
    lastToastedConflictRef.current = null;

    if (editingHabit) {
      const nextKind: HabitKind = isStreakHabit(editingHabit) ? 'streak' : 'instant';
      setKind(nextKind);
      setName(editingHabit.name);
      setTier(editingHabit.tier ?? 1);
      setIcon(editingHabit.icon || (nextKind === 'streak' ? '🔥' : '⏱️'));
      setColor(editingHabit.color || (nextKind === 'streak' ? '#C26B4E' : '#2C3B4D'));

      if (linkedEditingBlock) {
        setStartTime(linkedEditingBlock.startTime);
        setEndTime(linkedEditingBlock.endTime);
        setMapToSchedule(true);
      } else {
        const s = editingHabit.targetTime || DEFAULT_START;
        const dur =
          typeof editingHabit.targetDuration === 'number' && editingHabit.targetDuration > 0
            ? editingHabit.targetDuration
            : 60;
        setStartTime(s);
        setEndTime(minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(s) + dur)));
        setMapToSchedule(nextKind === 'instant');
      }
    } else {
      setKind(initialKind);
      setName('');
      setTier(1);
      setIcon(initialKind === 'streak' ? '🔥' : '⏱️');
      setColor(initialKind === 'streak' ? '#C26B4E' : '#2C3B4D');
      setStartTime(DEFAULT_START);
      setEndTime(DEFAULT_END);
      setMapToSchedule(true);
    }
  }, [isOpen, editingHabit, initialKind, linkedEditingBlock]);

  const trimmedName = name.trim();
  const duplicateMatch = useMemo(
    () => (trimmedName ? findMatchingHabit(habits, trimmedName, editingHabit?.id) : null),
    [habits, trimmedName, editingHabit?.id]
  );

  const computedDuration = useMemo(
    () => computeDurationMinutes(startTime, endTime),
    [startTime, endTime]
  );

  const isTimeBased = kind === 'instant';
  const hasInvalidRange = isTimeBased && computedDuration <= 0;

  const conflictBlock = useMemo(() => {
    if (!isTimeBased || !mapToSchedule || hasInvalidRange) return null;
    return findScheduleConflict(
      timeBlocks,
      scheduleDate,
      startTime,
      endTime,
      excludeBlockIds
    );
  }, [isTimeBased, mapToSchedule, hasInvalidRange, timeBlocks, scheduleDate, startTime, endTime, excludeBlockIds]);

  const slotSuggestions = useMemo(() => {
    if (!conflictBlock || computedDuration <= 0) return [];
    return suggestOpenTimeSlots(
      timeBlocks,
      scheduleDate,
      startTime,
      computedDuration,
      excludeBlockIds,
      3
    );
  }, [conflictBlock, computedDuration, timeBlocks, scheduleDate, startTime, excludeBlockIds]);

  // Fire a clean notification toast once per distinct conflict encountered while editing times
  useEffect(() => {
    if (!isOpen || !conflictBlock) {
      lastToastedConflictRef.current = null;
      return;
    }
    const sig = `${conflictBlock.id}_${startTime}_${endTime}`;
    if (lastToastedConflictRef.current !== sig) {
      lastToastedConflictRef.current = sig;
      onConflictNotify(conflictBlock.title, conflictBlock.startTime, conflictBlock.endTime);
    }
  }, [isOpen, conflictBlock, startTime, endTime, onConflictNotify]);

  const handleKindChange = (nextKind: HabitKind) => {
    setKind(nextKind);
    if (!editingHabit) {
      setIcon((prev) => {
        if (nextKind === 'streak' && prev === '⏱️') return '🔥';
        if (nextKind === 'instant' && prev === '🔥') return '⏱️';
        return prev;
      });
      setColor((prev) => {
        if (nextKind === 'streak' && prev === '#2C3B4D') return '#C26B4E';
        if (nextKind === 'instant' && prev === '#C26B4E') return '#2C3B4D';
        return prev;
      });
    }
  };

  const canSave =
    !isSaving &&
    trimmedName.length > 0 &&
    !duplicateMatch &&
    !hasInvalidRange &&
    !conflictBlock;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    if (!canSave) return;

    if (kind === 'streak') {
      onSave({
        name: trimmedName,
        kind: 'streak',
        tier,
        icon: icon.trim() || '🔥',
        color,
        mapToSchedule: false,
      });
    } else {
      onSave({
        name: trimmedName,
        kind: 'instant',
        tier,
        icon: icon.trim() || '⏱️',
        color,
        startTime,
        endTime,
        targetDuration: Math.max(1, Math.min(1440, computedDuration)),
        mapToSchedule,
      });
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unified-habit-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isSaving ? undefined : onClose}
            className="absolute inset-0 bg-[#101922]/70 backdrop-blur-xs"
          />
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-[calc(100%-1.5rem)] max-w-lg max-h-[90dvh] overflow-y-auto bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-2xl p-5 sm:p-7"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.09em] font-medium text-[#A35139] dark:text-[#C26B4E]">
                  {kind === 'streak' ? 'Daily Check-in' : 'Timed Protocol'}
                </p>
                <h3
                  id="unified-habit-modal-title"
                  className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-0.5"
                >
                  {editingHabit ? 'Edit Habit' : 'Add Habit'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                aria-label="Close modal"
                className="p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] transition-colors disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Two-Option Smart Mode Toggle */}
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                role="radiogroup"
                aria-label="Habit tracking type"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={kind === 'streak'}
                  onClick={() => handleKindChange('streak')}
                  className={`p-3.5 rounded-xl border text-left transition-all duration-150 active:scale-[0.98] ${
                    kind === 'streak'
                      ? 'bg-[#A35139]/10 dark:bg-[#A35139]/18 border-[#A35139] dark:border-[#C26B4E]'
                      : 'bg-[#F6F4EF] dark:bg-[#101922] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] hover:border-[#5A6673]/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#182632] dark:text-[#F4F1EC]">
                    <Flame size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                    Streak
                  </div>
                  <p className="text-[11px] text-[#5A6673] dark:text-[#C9C1B1] mt-1 leading-snug">
                    Daily check-in (e.g., No Reels, Wake up at 6 AM)
                  </p>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={kind === 'instant'}
                  onClick={() => handleKindChange('instant')}
                  className={`p-3.5 rounded-xl border text-left transition-all duration-150 active:scale-[0.98] ${
                    kind === 'instant'
                      ? 'bg-[#2C3B4D]/10 dark:bg-[#2C3B4D]/65 border-[#2C3B4D] dark:border-[#556E8A]'
                      : 'bg-[#F6F4EF] dark:bg-[#101922] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] hover:border-[#5A6673]/50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#182632] dark:text-[#F4F1EC]">
                    <Clock size={13} className="text-[#2C3B4D] dark:text-[#C9C1B1]" />
                    Timed Protocol
                  </div>
                  <p className="text-[11px] text-[#5A6673] dark:text-[#C9C1B1] mt-1 leading-snug">
                    Timed daily block mapped to Schedule (e.g., Deep Work)
                  </p>
                </button>
              </div>

              {/* Common: Title */}
              <div>
                <label
                  htmlFor="unified-habit-title"
                  className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                >
                  Title
                </label>
                <input
                  id="unified-habit-title"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={kind === 'streak' ? 'No Reels' : 'Deep Work'}
                  maxLength={100}
                  autoFocus
                  className={`w-full rounded-lg border bg-[#F6F4EF] dark:bg-[#101922] px-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] outline-none transition-colors ${
                    duplicateMatch || (submitAttempted && trimmedName.length === 0)
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]'
                  }`}
                />
                {duplicateMatch && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5" role="alert">
                    This item already exists.
                  </p>
                )}
              </div>

              {/* Common: Compact Category / Tier, Icon, Accent */}
              <div className="grid grid-cols-[1fr_72px_56px] gap-2.5">
                <div>
                  <label
                    htmlFor="unified-habit-tier"
                    className="block text-[10px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1"
                  >
                    Tier
                  </label>
                  <select
                    id="unified-habit-tier"
                    value={tier}
                    onChange={(e) => setTier(Number(e.target.value) as HabitTier)}
                    className="w-full h-[38px] rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] px-3 text-xs text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]"
                  >
                    <option value={1}>Tier I · Core</option>
                    <option value={2}>Tier II · Standard</option>
                    <option value={3}>Tier III · Bonus</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="unified-habit-icon"
                    className="block text-[10px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1"
                  >
                    Icon
                  </label>
                  <input
                    id="unified-habit-icon"
                    type="text"
                    value={icon}
                    onChange={(e) => setIcon(e.target.value)}
                    maxLength={16}
                    className="w-full h-[38px] rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] px-2 text-center text-base outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="unified-habit-color"
                    className="block text-[10px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1"
                  >
                    Tone
                  </label>
                  <input
                    id="unified-habit-color"
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-full h-[38px] rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] p-1 cursor-pointer"
                  />
                </div>
              </div>

              {/* Conditional: Time-Based Protocol fields ONLY */}
              {isTimeBased && (
                <div className="pt-2 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)] space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="unified-habit-start"
                        className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                      >
                        Start time
                      </label>
                      <input
                        id="unified-habit-start"
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        required
                        className={`w-full rounded-lg border bg-[#F6F4EF] dark:bg-[#101922] px-3 py-2.5 text-sm font-mono text-[#182632] dark:text-[#F4F1EC] outline-none ${
                          hasInvalidRange || conflictBlock
                            ? 'border-[#A35139] dark:border-[#C26B4E]'
                            : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]'
                        }`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="unified-habit-end"
                        className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                      >
                        Finish time
                      </label>
                      <input
                        id="unified-habit-end"
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        required
                        className={`w-full rounded-lg border bg-[#F6F4EF] dark:bg-[#101922] px-3 py-2.5 text-sm font-mono text-[#182632] dark:text-[#F4F1EC] outline-none ${
                          hasInvalidRange || conflictBlock
                            ? 'border-[#A35139] dark:border-[#C26B4E]'
                            : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Live calculated duration or invalid range error */}
                  {hasInvalidRange ? (
                    <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5" role="alert">
                      <AlertTriangle size={13} className="shrink-0" />
                      Finish time must be after start time.
                    </p>
                  ) : (
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)] text-xs">
                      <span className="text-[#5A6673] dark:text-[#C9C1B1]">
                        Computed duration
                      </span>
                      <span className="font-mono font-semibold text-[#182632] dark:text-[#F4F1EC] tabular-nums">
                        {computedDuration} min · +{Math.min(500, computedDuration)} XP
                      </span>
                    </div>
                  )}

                  {/* Map to Daily Schedule toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mapToSchedule}
                    onClick={() => setMapToSchedule((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF]/70 dark:bg-[#121D27] hover:border-[#2C3B4D]/40 dark:hover:border-[#C26B4E]/45 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CalendarCheck2
                        size={15}
                        className={
                          mapToSchedule
                            ? 'text-[#A35139] dark:text-[#C26B4E] shrink-0'
                            : 'text-[#5A6673] dark:text-[#C9C1B1] shrink-0'
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#182632] dark:text-[#F4F1EC]">
                          Map to Daily Schedule
                        </div>
                        <div className="text-[10px] text-[#5A6673] dark:text-[#C9C1B1] leading-snug">
                          Automatically syncs a recurring daily block in the Schedule tab
                        </div>
                      </div>
                    </div>
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
                        mapToSchedule
                          ? 'bg-[#A35139] dark:bg-[#C26B4E] border-[#A35139] dark:border-[#C26B4E]'
                          : 'bg-[#E3DDD3] dark:bg-[#2C3B4D] border-transparent'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transform transition-transform mt-[1px] ${
                          mapToSchedule ? 'translate-x-[17px]' : 'translate-x-[1px]'
                        }`}
                      />
                    </span>
                  </button>

                  {/* Conflict Warning Banner + Clickable Open-Slot Chips */}
                  {conflictBlock && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#A35139]/40 dark:border-[#C26B4E]/45 bg-[#A35139]/[0.08] dark:bg-[#A35139]/15 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          size={15}
                          className="text-[#A35139] dark:text-[#C26B4E] shrink-0 mt-0.5"
                        />
                        <div className="text-xs text-[#182632] dark:text-[#F4F1EC] leading-relaxed">
                          <span className="font-semibold">Time conflict:</span> Overlaps with{' '}
                          <span className="font-semibold">“{conflictBlock.title}”</span> (
                          <span className="font-mono tabular-nums">
                            {formatTime12h(conflictBlock.startTime)} –{' '}
                            {formatTime12h(conflictBlock.endTime)}
                          </span>
                          ).
                        </div>
                      </div>

                      {slotSuggestions.length > 0 && (
                        <div>
                          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.07em] font-semibold text-[#A35139] dark:text-[#E09073] mb-1.5">
                            <Sparkles size={10} />
                            Nearest available {computedDuration}-min slots
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {slotSuggestions.map((slot) => (
                              <button
                                key={`${slot.startTime}_${slot.endTime}`}
                                type="button"
                                onClick={() => {
                                  setStartTime(slot.startTime);
                                  setEndTime(slot.endTime);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-[#A35139]/35 dark:border-[#C26B4E]/45 bg-[#FFFFFF] dark:bg-[#101922] hover:bg-[#2C3B4D] hover:text-[#F4F1EC] hover:border-[#2C3B4D] dark:hover:bg-[#C26B4E] dark:hover:text-[#F4F1EC] text-[11px] font-mono font-medium text-[#182632] dark:text-[#F4F1EC] transition-colors tabular-nums"
                              >
                                {slot.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving}
                  className="min-h-[40px] px-4 py-2.5 rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] transition-all duration-150 active:scale-[0.98] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canSave}
                  className="min-h-[40px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isSaving && <Loader2 size={12} className="animate-spin" />}
                  {isSaving
                    ? 'Saving...'
                    : editingHabit
                      ? 'Save Changes'
                      : kind === 'streak'
                        ? 'Save Streak'
                        : 'Save Timed Protocol'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default HabitModal;
