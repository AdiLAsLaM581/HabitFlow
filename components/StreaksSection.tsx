import React, { useMemo } from 'react';
import {
  Flame,
  Shield,
  Crown,
  Sparkles,
  Check,
  Loader2,
  Edit3,
  Trash2,
  RotateCcw,
  Plus,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Habit, HabitLog } from '../types';

interface StreaksSectionProps {
  streakHabits: Habit[];
  logs: HabitLog[];
  todayStr: string;
  yesterdayStr: string;
  recoveryTokensRemaining: number;
  busyKeys: Set<string>;
  onCheckIn: (habitId: string) => void;
  onRecoverStreak: (habitId: string) => void;
  onEdit: (habit: Habit) => void;
  onDelete: (habitId: string, label: string) => void;
  onAddStreak: () => void;
}

interface MilestoneTier {
  label: string;
  icon: typeof Flame;
  iconColor: string;
  iconBg: string;
  ringClass: string;
  barColor: string;
  nextTarget: number | null;
  nextLabel: string | null;
  tierStart: number;
}

export function getStreakMilestone(days: number): MilestoneTier {
  if (days >= 50) {
    return {
      label: 'Mastery',
      icon: Crown,
      iconColor: 'text-[#F4F1EC] dark:text-[#F4F1EC]',
      iconBg: 'bg-[#2C3B4D] dark:bg-[#121D27]',
      ringClass: 'ring-2 ring-[#C26B4E] shadow-[0_0_14px_rgba(194,107,78,0.28)]',
      barColor: 'bg-gradient-to-r from-[#C26B4E] to-[#F4F1EC]',
      nextTarget: null,
      nextLabel: null,
      tierStart: 50,
    };
  }
  if (days >= 20) {
    return {
      label: 'Unstoppable',
      icon: Shield,
      iconColor: 'text-[#D4A359]',
      iconBg: 'bg-[#D4A359]/12 dark:bg-[#D4A359]/15',
      ringClass: 'ring-1 ring-[#D4A359]/45',
      barColor: 'bg-[#D4A359]',
      nextTarget: 50,
      nextLabel: 'Mastery',
      tierStart: 20,
    };
  }
  if (days >= 10) {
    return {
      label: 'Locked in',
      icon: Flame,
      iconColor: 'text-[#C26B4E]',
      iconBg: 'bg-[#C26B4E]/12 dark:bg-[#C26B4E]/16',
      ringClass: 'ring-1 ring-[#C26B4E]/40',
      barColor: 'bg-[#C26B4E]',
      nextTarget: 20,
      nextLabel: 'Unstoppable',
      tierStart: 10,
    };
  }
  return {
    label: days > 0 ? 'Building momentum' : 'Ready to start',
    icon: Sparkles,
    iconColor: 'text-[#5A6673] dark:text-[#C9C1B1]',
    iconBg: 'bg-[#F6F4EF] dark:bg-[#C9C1B1]/[0.10]',
    ringClass: 'ring-1 ring-[#E3DDD3] dark:ring-[#C9C1B1]/25',
    barColor: 'bg-[#5A6673] dark:bg-[#C9C1B1]',
    nextTarget: 10,
    nextLabel: 'Locked in',
    tierStart: 0,
  };
}

const StreaksSection: React.FC<StreaksSectionProps> = ({
  streakHabits,
  logs,
  todayStr,
  yesterdayStr,
  recoveryTokensRemaining,
  busyKeys,
  onCheckIn,
  onRecoverStreak,
  onEdit,
  onDelete,
  onAddStreak,
}) => {
  const { todayLogByHabitId, yesterdayLogByHabitId, olderHistoryHabitIds } = useMemo(() => {
    const todayMap = new Map<string, HabitLog>();
    const yesterdayMap = new Map<string, HabitLog>();
    const olderSet = new Set<string>();
    for (const log of logs) {
      if (log.date === todayStr && log.completed) {
        todayMap.set(log.habitId, log);
      } else if (log.date === yesterdayStr && (log.completed || log.status === 'recovered')) {
        yesterdayMap.set(log.habitId, log);
      } else if (log.date < yesterdayStr) {
        olderSet.add(log.habitId);
      }
    }
    return {
      todayLogByHabitId: todayMap,
      yesterdayLogByHabitId: yesterdayMap,
      olderHistoryHabitIds: olderSet,
    };
  }, [logs, todayStr, yesterdayStr]);

  const sortedStreaks = useMemo(() => {
    return [...streakHabits].sort((a, b) => {
      const aDone = todayLogByHabitId.has(a.id) ? 1 : 0;
      const bDone = todayLogByHabitId.has(b.id) ? 1 : 0;
      return aDone - bDone;
    });
  }, [streakHabits, todayLogByHabitId]);

  const totalCount = streakHabits.length;
  const completedCount = useMemo(
    () => streakHabits.reduce((sum, h) => sum + (todayLogByHabitId.has(h.id) ? 1 : 0), 0),
    [streakHabits, todayLogByHabitId]
  );
  const remainingCount = Math.max(0, totalCount - completedCount);
  const overallProgressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const allComplete = totalCount > 0 && remainingCount === 0;

  return (
    <section>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#A35139] dark:text-[#C26B4E]">
            Consecutive Cadence
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-1">
            <h2 className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
              Streaks
            </h2>
            {totalCount > 0 && (
              <span
                className={`text-xs font-mono tabular-nums ${
                  allComplete
                    ? 'text-[#A35139] dark:text-[#C26B4E] font-medium'
                    : 'text-[#5A6673] dark:text-[#C9C1B1]'
                }`}
              >
                {allComplete
                  ? `${completedCount} / ${totalCount} completed`
                  : `${remainingCount} left to complete · ${completedCount} / ${totalCount}`}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] text-[10px] uppercase tracking-[0.06em] font-medium text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
              <RotateCcw size={10} className="text-[#D4A359] shrink-0" />
              {recoveryTokensRemaining} recovery {recoveryTokensRemaining === 1 ? 'token' : 'tokens'} left this month
            </span>
          </div>
          {totalCount > 0 && (
            <div className="mt-3 max-w-xs h-1.5 w-full rounded-full bg-[#E9E4DA] dark:bg-[#121D27] border border-[#E3DDD3]/70 dark:border-[rgba(201,193,177,0.10)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#A35139] dark:bg-[#C26B4E] transition-all duration-300"
                style={{ width: `${overallProgressPct}%` }}
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onAddStreak}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#FFFFFF] dark:bg-[#182632] hover:border-[#A35139]/55 dark:hover:border-[#C26B4E]/60 text-[#182632] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 w-full sm:w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55"
        >
          <Plus size={12} className="text-[#A35139] dark:text-[#C26B4E]" />
          New Streak
        </button>
      </div>

      {allComplete && (
        <div className="mb-4 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#A35139]/[0.08] dark:bg-[#A35139]/14 border border-[#A35139]/25 dark:border-[#C26B4E]/35 text-xs text-[#182632] dark:text-[#F4F1EC]">
          <Check size={14} strokeWidth={2.5} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
          <span className="font-medium">All streaks checked in for today.</span>
          <span className="ml-auto font-mono text-[11px] text-[#A35139] dark:text-[#C26B4E] tabular-nums">
            100%
          </span>
        </div>
      )}

      {streakHabits.length === 0 ? (
        <div className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-6 sm:p-8 text-center">
          <p className="font-serif text-lg text-[#182632] dark:text-[#F4F1EC]">
            No active streaks yet
          </p>
          <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] mt-1.5 mb-4">
            Create a Streak Habit to track consecutive days, milestones, and recovery tokens.
          </p>
          <button
            type="button"
            onClick={onAddStreak}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
          >
            <Plus size={12} />
            Create Streak Habit
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {sortedStreaks.map((habit) => {
            const tier = getStreakMilestone(habit.streak);
            const TierIcon = tier.icon;

            const todayLog = todayLogByHabitId.get(habit.id);
            const yesterdayLog = yesterdayLogByHabitId.get(habit.id);
            const hasOlderHistory =
              olderHistoryHabitIds.has(habit.id) ||
              (habit.lastCompleted !== null && habit.lastCompleted < yesterdayStr);
            const isYesterdayRecovered = yesterdayLog?.status === 'recovered';
            const isAtRisk =
              habit.streak > 0 &&
              !yesterdayLog &&
              (hasOlderHistory || habit.streak >= 2);

            const bestStreak = Math.max(habit.bestStreak ?? habit.streak, habit.streak);
            const checkInBusy = busyKeys.has(`habit_toggle_${habit.id}`);
            const recoverBusy = busyKeys.has(`recover_streak_${habit.id}`);

            const progressPct = tier.nextTarget
              ? Math.min(100, Math.max(0, Math.round((habit.streak / tier.nextTarget) * 100)))
              : 100;

            return (
              <motion.article
                key={habit.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className={`group flex flex-col h-full rounded-2xl border p-4 sm:p-5 transition-all duration-200 min-w-0 ${
                  todayLog
                    ? 'bg-[#FFFFFF]/70 dark:bg-[#121D27]/75 border-[#E3DDD3]/80 dark:border-[#C26B4E]/28 opacity-[0.82]'
                    : 'bg-[#FFFFFF] dark:bg-[#182632] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] hover:border-[#2C3B4D]/40 dark:hover:border-[#C26B4E]/45 hover:shadow-[0_4px_14px_rgba(16,25,34,0.06)] dark:hover:shadow-[0_6px_18px_rgba(0,0,0,0.28)] hover:-translate-y-[1px]'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E3DDD3]/75 dark:border-[rgba(201,193,177,0.12)]">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tier.iconBg} ${tier.ringClass}`}
                    >
                      <TierIcon size={19} className={tier.iconColor} strokeWidth={2} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-[0.09em] font-semibold text-[#5A6673] dark:text-[#C9C1B1] flex items-center gap-1.5">
                        <span className={habit.streak >= 10 ? tier.iconColor : 'text-[#5A6673] dark:text-[#C9C1B1]'}>
                          {tier.label}
                        </span>
                        {isYesterdayRecovered && (
                          <span className="text-[#D4A359]">· Recovered</span>
                        )}
                      </p>
                      <h3 className="text-[15px] font-semibold tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-0.5 truncate">
                        {habit.name}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEdit(habit)}
                      aria-label={`Edit ${habit.name}`}
                      className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-2 sm:p-1.5 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] rounded-md transition-all"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(habit.id, habit.name)}
                      aria-label={`Delete ${habit.name}`}
                      className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-2 sm:p-1.5 text-[#5A6673] dark:text-[#C9C1B1] hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition-all"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Day count & best streak */}
                <div className="flex items-baseline justify-between gap-3 mt-4">
                  <div className="font-serif text-3xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] tabular-nums">
                    Day {habit.streak === 0 ? 1 : habit.streak}
                  </div>
                  <div className="text-[11px] font-mono text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
                    Best: <span className="text-[#182632] dark:text-[#F4F1EC]">{bestStreak}d</span>
                  </div>
                </div>

                {/* Progress bar toward next milestone */}
                <div className="mt-4 space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-[#F6F4EF] dark:bg-[#101922] border border-[#E3DDD3]/70 dark:border-[rgba(201,193,177,0.10)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${tier.barColor}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#5A6673] dark:text-[#C9C1B1] font-mono tabular-nums">
                    {tier.nextTarget && tier.nextLabel ? (
                      <span>
                        {habit.streak} / {tier.nextTarget} days to {tier.nextLabel}
                      </span>
                    ) : (
                      <span className="text-[#C26B4E]">Mastery tier achieved</span>
                    )}
                    <span>{progressPct}%</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-auto pt-4 border-t border-[#E3DDD3]/75 dark:border-[rgba(201,193,177,0.12)] space-y-2.5">
                  {isAtRisk && (
                    <button
                      type="button"
                      disabled={recoverBusy || recoveryTokensRemaining <= 0}
                      onClick={() => onRecoverStreak(habit.id)}
                      className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4A359]/55 bg-[#D4A359]/10 hover:bg-[#D4A359]/20 text-[#9B6F29] dark:text-[#D4A359] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A359]/60"
                    >
                      {recoverBusy ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <RotateCcw size={12} />
                      )}
                      {recoverBusy
                        ? 'Recovering...'
                        : recoveryTokensRemaining > 0
                          ? 'Recover Streak (1 token)'
                          : 'No Tokens Left'}
                    </button>
                  )}

                  {todayLog ? (
                    <div className="flex items-center justify-between gap-2 h-10 px-3.5 rounded-xl bg-[#A35139]/[0.10] border border-[#A35139]/35 dark:border-[#C26B4E]/45">
                      <span className="inline-flex items-center gap-2 text-xs font-medium text-[#A35139] dark:text-[#C26B4E] font-mono tabular-nums">
                        <Check size={13} strokeWidth={2.5} />
                        Checked in today
                      </span>
                      <button
                        type="button"
                        disabled={checkInBusy}
                        onClick={() => onCheckIn(habit.id)}
                        className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.06em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] transition-all duration-150 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55 rounded"
                      >
                        {checkInBusy && <Loader2 size={11} className="animate-spin" />}
                        Undo
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={checkInBusy}
                      onClick={() => onCheckIn(habit.id)}
                      className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
                    >
                      {checkInBusy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Check size={13} strokeWidth={2.5} />
                      )}
                      {checkInBusy ? 'Checking in...' : 'Check In Today'}
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default React.memo(StreaksSection);
