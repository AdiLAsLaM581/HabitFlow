import React, { useRef, useEffect, useState, useMemo } from 'react';
import { TimeBlock, Habit, HabitLog, Task } from '../types';
import { doesTimeBlockMatchHabit, isStreakHabit } from '../services/firestoreService';
import {
  Plus,
  Trash2,
  Edit3,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Check,
  Loader2,
  Sparkles,
  Repeat,
  X,
} from 'lucide-react';

interface TimeBlockerProps {
  blocks: TimeBlock[];
  selectedDate: string;
  onDateChange: (date: string) => void;
  onAddBlock: (parentId?: string) => void;
  onEditBlock: (block: TimeBlock) => void;
  onDeleteBlock: (id: string) => void;
  onLogBlock?: (block: TimeBlock, minutes?: number) => void;
  todayStr?: string;
  habits?: Habit[];
  tasks?: Task[];
  logs?: HabitLog[];
  onLoadSamples?: () => void;
  isSeedingSamples?: boolean;
}

const getMinutesFromTime = (timeStr: string): number => {
  const [h, m] = timeStr.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

const getLocalTodayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

const OVERTIME_HATCH_STYLE: React.CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(135deg, rgba(194, 107, 78, 0.22) 0px, rgba(194, 107, 78, 0.22) 4px, rgba(194, 107, 78, 0.06) 4px, rgba(194, 107, 78, 0.06) 9px)',
};

const PIXELS_PER_MIN = 1.65;
const TIMELINE_TOP_PAD = 14;
const BLOCK_VERTICAL_INSET = 2; // Creates a crisp 4px visual gap between back-to-back sessions

const TimeBlocker: React.FC<TimeBlockerProps> = ({
  blocks,
  selectedDate,
  onDateChange,
  onAddBlock,
  onEditBlock,
  onDeleteBlock,
  onLogBlock,
  todayStr,
  habits = [],
  tasks = [],
  logs = [],
  onLoadSamples,
  isSeedingSamples = false,
}) => {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const containerRef = useRef<HTMLDivElement>(null);

  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const [loggingBlockId, setLoggingBlockId] = useState<string | null>(null);
  const [minutesDraft, setMinutesDraft] = useState<string>('');
  const [minutesError, setMinutesError] = useState<string | null>(null);

  const effectiveToday = todayStr || getLocalTodayStr();
  const isViewingToday = selectedDate === effectiveToday || selectedDate === getLocalTodayStr();

  useEffect(() => {
    const updateNow = () => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    };
    const id = window.setInterval(updateNow, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (containerRef.current) {
      const targetMinutes = isViewingToday ? Math.max(0, nowMinutes - 120) : 7 * 60 - 20;
      containerRef.current.scrollTop = targetMinutes * PIXELS_PER_MIN;
    }
    // Only auto-scroll on mount / date switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate]);

  useEffect(() => {
    setLoggingBlockId(null);
    setMinutesDraft('');
    setMinutesError(null);
  }, [selectedDate]);

  const getTimeMetrics = (startTime: string, endTime: string) => {
    const startTotal = getMinutesFromTime(startTime);
    const endTotal = getMinutesFromTime(endTime);
    const plannedMinutes = Math.max(1, endTotal - startTotal);
    const topPx = startTotal * PIXELS_PER_MIN;
    const rawHeight = plannedMinutes * PIXELS_PER_MIN;
    const outerHeight = Math.max(rawHeight, 68);
    return {
      startTotal,
      endTotal,
      plannedMinutes,
      topPx,
      outerHeight,
      // Inset by 2px top & bottom so back-to-back sessions never visually merge into a single slab
      cardTopPx: topPx + TIMELINE_TOP_PAD + BLOCK_VERTICAL_INSET,
      cardHeightPx: Math.max(outerHeight - BLOCK_VERTICAL_INSET * 2, 64),
    };
  };

  // Direct blocks on selectedDate + recurring daily routines created on or before selectedDate
  const parentBlocks = useMemo(() => {
    const directBlocks = blocks.filter((b) => b.date === selectedDate && !b.parentId);
    const directKeys = new Set(
      directBlocks.map((b) =>
        b.relatedId
          ? `rel:${b.relatedId}:${b.startTime}`
          : `t:${b.title.trim().toLowerCase()}:${b.startTime}`
      )
    );
    const recurringVirtualBlocks = blocks.filter((b) => {
      if (!b.isRecurring || b.parentId || b.date >= selectedDate) return false;
      const key = b.relatedId
        ? `rel:${b.relatedId}:${b.startTime}`
        : `t:${b.title.trim().toLowerCase()}:${b.startTime}`;
      return !directKeys.has(key);
    });
    return [...directBlocks, ...recurringVirtualBlocks].sort((a, b) =>
      a.startTime.localeCompare(b.startTime)
    );
  }, [blocks, selectedDate]);

  const enrichedBlocks = useMemo(() => {
    return parentBlocks.map((block, idx) => {
      const metrics = getTimeMetrics(block.startTime, block.endTime);
      const isRecurringInstance = Boolean(block.isRecurring && block.date !== selectedDate);

      const mappedHabit =
        habits.find((h) => h.id === block.relatedId) ??
        habits.find((h) =>
          doesTimeBlockMatchHabit({ ...block, date: selectedDate }, h, selectedDate)
        );
      const mappedTask = tasks.find((t) => t.id === block.relatedId);
      const matchingLog = mappedHabit
        ? logs.find((l) => l.habitId === mappedHabit.id && l.date === selectedDate)
        : undefined;

      const actualMinutes = isRecurringInstance
        ? typeof matchingLog?.actualDuration === 'number' && matchingLog.actualDuration > 0
          ? matchingLog.actualDuration
          : undefined
        : typeof block.actualDuration === 'number' && block.actualDuration > 0
          ? block.actualDuration
          : typeof matchingLog?.actualDuration === 'number' && matchingLog.actualDuration > 0
            ? matchingLog.actualDuration
            : undefined;

      const isDone = isRecurringInstance
        ? Boolean(matchingLog)
        : Boolean(block.completed) ||
          Boolean(actualMinutes && actualMinutes > 0) ||
          Boolean(matchingLog) ||
          Boolean(mappedTask && mappedTask.completed);

      const hasActualDuration = actualMinutes !== undefined && actualMinutes > 0;
      const actualCoveragePct = hasActualDuration
        ? Math.min(100, Math.max(0, (actualMinutes / metrics.plannedMinutes) * 100))
        : isDone
          ? 100
          : 0;
      const overtimeMinutes =
        hasActualDuration && actualMinutes > metrics.plannedMinutes
          ? actualMinutes - metrics.plannedMinutes
          : 0;

      // Clamp overtime cap so it stays detached with a crisp gap before the next session block
      const nextBlock = parentBlocks[idx + 1];
      const nextTopPx = nextBlock
        ? getTimeMetrics(nextBlock.startTime, nextBlock.endTime).cardTopPx
        : Number.POSITIVE_INFINITY;
      const overtimeTopPx = metrics.cardTopPx + metrics.cardHeightPx + 3;
      const availableGapPx = Math.max(0, nextTopPx - overtimeTopPx - 4);
      const rawOvertimePx =
        overtimeMinutes > 0 ? Math.min(Math.max(overtimeMinutes * PIXELS_PER_MIN, 12), 110) : 0;
      const overtimeCapHeightPx =
        overtimeMinutes > 0 && availableGapPx >= 10
          ? Math.min(rawOvertimePx, availableGapPx)
          : 0;

      const requiresMinutes = Boolean(mappedHabit && !isStreakHabit(mappedHabit));

      return {
        block,
        metrics,
        isRecurringInstance,
        mappedHabit,
        mappedTask,
        matchingLog,
        actualMinutes,
        hasActualDuration,
        isDone,
        actualCoveragePct,
        overtimeMinutes,
        overtimeTopPx,
        overtimeCapHeightPx,
        requiresMinutes,
      };
    });
  }, [parentBlocks, selectedDate, habits, tasks, logs]);

  const changeDate = (offset: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + offset));
    onDateChange(date.toISOString().split('T')[0]);
  };

  const handleLogButtonClick = (entry: (typeof enrichedBlocks)[number]) => {
    if (!onLogBlock) {
      onEditBlock(entry.block);
      return;
    }

    // Linked time-based protocol: always require actual minutes > 0 when marking complete
    if (entry.requiresMinutes && !entry.isDone && isViewingToday) {
      if (loggingBlockId === entry.block.id) {
        setLoggingBlockId(null);
        setMinutesDraft('');
        setMinutesError(null);
      } else {
        setLoggingBlockId(entry.block.id);
        setMinutesDraft(String(entry.metrics.plannedMinutes));
        setMinutesError(null);
      }
      return;
    }

    // If linked to a habit on a past/future date, open edit modal instead of mutating today's streak
    if (entry.mappedHabit && !isViewingToday) {
      onEditBlock(entry.block);
      return;
    }

    onLogBlock(entry.block);
  };

  const submitInlineMinutes = (e: React.FormEvent, block: TimeBlock) => {
    e.preventDefault();
    const parsed = parseInt(minutesDraft, 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1440) {
      setMinutesError('Enter minutes completed');
      return;
    }
    setLoggingBlockId(null);
    setMinutesDraft('');
    setMinutesError(null);
    onLogBlock?.(block, parsed);
  };

  const renderLegend = (className: string) => (
    <div
      className={`items-center gap-3.5 text-[10px] uppercase tracking-[0.07em] text-[#5A6673] dark:text-[#C9C1B1] ${className}`}
    >
      <span className="inline-flex items-center gap-1.5">
        <span
          className="w-1 h-3 rounded-full bg-[#2C3B4D] dark:bg-[#5C738A]"
          aria-hidden="true"
        />
        Planned
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className="w-1 h-3 rounded-full bg-[#C26B4E]"
          aria-hidden="true"
        />
        Completed
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className="w-3 h-2.5 rounded-[3px] border border-dashed border-[#C26B4E]/65 dark:border-amber-500/55"
          style={OVERTIME_HATCH_STYLE}
          aria-hidden="true"
        />
        Overtime
      </span>
    </div>
  );

  const nowTopPx = nowMinutes * PIXELS_PER_MIN + TIMELINE_TOP_PAD;
  const nowLabel = `${String(Math.floor(nowMinutes / 60)).padStart(2, '0')}:${String(
    nowMinutes % 60
  ).padStart(2, '0')}`;

  return (
    <div className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 flex flex-col h-[calc(100dvh-12.5rem)] min-h-[480px] sm:min-h-[580px] w-full min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-4 border-b border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
            Time Architecture
          </p>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-4 mt-1.5">
            <h3 className="font-serif text-xl sm:text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
              Daily Itinerary
            </h3>
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => changeDate(-1)}
                aria-label="Previous day"
                className="min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] p-1.5 inline-flex items-center justify-center rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] bg-[#F6F4EF] dark:bg-[#121D27] hover:border-[#2C3B4D]/55 dark:hover:border-[#5C738A] text-[#5A6673] dark:text-[#F4F1EC] transition-all duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55"
              >
                <ChevronLeft size={15} />
              </button>
              <div className="flex-1 sm:flex-none justify-center min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-xl bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] text-xs font-medium text-[#182632] dark:text-[#F4F1EC] flex items-center gap-2 tabular-nums font-mono whitespace-nowrap">
                <Calendar size={12} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
                {selectedDate}
              </div>
              <button
                type="button"
                onClick={() => changeDate(1)}
                aria-label="Next day"
                className="min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] p-1.5 inline-flex items-center justify-center rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] bg-[#F6F4EF] dark:bg-[#121D27] hover:border-[#2C3B4D]/55 dark:hover:border-[#5C738A] text-[#5A6673] dark:text-[#F4F1EC] transition-all duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55"
              >
                <ChevronRight size={15} />
              </button>
            </div>
            {renderLegend('hidden lg:flex pl-1')}
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap w-full sm:w-auto">
          {blocks.length === 0 && onLoadSamples && (
            <button
              type="button"
              disabled={isSeedingSamples}
              onClick={onLoadSamples}
              className="flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-medium rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55"
            >
              {isSeedingSamples ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {isSeedingSamples ? 'Restoring...' : 'Restore Sample Data'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddBlock()}
            className="flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
          >
            <Plus size={14} />
            New Session
          </button>
        </div>
      </div>

      {/* Legend on small/tablet screens */}
      {renderLegend('flex lg:hidden flex-wrap pt-3')}

      {/* Mobile stacked card list view (< 640px) */}
      <div className="sm:hidden flex-1 overflow-y-auto mt-3 space-y-2.5 pr-0.5">
        {enrichedBlocks.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4 rounded-xl bg-[#F2EDE4] dark:bg-[#0D151D] border border-[rgba(44,59,77,0.12)] dark:border-[rgba(201,193,177,0.14)]">
            <Calendar size={20} className="text-[#5A6673]/50 dark:text-[#C9C1B1]/40 mb-2" />
            <p className="text-sm font-medium text-[#182632] dark:text-[#F4F1EC]">
              No sessions scheduled
            </p>
            <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] mt-1">
              Tap + New Session to plan this day.
            </p>
          </div>
        ) : (
          enrichedBlocks.map((entry) => {
            const {
              block,
              metrics,
              isRecurringInstance,
              actualMinutes,
              hasActualDuration,
              isDone,
              actualCoveragePct,
              overtimeMinutes,
            } = entry;
            const isLoggingThis = loggingBlockId === block.id;

            return (
              <div
                key={`mob_${block.id}_${isRecurringInstance ? selectedDate : 'origin'}`}
                className="relative rounded-xl border border-[rgba(44,59,77,0.20)] dark:border-[rgba(201,193,177,0.22)] overflow-hidden bg-[#FFFFFF] dark:bg-[#16222E] shadow-[0_1px_2px_rgba(16,25,34,0.08)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.32)] min-h-[68px] transition-all duration-150"
              >
                {/* Solid Left Status Rail */}
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-[4px] z-20 ${
                    isDone ? 'bg-[#C26B4E]' : 'bg-[#2C3B4D] dark:bg-[#5C738A]'
                  }`}
                />
                {/* Subtle Planned wash */}
                <div
                  className="absolute inset-0 pointer-events-none bg-[rgba(44,59,77,0.03)] dark:bg-[rgba(92,115,138,0.08)]"
                  aria-hidden="true"
                />
                {/* Actual progress fill */}
                {actualCoveragePct > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 pointer-events-none bg-[rgba(194,107,78,0.16)] dark:bg-[rgba(194,107,78,0.22)] transition-all duration-300"
                    style={{ width: `${actualCoveragePct}%` }}
                    aria-hidden="true"
                  />
                )}

                <div className="relative z-10 pl-3.5 pr-2.5 py-2.5">
                  <div className="flex items-center justify-between gap-2 min-h-[52px]">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 min-w-0 flex-nowrap">
                        <span className="text-[13px] font-medium truncate text-[#182632] dark:text-[#F4F1EC] min-w-0">
                          {block.title}
                        </span>
                        {isDone && (
                          <Check
                            size={12}
                            strokeWidth={2.5}
                            className="text-[#C26B4E] shrink-0"
                          />
                        )}
                        {block.isRecurring && (
                          <span
                            title="Daily recurring routine"
                            className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] uppercase tracking-[0.05em] font-medium bg-[#2C3B4D]/10 dark:bg-[#F4F1EC]/10 text-[#2C3B4D] dark:text-[#C9C1B1] leading-none shrink-0"
                          >
                            <Repeat size={8} />
                            Daily
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-mono text-[#5A6673] dark:text-[#F4F1EC]/80 tabular-nums whitespace-nowrap truncate">
                          {block.startTime}–{block.endTime} ·{' '}
                          {hasActualDuration
                            ? `${actualMinutes}/${metrics.plannedMinutes}m`
                            : `${metrics.plannedMinutes}m`}
                        </span>
                        {overtimeMinutes > 0 && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-dashed border-[#C26B4E]/60 dark:border-amber-500/50 text-[9px] font-mono font-semibold tabular-nums bg-[#C26B4E]/15 text-[#A35139] dark:text-amber-300 leading-none shrink-0">
                            +{overtimeMinutes}m over
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onLogBlock && (
                        <button
                          type="button"
                          onClick={() => handleLogButtonClick(entry)}
                          aria-label={isDone ? `${block.title} completed` : `Log ${block.title}`}
                          className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60 ${
                            isDone
                              ? 'border-[#C26B4E]/50 bg-[#C26B4E]/15 text-[#A35139] dark:text-[#E09073]'
                              : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] bg-[#F6F4EF]/85 dark:bg-[#0D151D]/70 text-[#5A6673] dark:text-[#C9C1B1]'
                          }`}
                        >
                          <Check size={14} strokeWidth={isDone ? 2.5 : 2} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditBlock(block)}
                        aria-label={`Edit ${block.title}`}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] bg-[#F6F4EF]/85 dark:bg-[#0D151D]/70 text-[#182632] dark:text-[#F4F1EC] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBlock(block.id)}
                        aria-label={`Delete ${block.title}`}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] bg-[#F6F4EF]/85 dark:bg-[#0D151D]/70 text-[#182632] dark:text-[#F4F1EC] hover:text-rose-500 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {isLoggingThis && (
                    <form
                      onSubmit={(e) => submitInlineMinutes(e, block)}
                      className="mt-2.5 pt-2.5 border-t border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.14)] flex items-center gap-2"
                    >
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        step={1}
                        inputMode="numeric"
                        autoFocus
                        value={minutesDraft}
                        onChange={(e) => {
                          setMinutesDraft(e.target.value);
                          if (minutesError) setMinutesError(null);
                        }}
                        placeholder="Actual mins"
                        aria-label={`Actual minutes for ${block.title}`}
                        className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#F6F4EF] dark:bg-[#0D151D] px-2.5 text-xs font-mono tabular-nums text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#C26B4E]"
                      />
                      <button
                        type="submit"
                        disabled={!minutesDraft.trim() || parseInt(minutesDraft, 10) <= 0}
                        className="min-h-[36px] px-3 rounded-lg bg-[#A35139] hover:bg-[#C26B4E] text-[#F4F1EC] text-[10px] uppercase tracking-[0.07em] font-semibold disabled:opacity-45 transition-colors"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setLoggingBlockId(null)}
                        aria-label="Cancel log"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#5A6673] dark:text-[#C9C1B1]"
                      >
                        <X size={14} />
                      </button>
                    </form>
                  )}
                  {isLoggingThis && minutesError && (
                    <p className="mt-1 text-[10px] text-[#A35139] dark:text-[#C26B4E]">
                      {minutesError}
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tablet & Desktop 24h timeline */}
      <div
        ref={containerRef}
        className="hidden sm:block flex-1 overflow-y-auto mt-4 pr-2 relative rounded-xl bg-[#F2EDE4] dark:bg-[#0D151D] border border-[rgba(44,59,77,0.14)] dark:border-[rgba(201,193,177,0.14)]"
      >
        <div
          className="relative"
          style={{ height: `${24 * 60 * PIXELS_PER_MIN + TIMELINE_TOP_PAD * 2}px` }}
        >
          {/* Hour gridlines + faint :30 half-hour dashed ticks */}
          {hours.map((hour) => (
            <React.Fragment key={hour}>
              <div
                className="absolute inset-x-0 flex items-start gap-2 sm:gap-3 px-2 sm:px-4 pointer-events-none"
                style={{ top: `${hour * 60 * PIXELS_PER_MIN + TIMELINE_TOP_PAD}px` }}
              >
                <div className="w-12 sm:w-16 text-[11px] font-mono text-[#5A6673] dark:text-[#C9C1B1]/85 text-right shrink-0 -mt-2 tabular-nums">
                  {hour === 0
                    ? '12 AM'
                    : hour === 12
                      ? '12 PM'
                      : hour > 12
                        ? `${hour - 12} PM`
                        : `${hour} AM`}
                </div>
                <div className="flex-1 border-t border-black/[0.07] dark:border-white/[0.08] h-px" />
              </div>

              {/* Faint half-hour dashed tick (:30) */}
              <div
                className="absolute inset-x-0 flex items-start gap-2 sm:gap-3 px-2 sm:px-4 pointer-events-none"
                style={{ top: `${(hour * 60 + 30) * PIXELS_PER_MIN + TIMELINE_TOP_PAD}px` }}
                aria-hidden="true"
              >
                <div className="w-12 sm:w-16 shrink-0" />
                <div className="flex-1 border-t border-dashed border-black/[0.045] dark:border-white/[0.05] h-px" />
              </div>
            </React.Fragment>
          ))}

          {/* Understated live "Now" indicator line with Truffle-Copper dot */}
          {isViewingToday && (
            <div
              className="absolute inset-x-0 flex items-center gap-2 sm:gap-3 px-2 sm:px-4 pointer-events-none z-[12]"
              style={{ top: `${nowTopPx}px` }}
              aria-label={`Current time ${nowLabel}`}
            >
              <div className="w-12 sm:w-16 text-right shrink-0 -mt-[1px]">
                <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold tabular-nums leading-none bg-[#C26B4E] text-[#F4F1EC]">
                  {nowLabel}
                </span>
              </div>
              <div className="flex-1 relative flex items-center">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C26B4E] ring-2 ring-[#F2EDE4] dark:ring-[#0D151D] -ml-[5px] shrink-0" />
                <div className="flex-1 h-[1.5px] bg-[#C26B4E]/80" />
              </div>
            </div>
          )}

          {/* Session Blocks */}
          {enrichedBlocks.map((entry) => {
            const {
              block,
              metrics,
              isRecurringInstance,
              mappedHabit,
              mappedTask,
              actualMinutes,
              hasActualDuration,
              isDone,
              actualCoveragePct,
              overtimeMinutes,
              overtimeTopPx,
              overtimeCapHeightPx,
            } = entry;
            const isLoggingThis = loggingBlockId === block.id;

            return (
              <React.Fragment key={`${block.id}_${isRecurringInstance ? selectedDate : 'origin'}`}>
                {/* Detached dashed amber-copper overtime cap with clear gaps so it never bleeds into the next session title */}
                {overtimeMinutes > 0 && overtimeCapHeightPx >= 10 && (
                  <div
                    className="absolute left-[64px] sm:left-[92px] right-2 sm:right-5 rounded-lg border border-dashed border-[#C26B4E]/60 dark:border-amber-500/50 pointer-events-none z-[2] flex items-center justify-end pr-2.5"
                    style={{
                      top: `${overtimeTopPx}px`,
                      height: `${overtimeCapHeightPx}px`,
                      ...OVERTIME_HATCH_STYLE,
                    }}
                    aria-hidden="true"
                  >
                    {overtimeCapHeightPx >= 18 && (
                      <span className="text-[9px] font-mono font-semibold tabular-nums text-[#A35139] dark:text-amber-300">
                        +{overtimeMinutes}m over
                      </span>
                    )}
                  </div>
                )}

                {/* Elevated Planned Slot Card with 4px inset gap & crisp outer frame */}
                <div
                  className={`absolute left-[64px] sm:left-[92px] right-2 sm:right-5 group z-[5] hover:z-[25] focus-within:z-[25] rounded-xl border overflow-hidden transition-all duration-150 bg-[#FFFFFF] dark:bg-[#16222E] border-[rgba(44,59,77,0.20)] dark:border-[rgba(201,193,177,0.22)] hover:border-[rgba(44,59,77,0.38)] dark:hover:border-[rgba(201,193,177,0.38)] shadow-[0_1px_2px_rgba(16,25,34,0.08)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.32)] hover:shadow-[0_4px_12px_rgba(16,25,34,0.10)] dark:hover:shadow-[0_6px_16px_rgba(0,0,0,0.42)] hover:-translate-y-[1px] ${
                    isLoggingThis ? 'z-[30]' : ''
                  }`}
                  style={{
                    top: `${metrics.cardTopPx}px`,
                    height: isLoggingThis
                      ? `${Math.max(metrics.cardHeightPx, 108)}px`
                      : `${metrics.cardHeightPx}px`,
                  }}
                >
                  {/* Sharp 4px solid left accent rail color-coded by status */}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-0 left-0 w-[4px] z-20 ${
                      isDone ? 'bg-[#C26B4E]' : 'bg-[#2C3B4D] dark:bg-[#5C738A]'
                    }`}
                  />

                  {/* Subtle tinted surface wash for clean contrast */}
                  <div
                    className="absolute inset-0 pointer-events-none bg-[rgba(44,59,77,0.03)] dark:bg-[rgba(92,115,138,0.08)]"
                    aria-hidden="true"
                  />

                  {/* Translucent Truffle-Copper actual fill */}
                  {actualCoveragePct > 0 && (
                    <div
                      className="absolute inset-x-0 top-0 pointer-events-none transition-all duration-300 bg-[rgba(194,107,78,0.16)] dark:bg-[rgba(194,107,78,0.22)]"
                      style={{
                        height: `${actualCoveragePct}%`,
                        borderBottom:
                          actualCoveragePct < 100
                            ? '1.5px solid rgba(194, 107, 78, 0.72)'
                            : undefined,
                      }}
                      aria-hidden="true"
                    />
                  )}

                  {/* Card Foreground Content */}
                  <div className="relative z-10 pl-4 pr-3 py-1.5 flex flex-col justify-center h-full">
                    <div className="flex justify-between items-center gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-nowrap">
                          <span className="text-[13px] sm:text-sm font-medium truncate text-[#182632] dark:text-[#F4F1EC] min-w-0">
                            {block.title}
                          </span>
                          {isDone && (
                            <Check
                              size={13}
                              strokeWidth={2.5}
                              className="text-[#C26B4E] shrink-0"
                            />
                          )}
                          {block.isRecurring && (
                            <span
                              title="Daily recurring routine"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] uppercase tracking-[0.06em] font-medium bg-[#2C3B4D]/10 dark:bg-[#F4F1EC]/10 text-[#2C3B4D] dark:text-[#C9C1B1] leading-none shrink-0"
                            >
                              <Repeat size={9} />
                              Daily
                            </span>
                          )}
                          {overtimeMinutes > 0 && overtimeCapHeightPx < 18 && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-dashed border-[#C26B4E]/60 dark:border-amber-500/50 text-[10px] font-mono font-semibold tabular-nums bg-[#C26B4E]/15 text-[#A35139] dark:text-amber-300 leading-none shrink-0">
                              +{overtimeMinutes}m over
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 min-w-0 mt-0.5">
                          <span className="text-[11px] font-mono text-[#5A6673] dark:text-[#F4F1EC]/75 tabular-nums whitespace-nowrap truncate">
                            {block.startTime}–{block.endTime} ·{' '}
                            {hasActualDuration
                              ? `Planned ${metrics.plannedMinutes}m · Actual ${actualMinutes}m`
                              : mappedHabit
                                ? `${metrics.plannedMinutes}m · ${mappedHabit.name}`
                                : mappedTask
                                  ? `${metrics.plannedMinutes}m · ${mappedTask.title}`
                                  : `${metrics.plannedMinutes}m`}
                          </span>
                        </div>
                      </div>

                      {/* Subtle Quick Actions: Log / Edit / Delete */}
                      <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 shrink-0">
                        {onLogBlock && (
                          <button
                            type="button"
                            onClick={() => handleLogButtonClick(entry)}
                            title={isDone ? 'Logged' : 'Log session'}
                            aria-label={isDone ? `${block.title} completed` : `Log ${block.title}`}
                            className={`p-1.5 rounded-lg border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60 ${
                              isDone
                                ? 'border-[#C26B4E]/50 bg-[#C26B4E]/15 text-[#A35139] dark:text-[#E09073]'
                                : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#FFFFFF]/90 dark:bg-[#0D151D]/80 hover:border-[#C26B4E]/60 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#A35139] dark:hover:text-[#C26B4E]'
                            }`}
                          >
                            <Check size={13} strokeWidth={isDone ? 2.5 : 2} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditBlock(block)}
                          title="Edit session"
                          aria-label={`Edit ${block.title}`}
                          className="p-1.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#FFFFFF]/90 dark:bg-[#0D151D]/80 hover:border-[#2C3B4D]/50 dark:hover:border-[#5C738A] text-[#182632] dark:text-[#F4F1EC] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBlock(block.id)}
                          title="Delete session"
                          aria-label={`Delete ${block.title}`}
                          className="p-1.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#FFFFFF]/90 dark:bg-[#0D151D]/80 hover:border-rose-500/40 hover:bg-rose-500/10 text-[#182632] dark:text-[#F4F1EC] hover:text-rose-500 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {isLoggingThis && (
                      <form
                        onSubmit={(e) => submitInlineMinutes(e, block)}
                        className="mt-2 pt-2 border-t border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.14)] flex items-center gap-2"
                      >
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          step={1}
                          autoFocus
                          value={minutesDraft}
                          onChange={(e) => {
                            setMinutesDraft(e.target.value);
                            if (minutesError) setMinutesError(null);
                          }}
                          placeholder="Actual minutes"
                          aria-label={`Actual minutes completed for ${block.title}`}
                          className="w-32 h-7 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#F6F4EF] dark:bg-[#0D151D] px-2.5 text-xs font-mono tabular-nums text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#C26B4E]"
                        />
                        <button
                          type="submit"
                          disabled={!minutesDraft.trim() || parseInt(minutesDraft, 10) <= 0}
                          className="h-7 px-3 rounded-lg bg-[#A35139] hover:bg-[#C26B4E] text-[#F4F1EC] text-[10px] uppercase tracking-[0.07em] font-semibold disabled:opacity-45 transition-colors"
                        >
                          Log mins
                        </button>
                        <button
                          type="button"
                          onClick={() => setLoggingBlockId(null)}
                          className="h-7 px-2 rounded-lg text-[10px] uppercase tracking-[0.06em] text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC]"
                        >
                          Cancel
                        </button>
                        {minutesError && (
                          <span className="text-[10px] text-[#A35139] dark:text-[#C26B4E]">
                            {minutesError}
                          </span>
                        )}
                      </form>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default React.memo(TimeBlocker);
