import React from 'react';

const WorkspaceSkeleton: React.FC = () => {
  return (
    <div
      className="space-y-6 sm:space-y-8 w-full min-w-0 animate-pulse"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      {/* Top Split: Core Metrics + AI Intelligence Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        <div className="lg:col-span-2 bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 lg:p-6">
          <div className="pb-4 border-b border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)] space-y-2">
            <div className="h-3 w-24 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
            <div className="h-6 w-40 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mt-4 sm:mt-5">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className={`p-4 sm:p-5 rounded-xl bg-[#F6F4EF] dark:bg-[#2C3B4D]/70 border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] space-y-3 ${
                  idx === 2 ? 'sm:col-span-2 lg:col-span-1' : ''
                }`}
              >
                <div className="h-3 w-20 rounded bg-[#E3DDD3] dark:bg-[#182632]/70" />
                <div className="h-8 w-16 rounded bg-[#E3DDD3] dark:bg-[#182632]/70" />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#121D27] border border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 lg:p-6 flex flex-col justify-between min-h-[210px]">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="h-3 w-28 rounded bg-[#2C3B4D]" />
              <div className="h-6 w-6 rounded-md bg-[#2C3B4D]" />
            </div>
            <div className="space-y-2.5">
              <div className="h-4 w-full rounded bg-[#2C3B4D]/80" />
              <div className="h-4 w-5/6 rounded bg-[#2C3B4D]/80" />
              <div className="h-4 w-2/3 rounded bg-[#2C3B4D]/80" />
            </div>
          </div>
          <div className="mt-6 pt-4 border-t border-[rgba(201,193,177,0.14)] flex items-center justify-between">
            <div className="h-3 w-24 rounded bg-[#2C3B4D]" />
            <div className="h-3 w-14 rounded bg-[#A35139]/45" />
          </div>
        </div>
      </div>

      {/* Consistency Heatmap Skeleton */}
      <div className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)] mb-5">
          <div className="space-y-2">
            <div className="h-3 w-24 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
            <div className="h-6 w-36 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
          </div>
          <div className="h-9 w-36 rounded-lg bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)]" />
        </div>
        <div className="h-28 rounded-xl bg-[#F6F4EF] dark:bg-[#121D27]/70" />
      </div>

      {/* Protocol / Streak Card Grid Skeleton */}
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
            <div className="h-6 w-44 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
          </div>
          <div className="h-10 w-32 rounded-xl bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start gap-3.5 pb-4 border-b border-[#E3DDD3]/75 dark:border-[rgba(201,193,177,0.12)]">
                <div className="w-10 h-10 rounded-lg bg-[#F6F4EF] dark:bg-[#101922] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-2.5 w-24 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
                  <div className="h-4 w-3/4 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
                </div>
              </div>
              <div className="h-10 w-full rounded-xl bg-[#F6F4EF] dark:bg-[#101922]" />
              <div className="pt-3 border-t border-[#E3DDD3]/70 dark:border-[rgba(201,193,177,0.12)] flex items-center justify-between">
                <div className="h-3 w-28 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
                <div className="h-3 w-16 rounded bg-[#E9E4DA] dark:bg-[#2C3B4D]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default WorkspaceSkeleton;
