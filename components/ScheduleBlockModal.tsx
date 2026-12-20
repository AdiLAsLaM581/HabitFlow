import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Loader2, Repeat, Clock, AlertTriangle, Sparkles } from 'lucide-react';
import { Habit, Task, TaskQuadrant, TimeBlock } from '../types';
import { isStreakHabit } from '../services/firestoreService';
import {
  computeDurationMinutes,
  findScheduleConflict,
  formatTime12h,
  suggestOpenTimeSlots,
} from '../services/scheduleSlots';

interface ScheduleBlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingBlock: TimeBlock | null;
  habits: Habit[];
  tasks: Task[];
  timeBlocks: TimeBlock[];
  scheduleDate: string;
  selectedParentBlockId?: string;
  isSaving: boolean;
  onSave: (
    title: string,
    startTime: string,
    endTime: string,
    color: string,
    relatedId?: string,
    parentId?: string,
    isRecurring?: boolean
  ) => void;
}

const addMinutesToTime = (startTime: string, minutes: number): string => {
  const [h, m] = startTime.split(':').map(Number);
  const startTotal = (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
  const endTotal = Math.min(23 * 60 + 59, Math.max(startTotal + 1, startTotal + Math.round(minutes)));
  const endH = Math.floor(endTotal / 60);
  const endM = endTotal % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
};

const ScheduleBlockModal: React.FC<ScheduleBlockModalProps> = ({
  isOpen,
  onClose,
  editingBlock,
  habits,
  tasks,
  timeBlocks,
  scheduleDate,
  selectedParentBlockId,
  isSaving,
  onSave,
}) => {
  const [relatedId, setRelatedId] = useState('');
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [endTimeTouched, setEndTimeTouched] = useState(false);
  const [color, setColor] = useState('#2C3B4D');
  const [isRecurring, setIsRecurring] = useState(false);

  // ONLY time-based Active Protocols (type === 'instant' / non-streak with targetDuration > 0)
  const timeBasedProtocols = useMemo(
    () =>
      habits.filter(
        (h) => !isStreakHabit(h) && typeof h.targetDuration === 'number' && h.targetDuration > 0
      ),
    [habits]
  );

  // Open Q1 / Do Now tasks from Priorities
  const doNowTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.completed && t.quadrant === TaskQuadrant.URGENT_IMPORTANT
      ),
    [tasks]
  );

  // Open Q2 / Scheduled tasks from Priorities
  const scheduledTasks = useMemo(
    () =>
      tasks.filter(
        (t) => !t.completed && t.quadrant === TaskQuadrant.NOT_URGENT_IMPORTANT
      ),
    [tasks]
  );

  const linkableTasks = useMemo(
    () => [...doNowTasks, ...scheduledTasks],
    [doNowTasks, scheduledTasks]
  );

  // Preserve a legacy link if editing an older block whose target isn't in the filtered list
  const legacyLinkedItem = useMemo(() => {
    if (!editingBlock?.relatedId) return null;
    if (timeBasedProtocols.some((h) => h.id === editingBlock.relatedId)) return null;
    if (linkableTasks.some((t) => t.id === editingBlock.relatedId)) return null;
    const h = habits.find((item) => item.id === editingBlock.relatedId);
    if (h) return { id: h.id, label: `${h.icon} ${h.name} (existing link)` };
    const t = tasks.find((item) => item.id === editingBlock.relatedId);
    if (t) return { id: t.id, label: `${t.title} (existing link)` };
    return null;
  }, [editingBlock, habits, tasks, timeBasedProtocols, linkableTasks]);

  const selectedProtocol = useMemo(
    () => timeBasedProtocols.find((h) => h.id === relatedId) ?? null,
    [relatedId, timeBasedProtocols]
  );

  const selectedTask = useMemo(
    () => linkableTasks.find((t) => t.id === relatedId) ?? null,
    [relatedId, linkableTasks]
  );

  const linkedDuration = selectedProtocol?.targetDuration ?? selectedTask?.duration;

  const computedDuration = useMemo(
    () => computeDurationMinutes(startTime, endTime),
    [startTime, endTime]
  );

  const hasInvalidRange = computedDuration <= 0;

  // Exclude the edited session's own ID from conflict detection
  const excludeBlockIds = useMemo(() => {
    if (!editingBlock) return new Set<string>();
    return new Set<string>([editingBlock.id]);
  }, [editingBlock]);

  // Top-level sessions check against direct blocks + recurring routines on scheduleDate
  const conflictBlock = useMemo(() => {
    if (selectedParentBlockId || hasInvalidRange) return null;
    return findScheduleConflict(
      timeBlocks,
      scheduleDate,
      startTime,
      endTime,
      excludeBlockIds
    );
  }, [selectedParentBlockId, hasInvalidRange, timeBlocks, scheduleDate, startTime, endTime, excludeBlockIds]);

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

  const canSave = !isSaving && !hasInvalidRange && !conflictBlock;

  useEffect(() => {
    if (!isOpen) return;
    if (editingBlock) {
      setRelatedId(editingBlock.relatedId ?? '');
      setTitle(editingBlock.title);
      setStartTime(editingBlock.startTime);
      setEndTime(editingBlock.endTime);
      setEndTimeTouched(true);
      setColor(editingBlock.color || '#2C3B4D');
      setIsRecurring(Boolean(editingBlock.isRecurring));
    } else {
      setRelatedId('');
      setTitle('');
      setStartTime('09:00');
      setEndTime('10:00');
      setEndTimeTouched(false);
      setColor('#2C3B4D');
      setIsRecurring(false);
    }
  }, [isOpen, editingBlock]);

  const handleLinkChange = (nextId: string) => {
    setRelatedId(nextId);
    if (!nextId) {
      setIsRecurring(false);
      setEndTimeTouched(false);
      return;
    }

    const proto = timeBasedProtocols.find((h) => h.id === nextId);
    if (proto) {
      setTitle(proto.name);
      setColor(proto.color || '#2C3B4D');
      const nextDuration = proto.targetDuration ?? 60;
      setEndTime(addMinutesToTime(startTime, nextDuration));
      setEndTimeTouched(false);
      // Default Repeat daily (routine) to ON when linking a protocol
      setIsRecurring(true);
      return;
    }

    const task = linkableTasks.find((t) => t.id === nextId);
    if (task) {
      setTitle(task.title);
      const nextDuration =
        typeof task.duration === 'number' && task.duration > 0 ? task.duration : 60;
      setEndTime(addMinutesToTime(startTime, nextDuration));
      setEndTimeTouched(false);
      setIsRecurring(false);
    }
  };

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime(nextStart);
    if (linkedDuration && linkedDuration > 0 && !endTimeTouched) {
      setEndTime(addMinutesToTime(nextStart, linkedDuration));
    } else if (nextStart >= endTime) {
      setEndTime(addMinutesToTime(nextStart, linkedDuration || 60));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    const resolvedTitle =
      title.trim() || selectedProtocol?.name || selectedTask?.title || '';
    if (!resolvedTitle) return;
    onSave(
      resolvedTitle,
      startTime,
      endTime,
      color,
      relatedId || undefined,
      selectedParentBlockId,
      relatedId ? isRecurring : false
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#101922]/70 backdrop-blur-xs"
          />
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="relative w-[calc(100%-1.5rem)] max-w-lg max-h-[90dvh] overflow-y-auto bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-2xl p-5 sm:p-7"
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-[#A35139] dark:text-[#C26B4E]">
                  Itinerary
                </p>
                <h3
                  id="schedule-modal-title"
                  className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-0.5"
                >
                  {editingBlock ? 'Edit Session' : 'Schedule Session'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC]"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 1. Link Protocol or Task moved to TOP for zero-friction auto-fill */}
              <div>
                <label
                  htmlFor="schedule-link-select"
                  className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                >
                  Link protocol or task
                </label>
                <select
                  id="schedule-link-select"
                  value={relatedId}
                  onChange={(e) => handleLinkChange(e.target.value)}
                  className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] px-3 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]"
                >
                  <option value="">None / Custom session</option>
                  {timeBasedProtocols.length > 0 && (
                    <optgroup label="Timed Protocols">
                      {timeBasedProtocols.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.icon} {h.name} ({h.targetDuration}m)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {doNowTasks.length > 0 && (
                    <optgroup label="Do Now Tasks">
                      {doNowTasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                          {typeof t.duration === 'number' && t.duration > 0 ? ` (${t.duration}m)` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {scheduledTasks.length > 0 && (
                    <optgroup label="Scheduled Tasks">
                      {scheduledTasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                          {typeof t.duration === 'number' && t.duration > 0 ? ` (${t.duration}m)` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {legacyLinkedItem && (
                    <optgroup label="Current link">
                      <option value={legacyLinkedItem.id}>{legacyLinkedItem.label}</option>
                    </optgroup>
                  )}
                </select>
                {linkedDuration && linkedDuration > 0 && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#A35139] dark:text-[#C26B4E]">
                    <Clock size={11} />
                    <span>
                      Auto-filled {linkedDuration} min from{' '}
                      <strong className="font-medium">
                        {selectedProtocol?.name ?? selectedTask?.title}
                      </strong>
                    </span>
                  </p>
                )}
              </div>

              {/* 2. Session Title (auto-filled when linked; required only for custom session) */}
              <div>
                <label
                  htmlFor="schedule-title-input"
                  className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                >
                  Session title{' '}
                  {relatedId && (
                    <span className="normal-case tracking-normal text-[#5A6673]/75 dark:text-[#C9C1B1]/65 font-normal">
                      (auto-filled, editable)
                    </span>
                  )}
                </label>
                <input
                  id="schedule-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={selectedProtocol?.name || 'Executive Focus Block'}
                  maxLength={120}
                  required={!relatedId}
                  className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] px-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]"
                />
              </div>

              {/* 3. Start Time & auto-computed editable End Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="schedule-start-input"
                    className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                  >
                    Start time
                  </label>
                  <input
                    id="schedule-start-input"
                    type="time"
                    value={startTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                    required
                    className={`w-full rounded-lg border bg-[#F6F4EF] dark:bg-[#101922] px-3 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] font-mono outline-none ${
                      hasInvalidRange || conflictBlock
                        ? 'border-[#A35139] dark:border-[#C26B4E]'
                        : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]'
                    }`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="schedule-end-input"
                    className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                  >
                    End time{' '}
                    {linkedDuration && !endTimeTouched && (
                      <span className="normal-case tracking-normal text-[#A35139] dark:text-[#C26B4E] font-normal">
                        (auto)
                      </span>
                    )}
                  </label>
                  <input
                    id="schedule-end-input"
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      setEndTimeTouched(true);
                    }}
                    required
                    className={`w-full rounded-lg border bg-[#F6F4EF] dark:bg-[#101922] px-3 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] font-mono outline-none ${
                      hasInvalidRange || conflictBlock
                        ? 'border-[#A35139] dark:border-[#C26B4E]'
                        : 'border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]'
                    }`}
                  />
                </div>
              </div>

              {hasInvalidRange && (
                <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5" role="alert">
                  <AlertTriangle size={13} className="shrink-0" />
                  End time must be after start time.
                </p>
              )}

              {/* Live Time Conflict Alert Box + Nearest Available Slot Suggestions */}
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
                        {formatTime12h(conflictBlock.startTime)} -{' '}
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
                              setEndTimeTouched(true);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-[#A35139]/35 dark:border-[#C26B4E]/45 bg-[#FFFFFF] dark:bg-[#101922] hover:bg-[#2C3B4D] hover:text-[#F4F1EC] hover:border-[#2C3B4D] dark:hover:bg-[#C26B4E] dark:hover:text-[#F4F1EC] text-[11px] font-mono font-medium text-[#182632] dark:text-[#F4F1EC] transition-all duration-150 active:scale-[0.98] tabular-nums"
                          >
                            {slot.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 4. Recurring daily toggle (when linked) + Accent Marker */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                {relatedId ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isRecurring}
                    onClick={() => setIsRecurring((prev) => !prev)}
                    className={`flex-1 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors ${
                      isRecurring
                        ? 'bg-[#A35139]/10 dark:bg-[#A35139]/18 border-[#A35139]/45 dark:border-[#C26B4E]/55'
                        : 'bg-[#F6F4EF] dark:bg-[#101922] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Repeat
                        size={14}
                        className={
                          isRecurring
                            ? 'text-[#A35139] dark:text-[#C26B4E] shrink-0'
                            : 'text-[#5A6673] dark:text-[#C9C1B1] shrink-0'
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#182632] dark:text-[#F4F1EC]">
                          Repeat daily (routine)
                        </div>
                        <div className="text-[10px] text-[#5A6673] dark:text-[#C9C1B1]">
                          {isRecurring ? 'Appears every day automatically' : 'Scheduled for this day only'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-8 h-4.5 rounded-full relative transition-colors shrink-0 ${
                        isRecurring
                          ? 'bg-[#A35139] dark:bg-[#C26B4E]'
                          : 'bg-[#2C3B4D]/25 dark:bg-[#2C3B4D]'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-[#FFFFFF] dark:bg-[#F4F1EC] transition-transform ${
                          isRecurring ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>
                ) : (
                  <p className="text-[11px] text-[#5A6673] dark:text-[#C9C1B1] flex-1">
                    Custom one-off session for the selected day.
                  </p>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  <label
                    htmlFor="schedule-color-input"
                    className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]"
                  >
                    Marker
                  </label>
                  <input
                    id="schedule-color-input"
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-11 h-9 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] p-0.5 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] transition-colors"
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
                    : editingBlock
                      ? 'Save session'
                      : 'Add session'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ScheduleBlockModal;
