import { HabitTier, HabitType, TaskQuadrant } from '../types';
import { normalizeTitle, titlesCloselyMatch } from './dedupe';

export type GoalTrackId = 'study' | 'career' | 'business' | 'clean_living' | 'health';

export interface TemplateHabit {
  key: string;
  name: string;
  type: 'streak' | 'instant';
  inputMode: HabitType;
  targetDuration?: number;
  targetTime?: string;
  tier: HabitTier;
  icon: string;
  color: string;
  goalId: GoalTrackId;
}

export interface TemplateTask {
  key: string;
  title: string;
  quadrant: TaskQuadrant;
  type: HabitType;
  duration?: number;
  goalId: GoalTrackId;
}

export interface TemplateBlock {
  key: string;
  title: string;
  startTime: string;
  endTime: string;
  color: string;
  habitKey?: string;
  isRecurring: boolean;
  goalId: GoalTrackId;
}

export interface GoalTrack {
  id: GoalTrackId;
  title: string;
  subtitle: string;
  icon: string;
  accent: string;
  habits: TemplateHabit[];
  tasks: TemplateTask[];
  blocks: TemplateBlock[];
}

export const GOAL_TRACKS: GoalTrack[] = [
  {
    id: 'study',
    title: 'Study & Exams',
    subtitle: 'Active recall, deep study blocks, and consistent revision.',
    icon: '📚',
    accent: '#3B4F66',
    habits: [
      {
        key: 'study_streak_revise',
        name: 'Daily Flashcard Review',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        tier: 1,
        icon: '🧠',
        color: '#C26B4E',
        goalId: 'study',
      },
      {
        key: 'study_proto_deep',
        name: 'Deep Study Session',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 60,
        tier: 1,
        icon: '📖',
        color: '#2C3B4D',
        goalId: 'study',
      },
      {
        key: 'study_proto_practice',
        name: 'Practice Problems Set',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 45,
        tier: 1,
        icon: '✍️',
        color: '#3B4F66',
        goalId: 'study',
      },
    ],
    tasks: [
      {
        key: 'study_task_outline',
        title: 'Map weekly syllabus & exam topics',
        quadrant: TaskQuadrant.URGENT_IMPORTANT,
        type: HabitType.INSTANT,
        goalId: 'study',
      },
      {
        key: 'study_task_notes',
        title: 'Consolidate lecture notes into summary sheet',
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        type: HabitType.TIMER,
        duration: 30,
        goalId: 'study',
      },
    ],
    blocks: [
      {
        key: 'study_block_deep',
        title: 'Deep Study Session',
        startTime: '08:00',
        endTime: '09:00',
        color: '#2C3B4D',
        habitKey: 'study_proto_deep',
        isRecurring: true,
        goalId: 'study',
      },
      {
        key: 'study_block_practice',
        title: 'Practice Problems Set',
        startTime: '16:00',
        endTime: '16:45',
        color: '#3B4F66',
        habitKey: 'study_proto_practice',
        isRecurring: true,
        goalId: 'study',
      },
    ],
  },
  {
    id: 'career',
    title: 'Career & Coding',
    subtitle: 'Focused build time, skill growth, and deliberate output.',
    icon: '💻',
    accent: '#2C3B4D',
    habits: [
      {
        key: 'career_streak_ship',
        name: 'Commit or Ship Daily',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        tier: 1,
        icon: '🚀',
        color: '#C26B4E',
        goalId: 'career',
      },
      {
        key: 'career_proto_build',
        name: 'Deep Coding Sprint',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 90,
        tier: 1,
        icon: '⌨️',
        color: '#2C3B4D',
        goalId: 'career',
      },
      {
        key: 'career_proto_docs',
        name: 'Technical Reading & Docs',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 25,
        tier: 2,
        icon: '📘',
        color: '#556E8A',
        goalId: 'career',
      },
    ],
    tasks: [
      {
        key: 'career_task_pr',
        title: 'Clear priority code review & open PRs',
        quadrant: TaskQuadrant.URGENT_IMPORTANT,
        type: HabitType.INSTANT,
        goalId: 'career',
      },
      {
        key: 'career_task_portfolio',
        title: 'Document key milestone for career log',
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        type: HabitType.INSTANT,
        goalId: 'career',
      },
    ],
    blocks: [
      {
        key: 'career_block_build',
        title: 'Deep Coding Sprint',
        startTime: '09:00',
        endTime: '10:30',
        color: '#2C3B4D',
        habitKey: 'career_proto_build',
        isRecurring: true,
        goalId: 'career',
      },
    ],
  },
  {
    id: 'business',
    title: 'Business & Productivity',
    subtitle: 'High-leverage execution, planning cadence, and zero drift.',
    icon: '📈',
    accent: '#A35139',
    habits: [
      {
        key: 'biz_streak_plan',
        name: 'Top 3 Priorities Planned',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        targetTime: '08:00',
        tier: 1,
        icon: '🧭',
        color: '#C26B4E',
        goalId: 'business',
      },
      {
        key: 'biz_proto_deep',
        name: 'Executive Deep Work',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 60,
        tier: 1,
        icon: '🎯',
        color: '#3B4F66',
        goalId: 'business',
      },
      {
        key: 'biz_proto_outreach',
        name: 'Client Follow-ups & Pipeline',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 30,
        tier: 2,
        icon: '📬',
        color: '#556E8A',
        goalId: 'business',
      },
    ],
    tasks: [
      {
        key: 'biz_task_proposal',
        title: 'Finalize key client deliverable or proposal',
        quadrant: TaskQuadrant.URGENT_IMPORTANT,
        type: HabitType.TIMER,
        duration: 45,
        goalId: 'business',
      },
      {
        key: 'biz_task_review',
        title: 'Review weekly metrics and cashflow',
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        type: HabitType.TIMER,
        duration: 30,
        goalId: 'business',
      },
    ],
    blocks: [
      {
        key: 'biz_block_deep',
        title: 'Executive Deep Work',
        startTime: '09:30',
        endTime: '10:30',
        color: '#3B4F66',
        habitKey: 'biz_proto_deep',
        isRecurring: true,
        goalId: 'business',
      },
      {
        key: 'biz_block_outreach',
        title: 'Client Follow-ups & Pipeline',
        startTime: '14:00',
        endTime: '14:30',
        color: '#556E8A',
        habitKey: 'biz_proto_outreach',
        isRecurring: true,
        goalId: 'business',
      },
    ],
  },
  {
    id: 'clean_living',
    title: 'Break Bad Habits',
    subtitle: 'Clean living, focus recovery, and calm daily resets (e.g., No Reels, Quit Adult Content).',
    icon: '🛡️',
    accent: '#C26B4E',
    habits: [
      {
        key: 'clean_streak_triggers',
        name: 'Clean Day / No Triggers',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        tier: 1,
        icon: '🛡️',
        color: '#C26B4E',
        goalId: 'clean_living',
      },
      {
        key: 'clean_streak_reels',
        name: 'No Reels / Doomscrolling',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        tier: 1,
        icon: '📵',
        color: '#A35139',
        goalId: 'clean_living',
      },
      {
        key: 'clean_streak_screens',
        name: 'No Screens Before Bed',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        targetTime: '22:30',
        tier: 2,
        icon: '🌙',
        color: '#C9C1B1',
        goalId: 'clean_living',
      },
      {
        key: 'clean_proto_walk',
        name: '15m Urge Surfing / Walk',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 15,
        tier: 1,
        icon: '🚶',
        color: '#2C3B4D',
        goalId: 'clean_living',
      },
      {
        key: 'clean_proto_journal',
        name: 'Evening Reset & Journal',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 15,
        tier: 2,
        icon: '📓',
        color: '#556E8A',
        goalId: 'clean_living',
      },
    ],
    tasks: [
      {
        key: 'clean_task_blockers',
        title: 'Enable app timers or content filters on devices',
        quadrant: TaskQuadrant.URGENT_IMPORTANT,
        type: HabitType.INSTANT,
        goalId: 'clean_living',
      },
      {
        key: 'clean_task_winddown',
        title: 'Set up quiet evening wind-down space',
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        type: HabitType.INSTANT,
        goalId: 'clean_living',
      },
    ],
    blocks: [
      {
        key: 'clean_block_journal',
        title: 'Evening Reset & Journal',
        startTime: '21:30',
        endTime: '21:45',
        color: '#556E8A',
        habitKey: 'clean_proto_journal',
        isRecurring: true,
        goalId: 'clean_living',
      },
    ],
  },
  {
    id: 'health',
    title: 'Health & Fitness',
    subtitle: 'Strength, mobility, consistent sleep, and steady energy.',
    icon: '🏃',
    accent: '#556E8A',
    habits: [
      {
        key: 'health_streak_wake',
        name: 'Wake up at 6:00 AM',
        type: 'streak',
        inputMode: HabitType.INSTANT,
        targetTime: '06:00',
        tier: 1,
        icon: '🌅',
        color: '#C9C1B1',
        goalId: 'health',
      },
      {
        key: 'health_proto_workout',
        name: 'Workout & Strength Training',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 45,
        tier: 1,
        icon: '🏋️',
        color: '#2C3B4D',
        goalId: 'health',
      },
      {
        key: 'health_proto_stretch',
        name: 'Evening Mobility & Stretch',
        type: 'instant',
        inputMode: HabitType.TIMER,
        targetDuration: 20,
        tier: 2,
        icon: '🧘',
        color: '#556E8A',
        goalId: 'health',
      },
    ],
    tasks: [
      {
        key: 'health_task_plan',
        title: 'Plan workouts and meal prep for the week',
        quadrant: TaskQuadrant.NOT_URGENT_IMPORTANT,
        type: HabitType.INSTANT,
        goalId: 'health',
      },
    ],
    blocks: [
      {
        key: 'health_block_workout',
        title: 'Workout & Strength Training',
        startTime: '06:30',
        endTime: '07:15',
        color: '#2C3B4D',
        habitKey: 'health_proto_workout',
        isRecurring: true,
        goalId: 'health',
      },
      {
        key: 'health_block_stretch',
        title: 'Evening Mobility & Stretch',
        startTime: '20:30',
        endTime: '20:50',
        color: '#556E8A',
        habitKey: 'health_proto_stretch',
        isRecurring: true,
        goalId: 'health',
      },
    ],
  },
];

export interface AggregatedTemplates {
  habits: TemplateHabit[];
  tasks: TemplateTask[];
  blocks: TemplateBlock[];
}

export function getTemplatesForGoals(selectedIds: GoalTrackId[]): AggregatedTemplates {
  const seenTaskTitles = new Set<string>();
  const seenBlockKeys = new Set<string>();

  const habits: TemplateHabit[] = [];
  const tasks: TemplateTask[] = [];
  const blocks: TemplateBlock[] = [];

  for (const id of selectedIds) {
    const track = GOAL_TRACKS.find((t) => t.id === id);
    if (!track) continue;

    for (const h of track.habits) {
      if (habits.some((existing) => titlesCloselyMatch(existing.name, h.name))) continue;
      habits.push(h);
    }

    for (const t of track.tasks) {
      const titleKey = normalizeTitle(t.title);
      if (seenTaskTitles.has(titleKey)) continue;
      seenTaskTitles.add(titleKey);
      tasks.push(t);
    }

    for (const b of track.blocks) {
      const key = `${b.startTime}_${normalizeTitle(b.title)}`;
      if (seenBlockKeys.has(key)) continue;
      seenBlockKeys.add(key);
      blocks.push(b);
    }
  }

  return { habits, tasks, blocks };
}
