export enum Frequency {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY'
}

export enum TaskQuadrant {
  URGENT_IMPORTANT = 'URGENT_IMPORTANT',
  NOT_URGENT_IMPORTANT = 'NOT_URGENT_IMPORTANT',
  URGENT_NOT_IMPORTANT = 'URGENT_NOT_IMPORTANT',
  NOT_URGENT_NOT_IMPORTANT = 'NOT_URGENT_NOT_IMPORTANT'
}

export enum HabitType {
  INSTANT = 'INSTANT',
  TIMER = 'TIMER'
}

export type HabitKind = 'streak' | 'instant';

export type HabitTier = 1 | 2 | 3;

export type HabitLogStatus = 'completed' | 'recovered';

export interface User {
  id: string;
  username: string;
  email: string;
  emailVerified: boolean;
  avatar?: string;
}

export interface Habit {
  id: string;
  userId: string;
  name: string;
  type: HabitType | HabitKind;
  inputMode?: HabitType;
  targetDuration?: number;
  targetTime?: string;
  frequency: Frequency;
  goalValue: number;
  icon: string;
  color: string;
  streak: number;
  bestStreak?: number;
  lastCompleted: string | null;
  tier: HabitTier;
}

export interface HabitLog {
  id: string;
  userId: string;
  habitId: string;
  date: string;
  completedAt: string;
  completed: boolean;
  status?: HabitLogStatus;
  actualDuration?: number;
  earnedPoints: number;
  penaltyReason?: string;
  lateMins?: number;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  type: HabitType;
  duration?: number;
  quadrant: TaskQuadrant;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

export interface TimeBlock {
  id: string;
  userId: string;
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  color: string;
  relatedId?: string;
  parentId?: string;
  actualDuration?: number;
  completed?: boolean;
  isRecurring?: boolean;
}

export interface DailyStats {
  date: string;
  fullDate: string;
  points: number;
  potential: number;
  productiveMinutes: number;
  efficiency: number;
  syncScore: number;
  taskVelocity: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'error';
}
