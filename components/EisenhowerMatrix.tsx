import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Task, TaskQuadrant } from '../types';
import { Plus, Trash2, Check, ArrowUpRight, Clock, Users, Trash, Wand2, Loader2, Sparkles } from 'lucide-react';

interface MatrixProps {
  tasks: Task[];
  onAddTask: (title: string, quadrant: TaskQuadrant) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onOpenWizard: () => void;
  onLoadSamples?: () => void;
  isSeedingSamples?: boolean;
  busyKeys?: Set<string>;
}

const EisenhowerMatrix: React.FC<MatrixProps> = ({
  tasks,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onOpenWizard,
  onLoadSamples,
  isSeedingSamples = false,
  busyKeys,
}) => {
  const [addingQuadrant, setAddingQuadrant] = useState<TaskQuadrant | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const quickSubmitLockRef = useRef(false);

  const { tasksByQuadrant, totalTasks, completedTasks, remainingTasks, progressPct } =
    useMemo(() => {
      const map: Record<TaskQuadrant, Task[]> = {
        [TaskQuadrant.URGENT_IMPORTANT]: [],
        [TaskQuadrant.NOT_URGENT_IMPORTANT]: [],
        [TaskQuadrant.URGENT_NOT_IMPORTANT]: [],
        [TaskQuadrant.NOT_URGENT_NOT_IMPORTANT]: [],
      };
      let done = 0;
      for (const task of tasks) {
        if (task.completed) done += 1;
        const bucket = map[task.quadrant];
        if (bucket) bucket.push(task);
      }
      // Sort unfinished first; completed sink smoothly to the bottom
      (Object.keys(map) as TaskQuadrant[]).forEach((qKey) => {
        map[qKey].sort((a, b) => Number(a.completed) - Number(b.completed));
      });
      const total = tasks.length;
      return {
        tasksByQuadrant: map,
        totalTasks: total,
        completedTasks: done,
        remainingTasks: Math.max(0, total - done),
        progressPct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    }, [tasks]);

  const allComplete = totalTasks > 0 && remainingTasks === 0;

  const quadrants = useMemo(() => [
    {
      id: TaskQuadrant.URGENT_IMPORTANT,
      index: '01',
      label: 'Do now',
      description: 'Urgent & important · Execute immediately',
      accentText: 'text-[#A35139] dark:text-[#C26B4E]',
      icon: ArrowUpRight,
    },
    {
      id: TaskQuadrant.NOT_URGENT_IMPORTANT,
      index: '02',
      label: 'Schedule',
      description: 'Important, not urgent · Map to calendar',
      accentText: 'text-[#2C3B4D] dark:text-[#556E8A]',
      icon: Clock,
    },
    {
      id: TaskQuadrant.URGENT_NOT_IMPORTANT,
      index: '03',
      label: 'Delegate',
      description: 'Urgent, not important · Hand off if possible',
      accentText: 'text-[#5A6673] dark:text-[#C9C1B1]',
      icon: Users,
    },
    {
      id: TaskQuadrant.NOT_URGENT_NOT_IMPORTANT,
      index: '04',
      label: 'Eliminate',
      description: 'Neither urgent nor important · Drop or defer',
      accentText: 'text-[#5A6673] dark:text-[#C9C1B1]',
      icon: Trash,
    },
  ], []);

  const handleQuickSubmit = (e: React.FormEvent, qId: TaskQuadrant) => {
    e.preventDefault();
    if (quickSubmitLockRef.current) return;
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    quickSubmitLockRef.current = true;
    onAddTask(trimmed, qId);
    setDraftTitle('');
    setAddingQuadrant(null);
    window.setTimeout(() => {
      quickSubmitLockRef.current = false;
    }, 150);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 w-full min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
            Eisenhower Matrix
          </p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
            <h3 className="font-serif text-xl sm:text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
              Priority Grid
            </h3>
            {totalTasks > 0 && (
              <span
                className={`text-xs font-mono tabular-nums ${
                  allComplete
                    ? 'text-[#A35139] dark:text-[#C26B4E] font-medium'
                    : 'text-[#5A6673] dark:text-[#C9C1B1]'
                }`}
              >
                {allComplete
                  ? `${completedTasks} / ${totalTasks} completed`
                  : `${remainingTasks} left to complete · ${completedTasks} / ${totalTasks}`}
              </span>
            )}
          </div>
          {totalTasks > 0 && (
            <div className="mt-2.5 max-w-xs h-1.5 w-full rounded-full bg-[#E9E4DA] dark:bg-[#121D27] border border-[#E3DDD3]/70 dark:border-[rgba(201,193,177,0.10)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#A35139] dark:bg-[#C26B4E] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap w-full sm:w-auto">
          {tasks.length === 0 && onLoadSamples && (
            <button
              type="button"
              disabled={isSeedingSamples}
              onClick={onLoadSamples}
              className="flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-medium rounded-xl transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55"
            >
              {isSeedingSamples ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {isSeedingSamples ? 'Restoring...' : 'Restore Sample Data'}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenWizard}
            className="flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold rounded-xl transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
          >
            <Wand2 size={13} />
            Decision Hub
          </button>
        </div>
      </div>

      {allComplete && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#A35139]/[0.08] dark:bg-[#A35139]/14 border border-[#A35139]/25 dark:border-[#C26B4E]/35 text-xs text-[#182632] dark:text-[#F4F1EC]">
          <Check size={14} strokeWidth={2.5} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
          <span className="font-medium">All priority tasks complete.</span>
          <span className="ml-auto font-mono text-[11px] text-[#A35139] dark:text-[#C26B4E] tabular-nums">
            100%
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {quadrants.map((q) => {
          const quadrantTasks = tasksByQuadrant[q.id];
          const remainingInQuadrant = quadrantTasks.filter((t) => !t.completed).length;
          const Icon = q.icon;
          const isAdding = addingQuadrant === q.id;

          return (
            <section
              key={q.id}
              className="flex flex-col bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] hover:border-[#2C3B4D]/35 dark:hover:border-[rgba(201,193,177,0.28)] rounded-2xl p-4 sm:p-5 min-h-[240px] sm:min-h-[270px] w-full min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none transition-all duration-150"
            >
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className={`font-mono text-[11px] ${q.accentText}`}>{q.index}</span>
                    <h3 className="font-serif text-xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
                      {q.label}
                    </h3>
                    <span className="text-xs font-mono text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
                      {quadrantTasks.length > 0 && remainingInQuadrant === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[#A35139] dark:text-[#C26B4E]">
                          <Check size={11} strokeWidth={2.5} />
                          Done
                        </span>
                      ) : (
                        `${remainingInQuadrant}/${quadrantTasks.length}`
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] mt-1">
                    {q.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAddingQuadrant(isAdding ? null : q.id);
                    setDraftTitle('');
                  }}
                  aria-label={`Add task to ${q.label}`}
                  className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-2 sm:p-1.5 rounded-md border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#121D27] hover:border-[#2C3B4D] dark:hover:border-[#556E8A] text-[#5A6673] dark:text-[#F4F1EC] transition-all duration-150 active:scale-[0.96] shrink-0"
                >
                  <Plus size={15} />
                </button>
              </div>

              {isAdding && (
                <form
                  onSubmit={(e) => handleQuickSubmit(e, q.id)}
                  className="mt-4 flex items-center gap-2"
                >
                  <input
                    autoFocus
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Add a task..."
                    maxLength={160}
                    className="flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] text-sm text-[#182632] dark:text-[#F4F1EC] placeholder:text-[#5A6673]/70 dark:placeholder:text-[#C9C1B1]/70 outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    Add
                  </button>
                </form>
              )}

              <div className="flex-1 mt-3 divide-y divide-[#E3DDD3]/60 dark:divide-[rgba(201,193,177,0.08)] overflow-y-auto max-h-[300px]">
                {quadrantTasks.map((task) => {
                  const isBusy = Boolean(busyKeys?.has(`task_toggle_${task.id}`));
                  return (
                    <motion.div
                      key={task.id}
                      layout="position"
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className={`group flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D]/55 border border-transparent hover:border-[#E3DDD3] dark:hover:border-[rgba(201,193,177,0.16)] transition-all duration-200 ${
                        task.completed ? 'opacity-[0.72]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onToggleTask(task.id)}
                          aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
                          className={`w-5 h-5 sm:w-4 sm:h-4 rounded-[4px] flex items-center justify-center shrink-0 border transition-all duration-150 active:scale-[0.92] disabled:opacity-60 disabled:cursor-not-allowed ${
                            task.completed
                              ? 'bg-[#A35139] dark:bg-[#A35139] border-[#A35139] dark:border-[#C26B4E] text-[#F4F1EC]'
                              : 'border-[#5A6673]/40 dark:border-[rgba(201,193,177,0.28)] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E] bg-[#FFFFFF] dark:bg-transparent'
                          }`}
                        >
                          {task.completed && <Check size={11} strokeWidth={3} />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <span
                            className={`text-sm leading-snug block truncate ${
                              task.completed
                                ? 'line-through text-[#5A6673] dark:text-[#C9C1B1]'
                                : 'text-[#182632] dark:text-[#F4F1EC]'
                            }`}
                          >
                            {task.title}
                          </span>
                          {task.duration && !task.completed && (
                            <span className="text-[11px] font-mono text-[#5A6673] dark:text-[#C9C1B1] tabular-nums">
                              {task.duration}m estimated
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {task.completed && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onToggleTask(task.id)}
                            className="px-2 py-1 text-[10px] uppercase tracking-[0.06em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] rounded-md transition-all duration-150 active:scale-[0.98] disabled:opacity-50"
                          >
                            Undo
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-2 sm:p-1.5 text-[#5A6673] dark:text-[#C9C1B1] hover:text-rose-500 rounded-md transition-all active:scale-[0.95] shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}

                {quadrantTasks.length === 0 && !isAdding && (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Icon size={17} className="text-[#5A6673]/40 dark:text-[#C9C1B1]/30 mb-2" />
                    <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1]">
                      Quadrant clear.
                    </p>
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default React.memo(EisenhowerMatrix);
