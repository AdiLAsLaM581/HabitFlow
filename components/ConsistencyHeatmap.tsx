import React, { useMemo, useState } from 'react';
import { HabitLog } from '../types';

interface ConsistencyHeatmapProps {
  logs: HabitLog[];
  totalHabits: number;
}

interface DayCell {
  date: string;
  label: string;
  count: number;
  recoveredCount: number;
  points: number;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
}

const ConsistencyHeatmap: React.FC<ConsistencyHeatmapProps> = ({ logs, totalHabits }) => {
  const [range, setRange] = useState<'month' | 'quarter'>('quarter');
  const [hovered, setHovered] = useState<DayCell | null>(null);

  const dayCount = range === 'month' ? 28 : 84;

  const { cells, weeks, activeDays, totalCompletions } = useMemo(() => {
    const byDate = new Map<string, { count: number; recoveredCount: number; points: number; minutes: number }>();
    for (const log of logs) {
      if (!log.completed && log.status !== 'recovered') continue;
      const existing = byDate.get(log.date) ?? { count: 0, recoveredCount: 0, points: 0, minutes: 0 };
      if (log.status === 'recovered') {
        existing.recoveredCount += 1;
      } else {
        existing.count += 1;
      }
      existing.points += log.earnedPoints || 0;
      existing.minutes += log.actualDuration || 0;
      byDate.set(log.date, existing);
    }

    const today = new Date();
    const list: DayCell[] = [];
    let active = 0;
    let completions = 0;
    const denom = Math.max(1, totalHabits);

    for (let i = dayCount - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const entry = byDate.get(dateStr) ?? { count: 0, recoveredCount: 0, points: 0, minutes: 0 };
      if (entry.count > 0 || entry.recoveredCount > 0) active += 1;
      completions += entry.count;

      const ratio = entry.count / denom;
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (entry.count > 0) {
        if (ratio >= 1 || entry.count >= 4) level = 4;
        else if (ratio >= 0.75 || entry.count >= 3) level = 3;
        else if (ratio >= 0.4 || entry.count >= 2) level = 2;
        else level = 1;
      }

      list.push({
        date: dateStr,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        count: entry.count,
        recoveredCount: entry.recoveredCount,
        points: entry.points,
        minutes: entry.minutes,
        level,
      });
    }

    const grouped: DayCell[][] = [];
    for (let i = 0; i < list.length; i += 7) {
      grouped.push(list.slice(i, i + 7));
    }

    return { cells: list, weeks: grouped, activeDays: active, totalCompletions: completions };
  }, [logs, dayCount, totalHabits]);

  // 5-step ramp: soft slate/oatmeal (0) -> Blue Fantastic (1–2) -> Truffle Trouble peak (3–4)
  const levelClasses: Record<0 | 1 | 2 | 3 | 4, string> = {
    0: 'bg-[#E9E4DA] dark:bg-[#C9C1B1]/[0.14] ring-1 ring-inset ring-black/[0.03] dark:ring-white/[0.04]',
    1: 'bg-[#B7C2CE] dark:bg-[#2C3B4D]',
    2: 'bg-[#5A6E82] dark:bg-[#3B4F66]',
    3: 'bg-[#2C3B4D] dark:bg-[#A35139]',
    4: 'bg-[#A35139] dark:bg-[#C26B4E]',
  };
  const recoveredTileClass =
    'bg-[#D4A359]/22 dark:bg-[#D4A359]/20 ring-1 ring-inset ring-[#D4A359]/80';

  const getTileClass = (cell: DayCell) => {
    if (cell.recoveredCount > 0 && cell.count === 0) return recoveredTileClass;
    if (cell.recoveredCount > 0) return `${levelClasses[cell.level]} ring-1 ring-inset ring-[#D4A359]/80`;
    return levelClasses[cell.level];
  };

  const consistencyPct = Math.round((activeDays / dayCount) * 100);

  return (
    <section className="bg-[#FFFFFF] dark:bg-[#182632] rounded-2xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] p-4 sm:p-5 w-full min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-5 pb-4 border-b border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)]">
        <div>
          <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
            Cadence Archive
          </p>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 mt-1.5">
            <h3 className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
              Consistency
            </h3>
            <span className="text-xs text-[#5A6673] dark:text-[#C9C1B1] tabular-nums font-mono">
              {consistencyPct}% · {activeDays}/{dayCount} days · {totalCompletions} logged
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] w-fit shrink-0">
          {([
            { id: 'month', label: '4 weeks' },
            { id: 'quarter', label: '12 weeks' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] font-medium rounded-md transition-colors whitespace-nowrap ${
                range === item.id
                  ? 'bg-[#FFFFFF] dark:bg-[#2C3B4D] text-[#2C3B4D] dark:text-[#F4F1EC] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.22)]'
                  : 'text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto -mx-1 px-1 pb-2">
        <div
          className={`grid gap-1.5 ${
            range === 'month'
              ? 'grid-cols-7 sm:grid-cols-[repeat(14,minmax(0,1fr))]'
              : 'grid-flow-col auto-cols-max'
          }`}
        >
          {range === 'month'
            ? cells.map((cell) => (
                <button
                  key={cell.date}
                  type="button"
                  onMouseEnter={() => setHovered(cell)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(cell)}
                  onBlur={() => setHovered(null)}
                  aria-label={`${cell.label}: ${cell.count} completions${cell.recoveredCount > 0 ? `, ${cell.recoveredCount} recovered` : ''}, ${cell.points} XP`}
                  className={`h-8 rounded-sm transition-transform duration-150 hover:scale-[1.06] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C26B4E] ${getTileClass(cell)}`}
                />
              ))
            : weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                  {week.map((cell) => (
                    <button
                      key={cell.date}
                      type="button"
                      onMouseEnter={() => setHovered(cell)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(cell)}
                      onBlur={() => setHovered(null)}
                      aria-label={`${cell.label}: ${cell.count} completions${cell.recoveredCount > 0 ? `, ${cell.recoveredCount} recovered` : ''}, ${cell.points} XP`}
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-sm transition-transform duration-150 hover:scale-110 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C26B4E] ${getTileClass(cell)}`}
                    />
                  ))}
                </div>
              ))}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#5A6673] dark:text-[#C9C1B1]">
        <div className="min-h-[1rem] tabular-nums">
          {hovered ? (
            <span className="font-mono text-[11px]">
              <span className="font-medium text-[#A35139] dark:text-[#C26B4E]">{hovered.label}</span>
              {'  ·  '}
              {hovered.count} {hovered.count === 1 ? 'protocol' : 'protocols'}
              {hovered.recoveredCount > 0 ? `  ·  ${hovered.recoveredCount} recovered` : ''}
              {'  ·  '}
              {hovered.points} XP
              {hovered.minutes > 0 ? `  ·  ${hovered.minutes}m focus` : ''}
            </span>
          ) : (
            <span>Select or hover a tile to inspect daily cadence.</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 shrink-0 text-[11px] uppercase tracking-[0.06em]">
          <span className="inline-flex items-center gap-1.5">
            <span className={`w-3 h-3 rounded-sm ${recoveredTileClass}`} />
            Recovered
          </span>
          <div className="flex items-center gap-1.5">
            <span>Low</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span key={lvl} className={`w-3 h-3 rounded-sm ${levelClasses[lvl]}`} />
            ))}
            <span>Peak</span>
          </div>
        </div>
      </div>
    </section>
  );
};

export default React.memo(ConsistencyHeatmap);
