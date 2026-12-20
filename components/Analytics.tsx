import React, { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';
import { DailyStats } from '../types';
import { Zap, Clock, Award, Link as LinkIcon } from 'lucide-react';

interface AnalyticsProps {
  stats: DailyStats[];
  theme: 'light' | 'dark';
}

const Analytics: React.FC<AnalyticsProps> = ({ stats, theme }) => {
  const [range, setRange] = useState<'week' | 'month'>('week');
  const isDark = theme === 'dark';

  const filteredData = useMemo(() => {
    const limit = range === 'week' ? 7 : 14;
    return stats.slice(-limit);
  }, [stats, range]);

  const aggregates = useMemo(() => {
    if (filteredData.length === 0) {
      return { avgPoints: 0, totalHours: 0, avgEff: 0, avgSync: 0 };
    }
    const avgEfficiency =
      filteredData.reduce((acc, s) => acc + s.efficiency, 0) / filteredData.length;
    const avgSync =
      filteredData.reduce((acc, s) => acc + s.syncScore, 0) / filteredData.length;
    const totalHours =
      filteredData.reduce((acc, s) => acc + s.productiveMinutes, 0) / 60;

    return {
      avgPoints: Math.round(
        filteredData.reduce((acc, s) => acc + s.points, 0) / filteredData.length
      ),
      totalHours: Math.round(totalHours * 10) / 10,
      avgEff: Math.round(avgEfficiency),
      avgSync: Math.round(avgSync),
    };
  }, [filteredData]);

  const gridColor = isDark ? 'rgba(201,193,177,0.14)' : '#E3DDD3';
  const tickColor = isDark ? '#C9C1B1' : '#5A6673';
  const truffleStroke = isDark ? '#C26B4E' : '#A35139';
  const fantasticBar = isDark ? '#556E8A' : '#2C3B4D';
  const tooltipStyle = {
    borderRadius: '10px',
    border: `1px solid ${isDark ? 'rgba(201,193,177,0.14)' : '#E3DDD3'}`,
    backgroundColor: isDark ? '#182632' : '#FFFFFF',
    color: isDark ? '#F4F1EC' : '#182632',
    fontSize: '12px',
    fontFamily: '"JetBrains Mono", monospace',
    boxShadow: 'none',
  };

  const metrics = [
    { label: 'Effectiveness', value: `${aggregates.avgEff}%`, icon: Zap },
    { label: 'Schedule Sync', value: `${aggregates.avgSync}%`, icon: LinkIcon },
    { label: 'Deep Work', value: `${aggregates.totalHours}h`, icon: Clock },
    { label: 'Daily Average', value: `${aggregates.avgPoints} XP`, icon: Award },
  ];

  return (
    <div className="space-y-5 sm:space-y-6 pb-10 w-full min-w-0">
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E9E4DA] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] w-fit">
        {([
          { id: 'week', label: 'Last 7 days' },
          { id: 'month', label: 'Last 14 days' },
        ] as const).map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRange(r.id)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-[11px] uppercase tracking-[0.06em] font-medium transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/55 ${
              range === r.id
                ? 'bg-[#FFFFFF] dark:bg-[#2C3B4D] text-[#2C3B4D] dark:text-[#F4F1EC] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.22)] shadow-[0_1px_2px_rgba(16,25,34,0.06)]'
                : 'text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] border border-transparent'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] hover:border-[#2C3B4D]/35 dark:hover:border-[rgba(201,193,177,0.28)] rounded-2xl p-4 sm:p-5 min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none transition-all duration-150 hover:-translate-y-[1px]"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
                {m.label}
              </span>
              <m.icon size={14} className="text-[#A35139] dark:text-[#C26B4E]" />
            </div>
            <div className="text-3xl font-semibold tracking-tight text-[#182632] dark:text-[#F4F1EC] tabular-nums font-mono">
              {m.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 w-full min-w-0">
        <div className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 flex flex-col w-full min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
          <div className="mb-4 pb-3.5 border-b border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)]">
            <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
              Performance Curve
            </p>
            <h3 className="font-serif text-xl sm:text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-1">
              Effectiveness Trend
            </h3>
          </div>
          <div className="h-[220px] min-h-[220px] sm:h-[270px] sm:min-h-[270px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
              <AreaChart data={filteredData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="truffleCurveGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={truffleStroke} stopOpacity={isDark ? 0.34 : 0.24} />
                    <stop offset="95%" stopColor={truffleStroke} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                <XAxis dataKey="date" stroke={tickColor} fontSize={10} tickLine={false} axisLine={false} dy={6} minTickGap={12} />
                <YAxis width={32} stroke={tickColor} fontSize={10} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="efficiency"
                  name="Effectiveness (%)"
                  stroke={truffleStroke}
                  strokeWidth={2}
                  dot={{ r: 3, fill: truffleStroke, strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: truffleStroke, strokeWidth: 0 }}
                  fill="url(#truffleCurveGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 flex flex-col w-full min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
          <div className="mb-4 pb-3.5 border-b border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)]">
            <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
              Itinerary Integrity
            </p>
            <h3 className="font-serif text-xl sm:text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-1">
              Schedule Alignment
            </h3>
          </div>
          <div className="h-[220px] min-h-[220px] sm:h-[270px] sm:min-h-[270px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
              <BarChart data={filteredData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                <XAxis dataKey="date" stroke={tickColor} fontSize={10} tickLine={false} axisLine={false} dy={6} minTickGap={12} />
                <YAxis width={32} stroke={tickColor} fontSize={10} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="syncScore"
                  name="Sync (%)"
                  fill={fantasticBar}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-[#121D27] border border-[rgba(201,193,177,0.16)] rounded-2xl p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6 text-[#F4F1EC] w-full min-w-0">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C26B4E]" aria-hidden="true" />
            <span className="text-[11px] uppercase tracking-[0.09em] font-medium text-[#C26B4E]">
              Executive Briefing
            </span>
          </div>
          <p className="font-serif italic text-xl leading-relaxed text-[#F4F1EC]">
            {aggregates.avgSync >= 80
              ? '“Schedule alignment is exemplary. Continue anchoring core protocols to protected focus intervals.”'
              : aggregates.avgSync >= 50
                ? '“Execution cadence is steady. Closing open itinerary blocks earlier in the day will elevate overall effectiveness.”'
                : '“Link core protocols and priority tasks directly to time blocks to unlock accurate schedule alignment insights.”'}
          </p>
        </div>
        <div className="shrink-0 pl-0 md:pl-8 md:border-l border-[rgba(201,193,177,0.14)]">
          <div className="text-[11px] uppercase tracking-[0.08em] text-[#C9C1B1]">
            Mean Effectiveness
          </div>
          <div className="text-4xl font-semibold tracking-tight text-[#C26B4E] font-mono tabular-nums mt-1">
            {aggregates.avgEff}%
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(Analytics);
