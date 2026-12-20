import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Trash2,
  Edit3,
  Loader2,
  Keyboard,
  SlidersHorizontal,
} from 'lucide-react';
import { Habit, HabitType } from '../types';
import { motion, AnimatePresence } from 'framer-motion';

type MinutesInputMode = 'keyboard' | 'slider';

interface HabitCardProps {
  habit: Habit;
  isCompletedToday: boolean;
  actualDurationToday?: number;
  earnedPointsToday?: number;
  penaltyReason?: string;
  onToggle: (habitId: string, duration?: number, lateMins?: number) => void;
  onDelete?: (habitId: string) => void;
  onEdit?: (habit: Habit) => void;
  isBusy?: boolean;
}

const getInitialInputMode = (habitId: string): MinutesInputMode => {
  try {
    const saved = localStorage.getItem(`hf_protocol_input_mode_${habitId}`);
    if (saved === 'keyboard' || saved === 'slider') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'keyboard';
};

const HabitCard: React.FC<HabitCardProps> = ({
  habit,
  isCompletedToday,
  actualDurationToday,
  earnedPointsToday,
  penaltyReason,
  onToggle,
  onDelete,
  onEdit,
  isBusy = false,
}) => {
  const [durationInput, setDurationInput] = useState<string>('');
  const [inputMode, setInputMode] = useState<MinutesInputMode>(() =>
    getInitialInputMode(habit.id)
  );
  const [showEmptyWarning, setShowEmptyWarning] = useState(false);
  const [showLatePrompt, setShowLatePrompt] = useState(false);
  const [lateMins, setLateMins] = useState<string>('0');

  useEffect(() => {
    setInputMode(getInitialInputMode(habit.id));
  }, [habit.id]);

  const toggleInputMode = () => {
    const next: MinutesInputMode = inputMode === 'keyboard' ? 'slider' : 'keyboard';
    setInputMode(next);
    setShowEmptyWarning(false);
    try {
      localStorage.setItem(`hf_protocol_input_mode_${habit.id}`, next);
    } catch {
      // Ignore storage errors
    }
  };

  const tierLabel = {
    1: 'Tier I',
    2: 'Tier II',
    3: 'Tier III',
  }[habit.tier];

  const effectiveMode: HabitType =
    habit.inputMode === HabitType.TIMER
      ? HabitType.TIMER
      : habit.inputMode === HabitType.INSTANT
        ? HabitType.INSTANT
        : habit.type === HabitType.TIMER
          ? HabitType.TIMER
          : HabitType.INSTANT;

  const isTimer = effectiveMode === HabitType.TIMER;
  const isInstantOnly = habit.type === 'instant';
  // All Active Protocols (type === 'instant' or TIMER mode) require actual minutes > 0 before logging
  const requiresMinutes = isInstantOnly || isTimer;
  const isTimeSensitive = !requiresMinutes && Boolean(habit.targetTime);

  const targetMins = Math.max(1, habit.targetDuration ?? 30);
  const sliderMax = Math.max(120, targetMins * 2);

  const parsedMinutes = durationInput.trim() === '' ? 0 : parseInt(durationInput, 10);
  const safeMinutes = Number.isFinite(parsedMinutes) ? Math.max(0, parsedMinutes) : 0;
  const isValidMinutes = safeMinutes > 0 && safeMinutes <= 1440;
  const previewXp = isValidMinutes ? Math.min(500, safeMinutes) : 0;
  const sliderFillPct = Math.min(100, Math.max(0, (Math.min(safeMinutes, sliderMax) / sliderMax) * 100));

  const handleInstantClick = () => {
    if (isBusy) return;
    if (isCompletedToday) {
      onToggle(habit.id);
    } else if (isTimeSensitive) {
      setShowLatePrompt((prev) => !prev);
    } else {
      onToggle(habit.id);
    }
  };

  const handleMinutesLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    if (!isValidMinutes) {
      setShowEmptyWarning(true);
      return;
    }
    setShowEmptyWarning(false);
    onToggle(habit.id, safeMinutes);
    setDurationInput('');
  };

  const submitLateInfo = (wasOnTime: boolean) => {
    if (isBusy) return;
    const parsed = parseInt(lateMins, 10);
    const mins = wasOnTime ? 0 : Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    onToggle(habit.id, undefined, mins);
    setShowLatePrompt(false);
    setLateMins('0');
  };

  const overtimeToday =
    actualDurationToday !== undefined && actualDurationToday > targetMins
      ? actualDurationToday - targetMins
      : 0;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`group flex flex-col h-full rounded-2xl border p-4 sm:p-5 min-w-0 transition-all duration-200 ${
        isCompletedToday
          ? 'bg-[#FFFFFF]/70 dark:bg-[#121D27]/75 border-[#E3DDD3]/80 dark:border-[#C26B4E]/28 opacity-[0.82]'
          : 'bg-[#FFFFFF] dark:bg-[#182632] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] hover:border-[#2C3B4D]/40 dark:hover:border-[#C26B4E]/45 hover:shadow-[0_4px_14px_rgba(16,25,34,0.06)] dark:hover:shadow-[0_6px_18px_rgba(0,0,0,0.28)] hover:-translate-y-[1px]'
      }`}
    >
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E3DDD3]/75 dark:border-[rgba(201,193,177,0.12)]">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 text-base border ${
              isCompletedToday
                ? 'bg-[#A35139]/10 dark:bg-[#A35139]/10 border-[#A35139]/25 dark:border-[#C26B4E]/30 opacity-80'
                : 'bg-[#F6F4EF] dark:bg-[#101922] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]'
            }`}
          >
            <span>{habit.icon}</span>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.09em] font-medium text-[#A35139] dark:text-[#C26B4E]">
              {tierLabel}
              <span className="text-[#5A6673]/50 dark:text-[#C9C1B1]/50 mx-1.5">·</span>
              <span className="text-[#5A6673] dark:text-[#C9C1B1]">
                {requiresMinutes
                  ? `${targetMins}m target`
                  : isTimeSensitive
                    ? `Target ${habit.targetTime}`
                    : 'Daily check'}
              </span>
            </p>
            <h3
              className={`text-[15px] font-semibold tracking-tight leading-snug mt-1 truncate ${
                isCompletedToday
                  ? 'text-[#5A6673] dark:text-[#C9C1B1] line-through decoration-[#A35139]/50 dark:decoration-[#C26B4E]/50'
                  : 'text-[#182632] dark:text-[#F4F1EC]'
              }`}
            >
              {habit.name}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(habit)}
              aria-label={`Edit ${habit.name}`}
              className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-2 sm:p-1.5 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] rounded-md transition-all"
            >
              <Edit3 size={14} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(habit.id)}
              aria-label={`Delete ${habit.name}`}
              className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-2 sm:p-1.5 text-[#5A6673] dark:text-[#C9C1B1] hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition-all"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Bottom-aligned action zone keeps all sibling cards on the exact same baseline */}
      <div className="mt-auto pt-4 space-y-3">
        <AnimatePresence initial={false}>
          {showLatePrompt && !isCompletedToday && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="p-3.5 rounded-lg bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] space-y-2.5"
            >
              <p className="text-xs text-[#182632] dark:text-[#F4F1EC]">
                Completed on schedule ({habit.targetTime})?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => submitLateInfo(true)}
                  className="flex-1 min-h-[38px] sm:h-8 px-3 bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] rounded-md text-[11px] uppercase tracking-[0.06em] font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  On time
                </button>
                <button
                  type="button"
                  onClick={() => setShowLatePrompt(false)}
                  className="min-h-[38px] sm:h-8 px-3 bg-[#FFFFFF] dark:bg-transparent border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] text-[#5A6673] dark:text-[#C9C1B1] rounded-md text-[11px] uppercase tracking-[0.06em] font-medium hover:text-[#182632] dark:hover:text-[#F4F1EC] transition-colors"
                >
                  Cancel
                </button>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
                <input
                  type="number"
                  min="1"
                  max="1440"
                  placeholder="Mins late"
                  value={lateMins}
                  onChange={(e) => setLateMins(e.target.value)}
                  className="flex-1 min-w-0 min-h-[38px] sm:h-8 bg-[#FFFFFF] dark:bg-[#101922] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-md px-2.5 text-xs text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E] tabular-nums"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => submitLateInfo(false)}
                  className="min-h-[38px] sm:h-8 px-3 border border-[#A35139]/50 dark:border-[#C26B4E]/50 text-[#A35139] dark:text-[#C26B4E] rounded-md text-[11px] uppercase tracking-[0.06em] font-medium hover:bg-[#A35139]/10 dark:hover:bg-[#C26B4E]/10 transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  Log late
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {isCompletedToday ? (
          <div className="flex items-center justify-between gap-2 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#A35139]/[0.10] dark:bg-[#A35139]/[0.10] border border-[#A35139]/35 dark:border-[#C26B4E]/45">
            <div className="flex items-center gap-2 min-w-0 text-xs font-medium text-[#A35139] dark:text-[#C26B4E] tabular-nums font-mono truncate">
              <Check size={13} strokeWidth={2.5} className="shrink-0" />
              <span className="truncate">
                {actualDurationToday !== undefined
                  ? `${actualDurationToday}/${targetMins}m · +${earnedPointsToday ?? 0} XP`
                  : `+${earnedPointsToday ?? 0} XP`}
              </span>
              {overtimeToday > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#C26B4E]/20 text-[#A35139] dark:text-[#E09073] shrink-0">
                  +{overtimeToday}m
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onToggle(habit.id)}
              className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.06em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55 rounded"
            >
              {isBusy && <Loader2 size={11} className="animate-spin" />}
              Undo
            </button>
          </div>
        ) : requiresMinutes ? (
          <form onSubmit={handleMinutesLog} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleInputMode}
                disabled={isBusy}
                title={
                  inputMode === 'keyboard'
                    ? 'Switch to slider input'
                    : 'Switch to keyboard input'
                }
                aria-label={
                  inputMode === 'keyboard'
                    ? 'Switch to slider input'
                    : 'Switch to keyboard input'
                }
                className="w-10 h-10 shrink-0 rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] bg-[#F6F4EF] dark:bg-[#101922] hover:border-[#2C3B4D]/60 dark:hover:border-[#C26B4E]/60 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#C26B4E] flex items-center justify-center transition-all duration-150 active:scale-[0.96] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55"
              >
                {inputMode === 'keyboard' ? (
                  <SlidersHorizontal size={14} />
                ) : (
                  <Keyboard size={14} />
                )}
              </button>

              {inputMode === 'keyboard' ? (
                <div className="relative flex-1 min-w-0">
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    step="1"
                    inputMode="numeric"
                    placeholder={`Actual mins (${targetMins})`}
                    value={durationInput}
                    onChange={(e) => {
                      setDurationInput(e.target.value);
                      if (showEmptyWarning) setShowEmptyWarning(false);
                    }}
                    disabled={isBusy}
                    aria-label={`Actual minutes completed for ${habit.name}`}
                    className="w-full h-10 bg-[#F6F4EF] dark:bg-[#101922] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-lg pl-3 pr-9 text-xs text-[#182632] dark:text-[#F4F1EC] placeholder:text-[#5A6673]/70 dark:placeholder:text-[#C9C1B1]/65 outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E] transition-colors font-mono tabular-nums disabled:opacity-60"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#5A6673] dark:text-[#C9C1B1]/80">
                    min
                  </span>
                </div>
              ) : (
                <div className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[#F6F4EF] dark:bg-[#101922] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] flex items-center gap-2.5">
                  <input
                    type="range"
                    min={0}
                    max={sliderMax}
                    step={1}
                    value={Math.min(safeMinutes, sliderMax)}
                    onChange={(e) => {
                      setDurationInput(e.target.value);
                      if (showEmptyWarning) setShowEmptyWarning(false);
                    }}
                    disabled={isBusy}
                    aria-label={`Slide minutes completed for ${habit.name}`}
                    style={{
                      background: `linear-gradient(to right, #C26B4E 0%, #C26B4E ${sliderFillPct}%, rgba(44,59,77,0.38) ${sliderFillPct}%, rgba(44,59,77,0.38) 100%)`,
                    }}
                    className="flex-1 min-w-0 h-1.5 rounded-full appearance-none cursor-pointer outline-none disabled:opacity-50 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#F4F1EC] [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#C26B4E] [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-[#F4F1EC] [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#C26B4E]"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-[#182632] dark:text-[#F4F1EC] whitespace-nowrap shrink-0 w-[44px] text-right">
                    {safeMinutes} min
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy || !isValidMinutes}
                className="h-10 px-4 inline-flex items-center justify-center gap-1.5 bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] rounded-xl text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
              >
                {isBusy && <Loader2 size={12} className="animate-spin" />}
                {isBusy ? 'Saving...' : 'Log'}
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums min-h-[16px]">
              {isValidMinutes ? (
                <>
                  <span className="text-[#5A6673] dark:text-[#C9C1B1]">
                    {safeMinutes} / {targetMins} min
                    {safeMinutes > targetMins ? (
                      <span className="text-[#C26B4E] ml-1.5">
                        (+{safeMinutes - targetMins}m overtime)
                      </span>
                    ) : null}
                  </span>
                  <span className="text-[#A35139] dark:text-[#C26B4E] font-medium">
                    +{previewXp} XP
                  </span>
                </>
              ) : (
                <span
                  className={
                    showEmptyWarning
                      ? 'text-[#A35139] dark:text-[#C26B4E]'
                      : 'text-[#5A6673]/80 dark:text-[#C9C1B1]/75'
                  }
                >
                  Enter minutes completed
                </span>
              )}
            </div>
          </form>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={handleInstantClick}
            className="w-full h-10 flex items-center justify-center gap-2 rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#F6F4EF] dark:bg-[#121D27] hover:bg-[#2C3B4D] hover:border-[#2C3B4D] hover:text-[#FFFFFF] dark:hover:bg-[#2C3B4D] dark:hover:border-[#556E8A] dark:hover:text-[#F4F1EC] text-[#182632] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
          >
            {isBusy && <Loader2 size={13} className="animate-spin" />}
            {isBusy ? 'Saving...' : 'Mark Complete'}
          </button>
        )}

        <div className="pt-3.5 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] flex items-center justify-between gap-2 text-[11px] text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
          <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.06em] font-medium text-[#5A6673] dark:text-[#C9C1B1] truncate">
            <Clock size={11} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
            <span className="truncate">Timed Protocol</span>
          </span>
          <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.06em] font-mono shrink-0">
            {penaltyReason
              ? penaltyReason
              : requiresMinutes
                ? `${targetMins}m · ${inputMode === 'slider' ? 'Slider' : 'Log'}`
                : 'Focus Log'}
          </span>
        </div>
      </div>
    </motion.article>
  );
};

export default React.memo(HabitCard);
