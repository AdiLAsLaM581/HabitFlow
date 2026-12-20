import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Check,
  Flame,
  Zap,
  Target,
  Clock,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Repeat,
  Sparkles,
} from 'lucide-react';
import {
  GOAL_TRACKS,
  GoalTrackId,
  TemplateBlock,
  TemplateHabit,
  TemplateTask,
  getTemplatesForGoals,
} from '../services/goalTemplates';

export interface SelectedOnboardingTemplates {
  habits: TemplateHabit[];
  tasks: TemplateTask[];
  blocks: TemplateBlock[];
}

interface GoalOnboardingModalProps {
  isOpen: boolean;
  mode: 'onboarding' | 'templates';
  isApplying: boolean;
  onSkip: () => void;
  onClose: () => void;
  onApply: (selected: SelectedOnboardingTemplates) => Promise<void>;
}

const QUADRANT_LABELS: Record<string, string> = {
  URGENT_IMPORTANT: 'Do First',
  NOT_URGENT_IMPORTANT: 'Schedule',
  URGENT_NOT_IMPORTANT: 'Delegate',
  NOT_URGENT_NOT_IMPORTANT: 'Backlog',
};

const GoalOnboardingModal: React.FC<GoalOnboardingModalProps> = ({
  isOpen,
  mode,
  isApplying,
  onSkip,
  onClose,
  onApply,
}) => {
  const [step, setStep] = useState<'goals' | 'preview'>('goals');
  const [selectedGoals, setSelectedGoals] = useState<GoalTrackId[]>([]);
  const [selectedHabitKeys, setSelectedHabitKeys] = useState<Set<string>>(new Set());
  const [selectedTaskKeys, setSelectedTaskKeys] = useState<Set<string>>(new Set());
  const [selectedBlockKeys, setSelectedBlockKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen) return;
    setStep('goals');
    setSelectedGoals([]);
    setSelectedHabitKeys(new Set());
    setSelectedTaskKeys(new Set());
    setSelectedBlockKeys(new Set());
  }, [isOpen]);

  const aggregated = useMemo(
    () => getTemplatesForGoals(selectedGoals),
    [selectedGoals]
  );

  const toggleGoal = (goalId: GoalTrackId) => {
    setSelectedGoals((prev) =>
      prev.includes(goalId) ? prev.filter((id) => id !== goalId) : [...prev, goalId]
    );
  };

  const enterPreview = () => {
    if (selectedGoals.length === 0) return;
    const next = getTemplatesForGoals(selectedGoals);
    setSelectedHabitKeys(new Set(next.habits.map((h) => h.key)));
    setSelectedTaskKeys(new Set(next.tasks.map((t) => t.key)));
    setSelectedBlockKeys(new Set(next.blocks.map((b) => b.key)));
    setStep('preview');
  };

  const toggleKey = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    key: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const streakTemplates = aggregated.habits.filter((h) => h.type === 'streak');
  const protocolTemplates = aggregated.habits.filter((h) => h.type === 'instant');

  const totalAvailable =
    aggregated.habits.length + aggregated.tasks.length + aggregated.blocks.length;
  const totalSelected =
    selectedHabitKeys.size + selectedTaskKeys.size + selectedBlockKeys.size;

  const handleToggleAll = () => {
    if (totalSelected === totalAvailable) {
      setSelectedHabitKeys(new Set());
      setSelectedTaskKeys(new Set());
      setSelectedBlockKeys(new Set());
    } else {
      setSelectedHabitKeys(new Set(aggregated.habits.map((h) => h.key)));
      setSelectedTaskKeys(new Set(aggregated.tasks.map((t) => t.key)));
      setSelectedBlockKeys(new Set(aggregated.blocks.map((b) => b.key)));
    }
  };

  const handleConfirmApply = async () => {
    if (totalSelected === 0 || isApplying) return;
    await onApply({
      habits: aggregated.habits.filter((h) => selectedHabitKeys.has(h.key)),
      tasks: aggregated.tasks.filter((t) => selectedTaskKeys.has(t.key)),
      blocks: aggregated.blocks.filter((b) => selectedBlockKeys.has(b.key)),
    });
  };

  const dismissLabel = mode === 'onboarding' ? 'Start Fresh (Empty Workspace)' : 'Close';

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={mode === 'onboarding' ? onSkip : onClose}
            className="absolute inset-0 bg-[#101922]/75 backdrop-blur-xs"
          />
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-[calc(100%-1.5rem)] max-w-2xl max-h-[90dvh] flex flex-col bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 sm:px-8 pt-5 sm:pt-6 pb-4 sm:pb-5 border-b border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] flex items-start justify-between gap-3 sm:gap-4 shrink-0">
              <div>
                <p className="text-[11px] uppercase tracking-[0.09em] font-medium text-[#A35139] dark:text-[#C26B4E] flex items-center gap-1.5">
                  <Sparkles size={11} />
                  {mode === 'onboarding' ? 'Optional Setup' : 'Starter Packs'}
                </p>
                <h2
                  id="onboarding-modal-title"
                  className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-1"
                >
                  {mode === 'onboarding'
                    ? 'Personalize Your Workspace'
                    : 'Setup Templates'}
                </h2>
                <p className="text-xs sm:text-sm text-[#5A6673] dark:text-[#C9C1B1] mt-1">
                  {step === 'goals'
                    ? 'Choose focus packs to preview clean Day 1 templates, or start completely blank.'
                    : 'Only the items you keep checked will be added. Existing items are never overwritten.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {mode === 'onboarding' && (
                  <button
                    type="button"
                    onClick={onSkip}
                    disabled={isApplying}
                    className="hidden sm:inline-flex text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] transition-colors whitespace-nowrap px-2 py-1"
                  >
                    Start fresh
                  </button>
                )}
                <button
                  type="button"
                  onClick={mode === 'onboarding' ? onSkip : onClose}
                  aria-label={dismissLabel}
                  disabled={isApplying}
                  className="p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D]/60 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="px-4 sm:px-8 py-4 sm:py-6 overflow-y-auto flex-1">
              {step === 'goals' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {GOAL_TRACKS.map((track) => {
                    const active = selectedGoals.includes(track.id);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => toggleGoal(track.id)}
                        className={`group relative text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${
                          active
                            ? 'bg-[#A35139]/[0.08] dark:bg-[#A35139]/18 border-[#A35139] dark:border-[#C26B4E]'
                            : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] hover:border-[#2C3B4D]/50 dark:hover:border-[#C9C1B1]/35'
                        } ${track.id === 'clean_living' ? 'sm:col-span-2' : ''}`}
                      >
                        <span className="text-xl leading-none mt-0.5 shrink-0" aria-hidden="true">
                          {track.icon}
                        </span>
                        <div className="min-w-0 flex-1 pr-6">
                          <div className="text-sm font-semibold text-[#182632] dark:text-[#F4F1EC]">
                            {track.title}
                          </div>
                          <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] mt-1 leading-relaxed">
                            {track.subtitle}
                          </p>
                          <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#5A6673]/85 dark:text-[#C9C1B1]/75 mt-2">
                            {track.habits.length} habits · {track.tasks.length} priorities ·{' '}
                            {track.blocks.length} sessions
                          </div>
                        </div>
                        <span
                          className={`absolute top-3.5 right-3.5 w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                            active
                              ? 'bg-[#A35139] dark:bg-[#C26B4E] border-[#A35139] dark:border-[#C26B4E] text-[#F4F1EC]'
                              : 'border-[#2C3B4D]/25 dark:border-[rgba(201,193,177,0.28)] bg-transparent'
                          }`}
                        >
                          {active && <Check size={12} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-mono text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
                      {totalSelected} of {totalAvailable} templates selected (Day 1 · uncompleted)
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleAll}
                      className="text-[11px] uppercase tracking-[0.07em] font-semibold text-[#A35139] dark:text-[#C26B4E] hover:underline"
                    >
                      {totalSelected === totalAvailable ? 'Deselect all' : 'Select all'}
                    </button>
                  </div>

                  {/* Streaks */}
                  {streakTemplates.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-2.5 text-[11px] uppercase tracking-[0.08em] font-semibold text-[#5A6673] dark:text-[#C9C1B1]">
                        <Flame size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                        Streaks
                      </div>
                      <div className="space-y-2">
                        {streakTemplates.map((h) => {
                          const checked = selectedHabitKeys.has(h.key);
                          return (
                            <label
                              key={h.key}
                              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#A35139]/[0.07] dark:bg-[#A35139]/14 border-[#A35139]/40 dark:border-[#C26B4E]/45'
                                  : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)] opacity-75'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleKey(setSelectedHabitKeys, h.key)}
                                className="accent-[#A35139] w-4 h-4 rounded shrink-0"
                              />
                              <span className="text-base leading-none shrink-0">{h.icon}</span>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[#182632] dark:text-[#F4F1EC] truncate">
                                  {h.name}
                                </div>
                                <div className="text-[10px] font-mono text-[#5A6673] dark:text-[#C9C1B1]">
                                  Day 1 streak{h.targetTime ? ` · @ ${h.targetTime}` : ''}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Active Protocols */}
                  {protocolTemplates.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-2.5 text-[11px] uppercase tracking-[0.08em] font-semibold text-[#5A6673] dark:text-[#C9C1B1]">
                        <Zap size={13} className="text-[#2C3B4D] dark:text-[#C9C1B1]" />
                        Active Protocols
                      </div>
                      <div className="space-y-2">
                        {protocolTemplates.map((h) => {
                          const checked = selectedHabitKeys.has(h.key);
                          return (
                            <label
                              key={h.key}
                              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#2C3B4D]/[0.07] dark:bg-[#2C3B4D]/45 border-[#2C3B4D]/35 dark:border-[#556E8A]'
                                  : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)] opacity-75'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleKey(setSelectedHabitKeys, h.key)}
                                className="accent-[#A35139] w-4 h-4 rounded shrink-0"
                              />
                              <span className="text-base leading-none shrink-0">{h.icon}</span>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[#182632] dark:text-[#F4F1EC] truncate">
                                  {h.name}
                                </div>
                                <div className="text-[10px] font-mono text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
                                  {h.targetDuration} min · +{h.targetDuration} XP at 100%
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Priorities */}
                  {aggregated.tasks.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-2.5 text-[11px] uppercase tracking-[0.08em] font-semibold text-[#5A6673] dark:text-[#C9C1B1]">
                        <Target size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                        Priorities
                      </div>
                      <div className="space-y-2">
                        {aggregated.tasks.map((t) => {
                          const checked = selectedTaskKeys.has(t.key);
                          return (
                            <label
                              key={t.key}
                              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#2C3B4D]/[0.06] dark:bg-[#2C3B4D]/35 border-[#2C3B4D]/30 dark:border-[#556E8A]/80'
                                  : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)] opacity-75'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleKey(setSelectedTaskKeys, t.key)}
                                className="accent-[#A35139] w-4 h-4 rounded shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[#182632] dark:text-[#F4F1EC] truncate">
                                  {t.title}
                                </div>
                                <div className="text-[10px] font-mono text-[#5A6673] dark:text-[#C9C1B1]">
                                  {QUADRANT_LABELS[t.quadrant] ?? t.quadrant}
                                  {t.duration ? ` · ${t.duration}m` : ''}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Schedule */}
                  {aggregated.blocks.length > 0 && (
                    <div>
                      <div className="flex items-center gap-2 mb-2.5 text-[11px] uppercase tracking-[0.08em] font-semibold text-[#5A6673] dark:text-[#C9C1B1]">
                        <Clock size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                        Schedule (Daily Routines)
                      </div>
                      <div className="space-y-2">
                        {aggregated.blocks.map((b) => {
                          const checked = selectedBlockKeys.has(b.key);
                          return (
                            <label
                              key={b.key}
                              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#2C3B4D]/[0.06] dark:bg-[#2C3B4D]/35 border-[#2C3B4D]/30 dark:border-[#556E8A]/80'
                                  : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)] opacity-75'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleKey(setSelectedBlockKeys, b.key)}
                                className="accent-[#A35139] w-4 h-4 rounded shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium text-[#182632] dark:text-[#F4F1EC] truncate">
                                    {b.title}
                                  </span>
                                  {b.isRecurring && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] uppercase tracking-[0.05em] bg-[#2C3B4D]/12 dark:bg-[#F4F1EC]/10 text-[#2C3B4D] dark:text-[#C9C1B1] shrink-0">
                                      <Repeat size={8} />
                                      Daily
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
                                  {b.startTime} – {b.endTime}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-8 py-3.5 sm:py-4 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 bg-[#F6F4EF]/60 dark:bg-[#121D27]/60 shrink-0">
              {step === 'goals' ? (
                <>
                  <button
                    type="button"
                    onClick={mode === 'onboarding' ? onSkip : onClose}
                    disabled={isApplying}
                    className="text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] px-2 py-2 transition-colors"
                  >
                    {dismissLabel}
                  </button>
                  <button
                    type="button"
                    disabled={selectedGoals.length === 0}
                    onClick={enterPreview}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Preview templates
                    <ArrowRight size={13} />
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isApplying}
                      onClick={() => setStep('goals')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#FFFFFF] dark:hover:bg-[#2C3B4D] transition-colors"
                    >
                      <ArrowLeft size={12} />
                      Back
                    </button>
                    {mode === 'onboarding' && (
                      <button
                        type="button"
                        onClick={onSkip}
                        disabled={isApplying}
                        className="text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] px-1 py-2 transition-colors"
                      >
                        Start fresh (empty)
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={totalSelected === 0 || isApplying}
                    onClick={handleConfirmApply}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {isApplying ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    {isApplying
                      ? 'Adding templates...'
                      : `Add ${totalSelected} Selected ${totalSelected === 1 ? 'Template' : 'Templates'}`}
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default GoalOnboardingModal;
