import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  LayoutDashboard,
  Target,
  BarChart3,
  Clock,
  Zap,
  X,
  Trophy,
  Plus,
  Wand2,
  LogOut,
  AlertTriangle,
  Menu,
  Moon,
  Sun,
  RefreshCw,
  Loader2,
  Sparkles,
  ChevronRight,
  Flame,
  LogIn,
  Check,
} from 'lucide-react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
} from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import confetti from 'canvas-confetti';
import { motion, AnimatePresence } from 'framer-motion';

import {
  Habit,
  HabitKind,
  Task,
  TimeBlock,
  Frequency,
  TaskQuadrant,
  HabitLog,
  HabitTier,
  HabitType,
  ToastMessage,
} from './types';
import HabitCard from './components/HabitCard';
import EisenhowerMatrix from './components/EisenhowerMatrix';
import TimeBlocker from './components/TimeBlocker';
import Analytics from './components/Analytics';
import ConsistencyHeatmap from './components/ConsistencyHeatmap';
import ToastContainer from './components/ToastContainer';
import ErrorBoundary from './components/ErrorBoundary';
import Auth from './components/Auth';
import ProfileModal from './components/ProfileModal';
import StreaksSection from './components/StreaksSection';
import ScheduleBlockModal from './components/ScheduleBlockModal';
import GoalOnboardingModal, { SelectedOnboardingTemplates } from './components/GoalOnboardingModal';
import HabitModal, { UnifiedHabitSavePayload } from './components/HabitModal';
import WorkspaceSkeleton from './components/WorkspaceSkeleton';
import {
  clearMotivationCache,
  clearWorkspaceCache,
  loadWorkspaceCache,
  saveWorkspaceCache,
} from './services/workspaceCache';
import {
  findScheduleConflict,
  formatTime12h,
} from './services/scheduleSlots';
import { auth, ensureFreshVerifiedToken, isFirebaseConfigured } from './services/firebase';
import {
  DEFAULT_MONTHLY_RECOVERY_TOKENS,
  applyGoalTemplatesToWorkspace,
  commitImportedBackupToFirestore,
  createHabit,
  createTask,
  deleteAllUserFirestoreData,
  deleteDuplicateHabits,
  doesTimeBlockMatchHabit,
  ensureUserProfileAndDefaults,
  findMatchingTimeBlocksForHabit,
  generateDocId,
  getCurrentMonthStr,
  getDateOffsetStr,
  isStreakHabit,
  loadUserWorkspace,
  markOnboardingCompleted,
  migrateGuestWorkspaceToFirestore,
  recordHabitCompletion,
  recoverHabitStreak,
  removeHabit,
  removeTask,
  removeTimeBlock,
  resetUserWorkspace,
  saveTimeBlock,
  seedMissingWorkspaceSections,
  toggleTaskCompletion,
  undoHabitCompletion,
  updateHabitDetails,
  updateUserDisplayName,
  updateUserThemePreference,
} from './services/firestoreService';
import {
  deduplicateHabits,
  findMatchingHabit,
  normalizeTitle,
  titlesCloselyMatch,
} from './services/dedupe';
import {
  MAX_BACKUP_FILE_BYTES,
  buildDeduplicatedImportPlan,
  parseAndValidateBackupJson,
} from './services/backupImport';
import {
  GUEST_STATIC_QUOTE,
  GUEST_USER_ID,
  MAX_GUEST_ACTIONS,
  clearGuestWorkspace,
  createEmptyGuestWorkspace,
  createStarterGuestWorkspace,
  hasGuestProgressToMigrate,
  loadGuestWorkspace,
  loadRawGuestWorkspace,
  saveGuestWorkspace,
} from './services/guestStorage';
import { getDailyMotivation, getTaskAdvice } from './services/geminiService';

type ActiveTab = 'dashboard' | 'matrix' | 'schedule' | 'analytics';

const GUEST_ONBOARDING_KEY = 'hf_guest_onboarding_done';

const TAB_LABELS: Record<ActiveTab, { kicker: string; title: string; subtitle: string }> = {
  dashboard: {
    kicker: 'Overview',
    title: 'Dashboard',
    subtitle: 'Daily protocols, focus cadence, and private briefing.',
  },
  matrix: {
    kicker: 'Focus Triage',
    title: 'Priorities',
    subtitle: 'Distinguish urgent demands from long-term leverage.',
  },
  schedule: {
    kicker: 'Time Architecture',
    title: 'Schedule',
    subtitle: 'Assign core rituals and deliverables to protected blocks.',
  },
  analytics: {
    kicker: 'Performance Ledger',
    title: 'Reports',
    subtitle: 'Effectiveness trends and itinerary alignment.',
  },
};

const getInitialTheme = (): 'light' | 'dark' => {
  try {
    const saved = localStorage.getItem('hf_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
};

const HabitFlowApp: React.FC = () => {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [timeBlocks, setTimeBlocks] = useState<TimeBlock[]>([]);

  const [motivation, setMotivation] = useState<string>(GUEST_STATIC_QUOTE);
  const [motivationLoading, setMotivationLoading] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isHabitModalOpen, setIsHabitModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [isTaskWizardOpen, setIsTaskWizardOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<'onboarding' | 'templates'>('onboarding');
  const [isApplyingTemplates, setIsApplyingTemplates] = useState(false);
  const [habitFormError, setHabitFormError] = useState<string | null>(null);
  const [isImportingData, setIsImportingData] = useState(false);
  const [isCleaningDuplicates, setIsCleaningDuplicates] = useState(false);
  const [isResettingWorkspace, setIsResettingWorkspace] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<'limit' | 'ai' | 'manual'>('manual');
  const [authModalInitialMode, setAuthModalInitialMode] = useState<'login' | 'signup'>('login');
  const [guestActionCount, setGuestActionCount] = useState(0);
  const [guestSessionActive, setGuestSessionActive] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('hf_guest_session_active') === '1';
    } catch {
      return false;
    }
  });
  const guestActionCountRef = useRef(0);
  const guestHydratedRef = useRef(false);
  const profileReadyRef = useRef(false);
  const cacheHydratedUidRef = useRef<string | null>(null);
  const hydrationRequestIdRef = useRef(0);
  const activeHydrationUidRef = useRef<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState<string>('');
  const [recoveryTokensRemaining, setRecoveryTokensRemaining] = useState<number>(
    DEFAULT_MONTHLY_RECOVERY_TOKENS
  );
  const [protocolKind, setProtocolKind] = useState<HabitKind>('streak');
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    label: string;
    type: 'habit' | 'task' | 'block';
  } | null>(null);
  const [selectedParentBlockId, setSelectedParentBlockId] = useState<string | undefined>(undefined);
  const [selectedScheduleDate, setSelectedScheduleDate] = useState(
    () => new Date().toISOString().split('T')[0]
  );
  const [editingBlock, setEditingBlock] = useState<TimeBlock | null>(null);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  const [wizardTask, setWizardTask] = useState({
    title: '',
    urgent: false,
    important: false,
  });
  const [wizardAdvice, setWizardAdvice] = useState<string | null>(null);
  const [wizardAdviceLoading, setWizardAdviceLoading] = useState(false);

  // Synchronous lock set prevents rapid double-clicks before React re-renders
  const inFlightRef = useRef<Set<string>>(new Set());
  const [busyKeys, setBusyKeys] = useState<Set<string>>(() => new Set());

  const isGuest = !isFirebaseConfigured || !firebaseUser;
  const verifiedUid = firebaseUser?.emailVerified ? firebaseUser.uid : null;
  const actorUid = verifiedUid ?? GUEST_USER_ID;

  useEffect(() => {
    guestActionCountRef.current = guestActionCount;
  }, [guestActionCount]);

  const openAuthModal = useCallback(
    (reason: 'limit' | 'ai' | 'manual', initialMode: 'login' | 'signup' = 'login') => {
      setAuthModalReason(reason);
      setAuthModalInitialMode(initialMode);
      setIsAuthModalOpen(true);
    },
    []
  );

  const applyGuestWorkspace = useCallback((dateStr?: string) => {
    const guest = loadGuestWorkspace(dateStr);
    const deduped = deduplicateHabits(guest.habits, guest.logs);
    const cleanedLogs =
      deduped.idRemap.size > 0
        ? guest.logs.map((l) => {
            const mapped = deduped.idRemap.get(l.habitId);
            return mapped ? { ...l, habitId: mapped } : l;
          })
        : guest.logs;
    const cleanedBlocks =
      deduped.idRemap.size > 0
        ? guest.timeBlocks.map((b) => {
            const mapped = b.relatedId ? deduped.idRemap.get(b.relatedId) : undefined;
            return mapped ? { ...b, relatedId: mapped } : b;
          })
        : guest.timeBlocks;

    setHabits(deduped.keep);
    setLogs(cleanedLogs);
    setTasks(guest.tasks);
    setTimeBlocks(cleanedBlocks);
    setRecoveryTokensRemaining(guest.recoveryTokensRemaining);
    guestActionCountRef.current = guest.guestActionCount;
    setGuestActionCount(guest.guestActionCount);
    setProfileDisplayName('');
    setIsProfileModalOpen(false);
    setMotivation(GUEST_STATIC_QUOTE);
    guestHydratedRef.current = true;
  }, []);

  const handleContinueAsGuest = useCallback(() => {
    try {
      sessionStorage.setItem('hf_guest_session_active', '1');
    } catch {
      // Ignore sessionStorage errors
    }
    applyGuestWorkspace();
    setGuestSessionActive(true);
    try {
      if (localStorage.getItem(GUEST_ONBOARDING_KEY) !== '1') {
        setOnboardingMode('onboarding');
        setIsOnboardingOpen(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, [applyGuestWorkspace]);

  const requireWriteAccess = useCallback((): boolean => {
    if (verifiedUid) return true;
    if (isGuest) {
      if (guestActionCountRef.current >= MAX_GUEST_ACTIONS) {
        openAuthModal('limit', 'signup');
        return false;
      }
      const next = guestActionCountRef.current + 1;
      guestActionCountRef.current = next;
      setGuestActionCount(next);
      return true;
    }
    return false;
  }, [isGuest, openAuthModal, verifiedUid]);

  const acquireLock = useCallback((key: string): boolean => {
    if (inFlightRef.current.has(key)) return false;
    inFlightRef.current.add(key);
    setBusyKeys(new Set(inFlightRef.current));
    return true;
  }, []);

  const releaseLock = useCallback((key: string) => {
    if (!inFlightRef.current.has(key)) return;
    inFlightRef.current.delete(key);
    setBusyKeys(new Set(inFlightRef.current));
  }, []);

  const pushToast = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'success') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('hf_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = async () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await updateUserThemePreference(firebaseUser.uid, nextTheme);
      } catch {
        // Keep local toggle applied even if profile update fails
      }
    }
  };

  const fetchMotivation = useCallback(
    async (
      habitNames: string[],
      longestStreak: number,
      options?: { uid?: string; forceRefresh?: boolean }
    ) => {
      if (!options?.uid) {
        setMotivation(GUEST_STATIC_QUOTE);
        return;
      }
      const today = new Date().toISOString().split('T')[0];
      const cacheKey = `hf_motivation_${options.uid}_${today}`;

      if (!options.forceRefresh) {
        try {
          const cached = localStorage.getItem(cacheKey);
          if (cached && cached.trim().length > 0) {
            setMotivation(cached);
            return;
          }
        } catch {
          // Ignore storage errors and proceed to fetch
        }
      }

      setMotivationLoading(true);
      const targetUid = options.uid;
      try {
        const text = await getDailyMotivation(
          habitNames.length > 0 ? habitNames : ['Focus', 'Consistency', 'Execution'],
          longestStreak
        );
        if (auth?.currentUser?.uid !== targetUid) return;
        setMotivation(text);
        if (cacheKey) {
          try {
            localStorage.setItem(cacheKey, text);
          } catch {
            // Ignore storage errors
          }
        }
      } catch (error) {
        if (auth?.currentUser?.uid !== targetUid) return;
        const message =
          error instanceof Error ? error.message : 'Unable to load daily briefing right now.';
        setMotivation(message);
      } finally {
        if (!targetUid || auth?.currentUser?.uid === targetUid) {
          setMotivationLoading(false);
        }
      }
    },
    []
  );

  const hydrateWorkspace = useCallback(
    async (user: FirebaseUser, options?: { background?: boolean }) => {
      const requestId = ++hydrationRequestIdRef.current;
      const targetUid = user.uid;
      const isStale = () =>
        requestId !== hydrationRequestIdRef.current || auth?.currentUser?.uid !== targetUid;

      if (!options?.background) {
        setWorkspaceLoading(true);
      }
      setSyncError(null);
      try {
        const hasVerifiedToken = await ensureFreshVerifiedToken(user);
        if (isStale()) return;
        if (!hasVerifiedToken) {
          profileReadyRef.current = false;
          setSyncError(
            'Your session needs to refresh your verified email status before syncing. Sign out and sign back in, or retry.'
          );
          return;
        }
        const bootInfo = await ensureUserProfileAndDefaults(user, getInitialTheme());
        if (isStale()) return;
        profileReadyRef.current = true;
        setTheme(bootInfo.theme);
        setProfileDisplayName(bootInfo.displayName);
        setRecoveryTokensRemaining(bootInfo.recoveryTokensRemaining);
        const data = await loadUserWorkspace(targetUid);
        if (isStale()) return;

        let nextHabits = data.habits;
        let nextLogs = data.logs;
        let nextTasks = data.tasks;
        let nextBlocks = data.timeBlocks;

        // Migrate any guest localStorage progress into Firestore before starter seeding
        const rawGuest = loadRawGuestWorkspace();
        let migratedGuest = false;
        if (rawGuest) {
          if (hasGuestProgressToMigrate(rawGuest)) {
            try {
              const migration = await migrateGuestWorkspaceToFirestore(
                targetUid,
                rawGuest,
                {
                  habits: nextHabits,
                  logs: nextLogs,
                  tasks: nextTasks,
                  timeBlocks: nextBlocks,
                },
                { markHasSeeded: !bootInfo.hasSeededExamples }
              );
              if (isStale()) return;
              nextHabits = [...nextHabits, ...migration.addedHabits];
              nextLogs = [...migration.addedLogs, ...nextLogs];
              nextTasks = [...migration.addedTasks, ...nextTasks];
              nextBlocks = [...nextBlocks, ...migration.addedTimeBlocks];
              migratedGuest = true;
              clearGuestWorkspace();
              guestActionCountRef.current = 0;
              setGuestActionCount(0);
              if (migration.migratedCount > 0) {
                pushToast(
                  'Guest progress synced',
                  'Your browser items are now saved securely in your account.',
                  'success'
                );
              }
            } catch {
              if (isStale()) return;
              // Preserve localStorage guest data so user never loses work if migration fails
              pushToast(
                'Could not sync guest items',
                'Your browser progress was kept intact. Try signing in again later.',
                'error'
              );
            }
          } else {
            clearGuestWorkspace();
            guestActionCountRef.current = 0;
            setGuestActionCount(0);
          }
        }

        if (isStale()) return;

        // Lightweight one-time duplicate cleanup: keep strongest copy (highest streak / most logs)
        const deduped = deduplicateHabits(nextHabits, nextLogs);
        if (deduped.removeIds.length > 0) {
          nextHabits = deduped.keep;
          if (deduped.idRemap.size > 0) {
            nextBlocks = nextBlocks.map((b) => {
              const mapped = b.relatedId ? deduped.idRemap.get(b.relatedId) : undefined;
              return mapped ? { ...b, relatedId: mapped } : b;
            });
          }
          void deleteDuplicateHabits(targetUid, deduped.removeIds).catch(() => {
            // Non-fatal: keep deduplicated UI state cleanly
          });
        }

        if (isStale()) return;

        // Open optional onboarding ONLY for truly new empty accounts (zero automatic background seeding)
        const isBrandNewEmpty =
          !bootInfo.hasCompletedOnboarding &&
          !migratedGuest &&
          nextHabits.length === 0 &&
          nextTasks.length === 0 &&
          nextBlocks.length === 0;

        if (isBrandNewEmpty) {
          setOnboardingMode('onboarding');
          setIsOnboardingOpen(true);
        }

        setHabits(nextHabits);
        setLogs(nextLogs);
        setTasks(nextTasks);
        setTimeBlocks(nextBlocks);

        cacheHydratedUidRef.current = targetUid;
        saveWorkspaceCache(targetUid, {
          habits: nextHabits,
          logs: nextLogs,
          tasks: nextTasks,
          timeBlocks: nextBlocks,
          displayName: bootInfo.displayName,
          recoveryTokensRemaining: bootInfo.recoveryTokensRemaining,
          theme: bootInfo.theme,
        });

        const longestStreak = nextHabits.reduce((max, h) => Math.max(max, h.streak), 0);
        void fetchMotivation(
          nextHabits.map((h) => h.name),
          longestStreak,
          { uid: targetUid }
        );
      } catch (error) {
        if (isStale()) return;
        profileReadyRef.current = false;
        const message = error instanceof Error ? error.message : 'Please refresh and try again.';
        setSyncError(message);
        pushToast('Unable to load workspace', message, 'error');
      } finally {
        if (requestId === hydrationRequestIdRef.current) {
          setWorkspaceLoading(false);
        }
      }
    },
    [fetchMotivation, pushToast]
  );

  useEffect(() => {
    const readSessionGuest = () => {
      try {
        return sessionStorage.getItem('hf_guest_session_active') === '1';
      } catch {
        return false;
      }
    };

    if (!isFirebaseConfigured || !auth) {
      if (readSessionGuest()) {
        applyGuestWorkspace();
        setGuestSessionActive(true);
      } else {
        setGuestSessionActive(false);
      }
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      // Cancel any in-flight workspace hydration from a previous auth state
      hydrationRequestIdRef.current += 1;
      const previousUid = activeHydrationUidRef.current;

      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        activeHydrationUidRef.current = null;
        if (readSessionGuest()) {
          applyGuestWorkspace();
          setGuestSessionActive(true);
        } else {
          guestHydratedRef.current = false;
          profileReadyRef.current = false;
          cacheHydratedUidRef.current = null;
          clearWorkspaceCache();
          clearMotivationCache();
          setSyncError(null);
          setGuestSessionActive(false);
          setHabits([]);
          setLogs([]);
          setTasks([]);
          setTimeBlocks([]);
          setProfileDisplayName('');
          setRecoveryTokensRemaining(DEFAULT_MONTHLY_RECOVERY_TOKENS);
          setIsProfileModalOpen(false);
          setIsOnboardingOpen(false);
          setIsAuthModalOpen(false);
          setMotivation(GUEST_STATIC_QUOTE);
        }
      } else if (!user.emailVerified) {
        activeHydrationUidRef.current = null;
        guestHydratedRef.current = false;
        profileReadyRef.current = false;
        cacheHydratedUidRef.current = null;
        setSyncError(null);
        setGuestSessionActive(false);
        try {
          sessionStorage.removeItem('hf_guest_session_active');
        } catch {
          // Ignore storage errors
        }
        setHabits([]);
        setLogs([]);
        setTasks([]);
        setTimeBlocks([]);
        setProfileDisplayName('');
        setRecoveryTokensRemaining(DEFAULT_MONTHLY_RECOVERY_TOKENS);
        setIsProfileModalOpen(false);
        setIsOnboardingOpen(false);
        setIsAuthModalOpen(false);
        setMotivation(GUEST_STATIC_QUOTE);
      } else {
        guestHydratedRef.current = false;
        setGuestSessionActive(false);
        try {
          sessionStorage.removeItem('hf_guest_session_active');
        } catch {
          // Ignore storage errors
        }
        setIsAuthModalOpen(false);

        // Immediately clear prior-user state whenever authenticated UID changes
        if (previousUid !== user.uid) {
          profileReadyRef.current = false;
          cacheHydratedUidRef.current = null;
          setSyncError(null);
          setHabits([]);
          setLogs([]);
          setTasks([]);
          setTimeBlocks([]);
          setProfileDisplayName('');
          setRecoveryTokensRemaining(DEFAULT_MONTHLY_RECOVERY_TOKENS);
          setMotivation(GUEST_STATIC_QUOTE);
        }
        activeHydrationUidRef.current = user.uid;

        const cached = loadWorkspaceCache(user.uid);
        if (cached) {
          cacheHydratedUidRef.current = user.uid;
          setHabits(cached.habits);
          setLogs(cached.logs);
          setTasks(cached.tasks);
          setTimeBlocks(cached.timeBlocks);
          setProfileDisplayName(
            cached.displayName?.trim() ||
              user.displayName?.trim() ||
              user.email?.split('@')[0] ||
              'Member'
          );
          if (typeof cached.recoveryTokensRemaining === 'number') {
            setRecoveryTokensRemaining(cached.recoveryTokensRemaining);
          }
          setWorkspaceLoading(false);
        } else {
          setProfileDisplayName(user.displayName?.trim() || user.email?.split('@')[0] || 'Member');
        }
      }
    });

    return unsubscribe;
  }, [applyGuestWorkspace]);

  // Persist Guest Mode changes strictly to localStorage
  useEffect(() => {
    if (!authReady || !isGuest || !guestSessionActive || !guestHydratedRef.current) return;
    saveGuestWorkspace({
      version: 1,
      guestActionCount,
      habits,
      logs,
      tasks,
      timeBlocks,
      recoveryTokensRemaining,
      recoveryTokenMonth: getCurrentMonthStr(),
    });
  }, [
    authReady,
    guestActionCount,
    guestSessionActive,
    habits,
    isGuest,
    logs,
    recoveryTokensRemaining,
    tasks,
    timeBlocks,
  ]);

  // Keep signed-in user's local-first cache updated after optimistic changes
  useEffect(() => {
    if (!verifiedUid || cacheHydratedUidRef.current !== verifiedUid) return;
    saveWorkspaceCache(verifiedUid, {
      habits,
      logs,
      tasks,
      timeBlocks,
      displayName: profileDisplayName,
      recoveryTokensRemaining,
      theme,
    });
  }, [verifiedUid, habits, logs, tasks, timeBlocks, profileDisplayName, recoveryTokensRemaining, theme]);

  useEffect(() => {
    if (!verifiedUid || !auth?.currentUser) return;
    const hasLocalCache = cacheHydratedUidRef.current === verifiedUid;
    void hydrateWorkspace(auth.currentUser, { background: hasLocalCache });
  }, [verifiedUid, hydrateWorkspace]);

  const handleManualVerified = async () => {
    if (!auth?.currentUser) return;
    const reloaded = auth.currentUser;
    setFirebaseUser(reloaded);
    if (reloaded.emailVerified) {
      await hydrateWorkspace(reloaded);
    }
  };

  const handleLogout = async () => {
    if (!auth) return;
    try {
      try {
        sessionStorage.removeItem('hf_guest_session_active');
      } catch {
        // Ignore storage errors
      }
      hydrationRequestIdRef.current += 1;
      activeHydrationUidRef.current = null;
      profileReadyRef.current = false;
      cacheHydratedUidRef.current = null;
      setGuestSessionActive(false);
      clearWorkspaceCache(verifiedUid ?? undefined);
      clearWorkspaceCache();
      clearMotivationCache(verifiedUid ?? undefined);
      clearMotivationCache();
      setHabits([]);
      setLogs([]);
      setTasks([]);
      setTimeBlocks([]);
      setProfileDisplayName('');
      setMotivation(GUEST_STATIC_QUOTE);
      await signOut(auth);
      setIsMobileMenuOpen(false);
      pushToast('Signed out', 'Your session has ended cleanly.', 'info');
    } catch {
      pushToast('Sign out failed', 'Please try again.', 'error');
    }
  };

  const checkOverlap = (
    start: string,
    end: string,
    date: string,
    excludeId?: string,
    parentId?: string
  ) => {
    const siblings = timeBlocks.filter((b) => {
      if (b.id === excludeId || b.parentId !== parentId) return false;
      if (b.date === date) return true;
      if (b.isRecurring && !b.parentId && b.date < date) {
        return !timeBlocks.some(
          (other) =>
            other.date === date &&
            other.parentId === parentId &&
            other.id !== excludeId &&
            other.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
            other.startTime === b.startTime
        );
      }
      return false;
    });
    return siblings.some((b) => start < b.endTime && end > b.startTime);
  };

  const markLocalSeedKeys = (uid: string) => {
    try {
      localStorage.setItem(`hf_section_seeded_v2_${uid}`, '1');
      localStorage.setItem(`hf_streaks_seeded_v1_${uid}`, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const handleSkipOnboarding = () => {
    setIsOnboardingOpen(false);
    if (isGuest) {
      try {
        localStorage.setItem(GUEST_ONBOARDING_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      return;
    }
    if (verifiedUid) {
      markLocalSeedKeys(verifiedUid);
      void markOnboardingCompleted(verifiedUid, { markHasSeeded: true }).catch(() => {
        // Non-fatal: modal already dismissed for this session
      });
    }
  };

  const handleApplyTemplates = async (selected: SelectedOnboardingTemplates) => {
    if (!acquireLock('apply_templates')) return;
    setIsApplyingTemplates(true);
    try {
      const totalSelected =
        selected.habits.length + selected.tasks.length + selected.blocks.length;
      if (totalSelected === 0) {
        setIsOnboardingOpen(false);
        return;
      }

      if (isGuest) {
        const existingHabitsSnapshot: Habit[] = [...habits];
        const existingTaskKeys = new Set(
          tasks.map((t) => `${t.quadrant}__${normalizeTitle(t.title)}`)
        );
        const existingBlockKeys = new Set(
          timeBlocks.map((b) => `${b.startTime}__${normalizeTitle(b.title)}`)
        );

        const habitKeyToId = new Map<string, string>();
        const addedHabits: Habit[] = [];
        const addedTasks: Task[] = [];
        const addedBlocks: TimeBlock[] = [];

        for (const raw of selected.habits) {
          const matchedHabit = existingHabitsSnapshot.find((h) =>
            titlesCloselyMatch(h.name, raw.name)
          );
          if (matchedHabit) {
            habitKeyToId.set(raw.key, matchedHabit.id);
            continue;
          }
          const id = generateDocId('habit');
          const nextHabit: Habit = {
            id,
            userId: actorUid,
            name: raw.name,
            type: raw.type,
            inputMode: raw.inputMode,
            targetDuration: raw.targetDuration,
            targetTime: raw.targetTime,
            frequency: Frequency.DAILY,
            goalValue: 1,
            icon: raw.icon,
            color: raw.color,
            streak: 0,
            bestStreak: 0,
            lastCompleted: null,
            tier: raw.tier,
          };
          existingHabitsSnapshot.push(nextHabit);
          habitKeyToId.set(raw.key, id);
          addedHabits.push(nextHabit);
        }

        const nowIso = new Date().toISOString();
        for (const raw of selected.tasks) {
          const taskKey = `${raw.quadrant}__${normalizeTitle(raw.title)}`;
          if (existingTaskKeys.has(taskKey)) continue;
          addedTasks.push({
            id: generateDocId('task'),
            userId: actorUid,
            title: raw.title,
            type: raw.type,
            duration: raw.duration,
            quadrant: raw.quadrant,
            completed: false,
            createdAt: nowIso,
          });
          existingTaskKeys.add(taskKey);
        }

        for (const raw of selected.blocks) {
          const blockKey = `${raw.startTime}__${normalizeTitle(raw.title)}`;
          if (existingBlockKeys.has(blockKey)) continue;
          addedBlocks.push({
            id: generateDocId('block'),
            userId: actorUid,
            date: selectedScheduleDate,
            title: raw.title,
            startTime: raw.startTime,
            endTime: raw.endTime,
            color: raw.color,
            relatedId: raw.habitKey ? habitKeyToId.get(raw.habitKey) : undefined,
            isRecurring: Boolean(raw.isRecurring),
          });
          existingBlockKeys.add(blockKey);
        }

        if (addedHabits.length > 0) setHabits((prev) => [...prev, ...addedHabits]);
        if (addedTasks.length > 0) setTasks((prev) => [...prev, ...addedTasks]);
        if (addedBlocks.length > 0) setTimeBlocks((prev) => [...prev, ...addedBlocks]);

        try {
          localStorage.setItem(GUEST_ONBOARDING_KEY, '1');
        } catch {
          // Ignore storage errors
        }

        const addedCount = addedHabits.length + addedTasks.length + addedBlocks.length;
        setIsOnboardingOpen(false);
        pushToast(
          addedCount > 0 ? 'Workspace personalized' : 'Templates already active',
          addedCount > 0
            ? `Added ${addedCount} Day 1 starter ${addedCount === 1 ? 'item' : 'items'}.`
            : 'All selected items are already in your workspace.',
          addedCount > 0 ? 'success' : 'info'
        );
        return;
      }

      if (!verifiedUid) return;
      const result = await applyGoalTemplatesToWorkspace(
        verifiedUid,
        selectedScheduleDate,
        selected,
        { habits, tasks, timeBlocks },
        { markOnboarding: onboardingMode === 'onboarding' }
      );
      markLocalSeedKeys(verifiedUid);
      if (result.addedHabits.length > 0) {
        setHabits((prev) => [...prev, ...result.addedHabits]);
      }
      if (result.addedTasks.length > 0) {
        setTasks((prev) => [...prev, ...result.addedTasks]);
      }
      if (result.addedTimeBlocks.length > 0) {
        setTimeBlocks((prev) => [...prev, ...result.addedTimeBlocks]);
      }
      const addedCount =
        result.addedHabits.length +
        result.addedTasks.length +
        result.addedTimeBlocks.length;
      setIsOnboardingOpen(false);
      pushToast(
        addedCount > 0 ? 'Workspace personalized' : 'Templates already active',
        addedCount > 0
          ? `Added ${addedCount} Day 1 starter ${addedCount === 1 ? 'item' : 'items'}.`
          : 'All selected items are already in your workspace.',
        addedCount > 0 ? 'success' : 'info'
      );
    } catch {
      pushToast('Could not add templates', 'Please try again.', 'error');
    } finally {
      setIsApplyingTemplates(false);
      releaseLock('apply_templates');
    }
  };

  const handleLoadSampleData = async () => {
    if (!acquireLock('seed_samples')) return;
    if (isGuest) {
      try {
        const starter = createStarterGuestWorkspace(selectedScheduleDate);
        let added = 0;
        if (habits.length === 0) {
          setHabits(starter.habits);
          added += starter.habits.length;
        }
        if (tasks.length === 0) {
          setTasks(starter.tasks);
          added += starter.tasks.length;
        }
        if (timeBlocks.length === 0) {
          setTimeBlocks(starter.timeBlocks);
          added += starter.timeBlocks.length;
        }
        if (added === 0) {
          pushToast('Nothing to restore', 'All sections already contain items.', 'info');
        } else {
          pushToast(
            'Sample data restored',
            'Empty sections populated without changing your existing items.',
            'success'
          );
        }
      } finally {
        releaseLock('seed_samples');
      }
      return;
    }
    if (!verifiedUid) {
      releaseLock('seed_samples');
      return;
    }
    try {
      const seeded = await seedMissingWorkspaceSections(
        verifiedUid,
        selectedScheduleDate,
        { habits, logs, tasks, timeBlocks },
        { markHasSeeded: true }
      );
      const totalAdded =
        seeded.addedHabits.length +
        seeded.addedLogs.length +
        seeded.addedTasks.length +
        seeded.addedTimeBlocks.length;

      if (totalAdded === 0) {
        pushToast('Nothing to restore', 'All sections already contain items.', 'info');
        return;
      }

      if (seeded.addedHabits.length > 0) {
        setHabits((prev) => [...prev, ...seeded.addedHabits]);
      }
      if (seeded.addedLogs.length > 0) {
        setLogs((prev) => [...seeded.addedLogs, ...prev]);
      }
      if (seeded.addedTasks.length > 0) {
        setTasks((prev) => [...seeded.addedTasks, ...prev]);
      }
      if (seeded.addedTimeBlocks.length > 0) {
        setTimeBlocks((prev) => [...prev, ...seeded.addedTimeBlocks]);
      }
      pushToast(
        'Sample data restored',
        'Empty sections populated without changing your existing items.',
        'success'
      );
    } catch {
      pushToast('Could not restore sample data', 'Please try again.', 'error');
    } finally {
      releaseLock('seed_samples');
    }
  };

  const handleUpdateDisplayName = async (nextName: string): Promise<boolean> => {
    if (!auth?.currentUser || !verifiedUid || !acquireLock('update_profile')) return false;
    const prevName = profileDisplayName;
    const trimmed = nextName.trim().slice(0, 80);
    if (!trimmed) {
      releaseLock('update_profile');
      return false;
    }

    setProfileDisplayName(trimmed);
    try {
      const saved = await updateUserDisplayName(auth.currentUser, trimmed);
      setProfileDisplayName(saved);
      pushToast('Profile updated', `Display name saved as ${saved}.`, 'success');
      return true;
    } catch {
      setProfileDisplayName(prevName);
      pushToast('Could not update profile', 'Changes were reverted. Please try again.', 'error');
      return false;
    } finally {
      releaseLock('update_profile');
    }
  };

  const handleExportData = () => {
    const today = new Date().toISOString().split('T')[0];
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      habits,
      logs,
      tasks,
      timeBlocks,
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `habitflow-backup-${today}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      pushToast('Backup exported', `Saved habitflow-backup-${today}.json`, 'info');
    } catch {
      pushToast('Export failed', 'Unable to create backup file.', 'error');
    }
  };

  const duplicateCount = useMemo(
    () => deduplicateHabits(habits, logs).removeIds.length,
    [habits, logs]
  );

  const handleRemoveDuplicates = async () => {
    if (!acquireLock('clean_dupes')) return;
    setIsCleaningDuplicates(true);
    try {
      const deduped = deduplicateHabits(habits, logs);
      if (deduped.removeIds.length === 0) {
        pushToast('No duplicates found', 'Every streak and protocol is already unique.', 'info');
        return;
      }
      if (!isGuest && verifiedUid) {
        await deleteDuplicateHabits(verifiedUid, deduped.removeIds);
      }
      setHabits(deduped.keep);
      if (deduped.idRemap.size > 0) {
        setLogs((prev) =>
          prev.map((l) => {
            const mapped = deduped.idRemap.get(l.habitId);
            return mapped ? { ...l, habitId: mapped } : l;
          })
        );
        setTimeBlocks((prev) =>
          prev.map((b) => {
            const mapped = b.relatedId ? deduped.idRemap.get(b.relatedId) : undefined;
            return mapped ? { ...b, relatedId: mapped } : b;
          })
        );
      }
      pushToast(
        'Duplicates removed',
        `Removed ${deduped.removeIds.length} duplicate ${deduped.removeIds.length === 1 ? 'item' : 'items'} while keeping your strongest streaks.`,
        'success'
      );
    } catch {
      pushToast('Could not remove duplicates', 'Please try again.', 'error');
    } finally {
      setIsCleaningDuplicates(false);
      releaseLock('clean_dupes');
    }
  };

  const handleImportData = async (file: File) => {
    if (!acquireLock('import_data')) return;
    setIsImportingData(true);
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        pushToast('Backup file too large', 'Please select a JSON backup under 5 MB.', 'error');
        return;
      }
      const rawText = await file.text();
      const targetUid = verifiedUid ?? actorUid;
      const parsed = parseAndValidateBackupJson(rawText, targetUid);
      const plan = buildDeduplicatedImportPlan(targetUid, parsed, {
        habits,
        logs,
        tasks,
        timeBlocks,
      });

      const addedTotal =
        plan.addedHabits.length +
        plan.addedLogs.length +
        plan.addedTasks.length +
        plan.addedTimeBlocks.length;

      if (addedTotal === 0) {
        pushToast(
          'Nothing new to import',
          plan.skippedCount > 0
            ? `All ${plan.skippedCount} items already exist in your workspace.`
            : 'The selected backup file had no valid records.',
          'info'
        );
        return;
      }

      if (!isGuest && verifiedUid) {
        await commitImportedBackupToFirestore(verifiedUid, plan);
        markLocalSeedKeys(verifiedUid);
      } else {
        try {
          localStorage.setItem(GUEST_ONBOARDING_KEY, '1');
        } catch {
          // Ignore storage errors
        }
      }

      if (plan.addedHabits.length > 0) {
        setHabits((prev) => [...prev, ...plan.addedHabits]);
      }
      if (plan.addedLogs.length > 0) {
        setLogs((prev) => [...plan.addedLogs, ...prev]);
      }
      if (plan.addedTasks.length > 0) {
        setTasks((prev) => [...prev, ...plan.addedTasks]);
      }
      if (plan.addedTimeBlocks.length > 0) {
        setTimeBlocks((prev) => [...prev, ...plan.addedTimeBlocks]);
      }

      pushToast(
        'Backup restored safely',
        `Imported ${addedTotal} ${addedTotal === 1 ? 'item' : 'items'}${plan.skippedCount > 0 ? ` (${plan.skippedCount} duplicates skipped)` : ''}.`,
        'success'
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to read the selected JSON file.';
      pushToast('Import failed', msg, 'error');
    } finally {
      setIsImportingData(false);
      releaseLock('import_data');
    }
  };

  const handleResetWorkspace = async () => {
    if (!acquireLock('reset_workspace')) return;
    setIsResettingWorkspace(true);
    try {
      if (!isGuest && verifiedUid) {
        await resetUserWorkspace(verifiedUid);
        try {
          localStorage.removeItem(`hf_section_seeded_v2_${verifiedUid}`);
          localStorage.removeItem(`hf_streaks_seeded_v1_${verifiedUid}`);
        } catch {
          // Ignore storage errors
        }
      } else {
        const emptyGuest = createEmptyGuestWorkspace();
        saveGuestWorkspace(emptyGuest);
        guestActionCountRef.current = 0;
        setGuestActionCount(0);
        try {
          localStorage.removeItem(GUEST_ONBOARDING_KEY);
        } catch {
          // Ignore storage errors
        }
      }

      setHabits([]);
      setLogs([]);
      setTasks([]);
      setTimeBlocks([]);
      setEditingHabit(null);
      setEditingBlock(null);
      setPendingDelete(null);
      setHabitFormError(null);
      setIsProfileModalOpen(false);
      setOnboardingMode('onboarding');
      setIsOnboardingOpen(true);
      pushToast('Workspace reset', 'Everything is cleared cleanly. Start fresh or choose packs.', 'success');
    } catch {
      pushToast('Could not reset workspace', 'Please try again.', 'error');
    } finally {
      setIsResettingWorkspace(false);
      releaseLock('reset_workspace');
    }
  };

  const handleDeleteAccount = async (
    reauthPassword?: string
  ): Promise<{
    ok: boolean;
    needsReauth?: boolean;
    reauthProvider?: 'password' | 'google';
    error?: string;
  }> => {
    const user = auth?.currentUser;
    if (!user || !verifiedUid) {
      return { ok: false, error: 'You must be signed in to delete your account.' };
    }
    if (!acquireLock('delete_account')) {
      return { ok: false, error: 'Deletion already in progress.' };
    }

    setIsDeletingAccount(true);
    try {
      const providerIds = user.providerData.map((p) => p.providerId);
      const hasPassword = providerIds.includes('password');
      const hasGoogle = providerIds.includes('google.com');

      const lastSignInMs = user.metadata.lastSignInTime
        ? Date.parse(user.metadata.lastSignInTime)
        : 0;
      const isRecentSignIn = lastSignInMs > 0 && Date.now() - lastSignInMs < 4 * 60 * 1000;

      // Verify fresh sign-in BEFORE wiping Firestore data so users never lose data without completing deletion
      if (reauthPassword && hasPassword && user.email) {
        await reauthenticateWithCredential(
          user,
          EmailAuthProvider.credential(user.email, reauthPassword)
        );
      } else if (!isRecentSignIn) {
        if (hasPassword) {
          return {
            ok: false,
            needsReauth: true,
            reauthProvider: 'password',
            error: 'Please confirm your password to verify your identity before deleting your account.',
          };
        }
        if (hasGoogle) {
          await reauthenticateWithPopup(user, new GoogleAuthProvider());
        }
      }

      await deleteAllUserFirestoreData(verifiedUid);
      await deleteUser(user);

      // Clear local caches & reset UI to Login / Sign Up screen
      hydrationRequestIdRef.current += 1;
      activeHydrationUidRef.current = null;
      cacheHydratedUidRef.current = null;
      clearWorkspaceCache(verifiedUid);
      clearMotivationCache(verifiedUid);
      clearGuestWorkspace();
      try {
        localStorage.removeItem(GUEST_ONBOARDING_KEY);
        localStorage.removeItem(`hf_section_seeded_v2_${verifiedUid}`);
        localStorage.removeItem(`hf_streaks_seeded_v1_${verifiedUid}`);
        sessionStorage.removeItem('hf_guest_session_active');
      } catch {
        // Ignore storage errors
      }

      setHabits([]);
      setLogs([]);
      setTasks([]);
      setTimeBlocks([]);
      setEditingHabit(null);
      setEditingBlock(null);
      setPendingDelete(null);
      setProfileDisplayName('');
      setGuestSessionActive(false);
      setIsProfileModalOpen(false);
      setIsOnboardingOpen(false);
      profileReadyRef.current = false;
      guestHydratedRef.current = false;

      pushToast('Account deleted', 'Your account and cloud data have been permanently removed.', 'info');
      return { ok: true };
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      const providerIds = user.providerData.map((p) => p.providerId);
      const preferredProvider: 'password' | 'google' = providerIds.includes('password')
        ? 'password'
        : 'google';

      if (code === 'auth/requires-recent-login') {
        return {
          ok: false,
          needsReauth: true,
          reauthProvider: preferredProvider,
          error:
            preferredProvider === 'password'
              ? 'For security, please confirm your password before deleting your account.'
              : 'For security, please re-authenticate with Google before deleting your account.',
        };
      }
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        return {
          ok: false,
          needsReauth: true,
          reauthProvider: 'password',
          error: 'Incorrect password. Please try again.',
        };
      }
      if (code === 'auth/popup-closed-by-user') {
        return {
          ok: false,
          needsReauth: true,
          reauthProvider: 'google',
          error: 'Sign-in confirmation was cancelled.',
        };
      }
      return {
        ok: false,
        error: 'Could not delete your account. Please try again.',
      };
    } finally {
      setIsDeletingAccount(false);
      releaseLock('delete_account');
    }
  };

  const handleSaveTimeBlock = (
    title: string,
    start: string,
    end: string,
    color: string,
    relatedId?: string,
    parentId?: string,
    isRecurring?: boolean
  ) => {
    if (!acquireLock('save_block')) return;
    if (start >= end) {
      releaseLock('save_block');
      pushToast('Invalid time range', 'End time must be after start time.', 'error');
      return;
    }
    if (checkOverlap(start, end, selectedScheduleDate, editingBlock?.id, parentId)) {
      releaseLock('save_block');
      pushToast('Time conflict', 'This slot overlaps an existing session.', 'error');
      return;
    }
    if (!requireWriteAccess()) {
      releaseLock('save_block');
      return;
    }

    const isEdit = Boolean(editingBlock);
    const blockId = editingBlock?.id ?? generateDocId('block');
    const prevBlock = editingBlock;
    const recurringFlag = Boolean(isRecurring);
    const optimisticBlock: TimeBlock = {
      id: blockId,
      userId: actorUid,
      date: isEdit && editingBlock ? editingBlock.date : selectedScheduleDate,
      title,
      startTime: start,
      endTime: end,
      color,
      relatedId: relatedId || undefined,
      parentId: parentId || undefined,
      actualDuration: isEdit ? editingBlock?.actualDuration : undefined,
      completed: isEdit ? editingBlock?.completed : undefined,
      isRecurring: recurringFlag,
    };

    // Optimistic UI update + close modal immediately
    if (isEdit) {
      setTimeBlocks((prev) => prev.map((b) => (b.id === blockId ? optimisticBlock : b)));
      setEditingBlock(null);
    } else {
      setTimeBlocks((prev) => [...prev, optimisticBlock]);
    }
    setIsScheduleModalOpen(false);

    if (isGuest || !verifiedUid) {
      if (isEdit) {
        pushToast('Session updated', `${optimisticBlock.title} · ${optimisticBlock.startTime}–${optimisticBlock.endTime}`, 'info');
      } else {
        pushToast('Session scheduled', `${optimisticBlock.title} · ${optimisticBlock.startTime}–${optimisticBlock.endTime}`);
      }
      releaseLock('save_block');
      return;
    }

    void saveTimeBlock(
      verifiedUid,
      {
        id: blockId,
        date: optimisticBlock.date,
        title: optimisticBlock.title,
        startTime: optimisticBlock.startTime,
        endTime: optimisticBlock.endTime,
        color: optimisticBlock.color,
        relatedId: optimisticBlock.relatedId,
        parentId: optimisticBlock.parentId,
        actualDuration: optimisticBlock.actualDuration,
        completed: optimisticBlock.completed,
        isRecurring: optimisticBlock.isRecurring,
      },
      isEdit
    )
      .then((saved) => {
        setTimeBlocks((prev) => prev.map((b) => (b.id === blockId ? saved : b)));
        if (isEdit) {
          pushToast('Session updated', `${saved.title} · ${saved.startTime}–${saved.endTime}`, 'info');
        } else {
          pushToast('Session scheduled', `${saved.title} · ${saved.startTime}–${saved.endTime}`);
        }
      })
      .catch(() => {
        if (isEdit && prevBlock) {
          setTimeBlocks((prev) => prev.map((b) => (b.id === blockId ? prevBlock : b)));
        } else {
          setTimeBlocks((prev) => prev.filter((b) => b.id !== blockId));
        }
        pushToast('Could not save session', 'Changes were reverted. Please try again.', 'error');
      })
      .finally(() => {
        releaseLock('save_block');
      });
  };

  const handleLogTimeBlock = (block: TimeBlock, minutes?: number) => {
    const mappedHabit =
      habits.find((h) => h.id === block.relatedId) ??
      habits.find((h) => doesTimeBlockMatchHabit({ ...block, date: selectedScheduleDate }, h, selectedScheduleDate));

    if (mappedHabit) {
      if (selectedScheduleDate !== todayStr) return;
      handleToggleHabit(mappedHabit.id, minutes);
      return;
    }

    const mappedTask = tasks.find((t) => t.id === block.relatedId);
    if (mappedTask) {
      handleToggleTask(mappedTask.id);
      return;
    }

    // Custom unlinked session: toggle completed flag cleanly
    const lockKey = `log_block_${block.id}`;
    if (!acquireLock(lockKey)) return;
    if (!requireWriteAccess()) {
      releaseLock(lockKey);
      return;
    }

    const nextCompleted = !Boolean(block.completed);
    const prevBlock = block;
    const updatedBlock: TimeBlock = { ...block, completed: nextCompleted };
    setTimeBlocks((prev) => prev.map((b) => (b.id === block.id ? updatedBlock : b)));

    if (isGuest || !verifiedUid) {
      pushToast(
        nextCompleted ? 'Session completed' : 'Session reopened',
        `${block.title} · ${block.startTime}–${block.endTime}`,
        'info'
      );
      releaseLock(lockKey);
      return;
    }

    void saveTimeBlock(
      verifiedUid,
      {
        id: updatedBlock.id,
        date: updatedBlock.date,
        title: updatedBlock.title,
        startTime: updatedBlock.startTime,
        endTime: updatedBlock.endTime,
        color: updatedBlock.color,
        relatedId: updatedBlock.relatedId,
        parentId: updatedBlock.parentId,
        actualDuration: updatedBlock.actualDuration,
        completed: updatedBlock.completed,
        isRecurring: updatedBlock.isRecurring,
      },
      true
    )
      .then((saved) => {
        setTimeBlocks((prev) => prev.map((b) => (b.id === block.id ? saved : b)));
        pushToast(
          nextCompleted ? 'Session completed' : 'Session reopened',
          `${saved.title} · ${saved.startTime}–${saved.endTime}`,
          'info'
        );
      })
      .catch(() => {
        setTimeBlocks((prev) => prev.map((b) => (b.id === block.id ? prevBlock : b)));
        pushToast('Could not update session', 'Changes were reverted. Please try again.', 'error');
      })
      .finally(() => {
        releaseLock(lockKey);
      });
  };

  const calculatePoints = (habit: Habit, actualDuration?: number, lateMins?: number) => {
    if (actualDuration !== undefined && Number.isFinite(actualDuration) && actualDuration > 0) {
      let points = Math.round(actualDuration);
      if (lateMins && lateMins > 0) {
        points = Math.floor(points * (1 - Math.min(0.8, lateMins * 0.05)));
      }
      return Math.max(1, Math.min(500, points));
    }

    const tierBase: Record<HabitTier, number> = { 1: 20, 2: 10, 3: 5 };
    let points = tierBase[habit.tier];
    if (lateMins && lateMins > 0) {
      points = Math.floor(points * (1 - Math.min(0.8, lateMins * 0.05)));
    }
    return Math.max(2, Math.min(500, points));
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const yesterdayStr = getDateOffsetStr(-1);

  const handleRecoverStreak = (habitId: string) => {
    const lockKey = `recover_streak_${habitId}`;
    if (!acquireLock(lockKey)) return;

    const habit = habits.find((h) => h.id === habitId);
    if (!habit) {
      releaseLock(lockKey);
      return;
    }

    if (recoveryTokensRemaining <= 0) {
      releaseLock(lockKey);
      pushToast('No tokens left', 'Your 2 monthly recovery tokens reset next month.', 'info');
      return;
    }

    const alreadyHasYesterday = logs.some(
      (l) =>
        l.habitId === habitId &&
        l.date === yesterdayStr &&
        (l.completed || l.status === 'recovered')
    );
    if (alreadyHasYesterday) {
      releaseLock(lockKey);
      return;
    }

    if (!requireWriteAccess()) {
      releaseLock(lockKey);
      return;
    }

    const prevTokens = recoveryTokensRemaining;
    const nextTokens = Math.max(0, prevTokens - 1);
    const prevLastCompleted = habit.lastCompleted;
    const logId = generateDocId('log');
    const currentMonth = getCurrentMonthStr();

    const optimisticLog: HabitLog = {
      id: logId,
      userId: actorUid,
      habitId,
      date: yesterdayStr,
      completedAt: new Date().toISOString(),
      completed: true,
      status: 'recovered',
      earnedPoints: 0,
    };

    // Optimistic recovery
    setRecoveryTokensRemaining(nextTokens);
    setLogs((prev) => [...prev, optimisticLog]);
    if (!habit.lastCompleted || habit.lastCompleted < yesterdayStr) {
      setHabits((prev) =>
        prev.map((h) => (h.id === habitId ? { ...h, lastCompleted: yesterdayStr } : h))
      );
    }

    if (isGuest || !verifiedUid) {
      pushToast(
        'Streak recovered',
        `${habit.name} Day ${habit.streak} preserved · ${nextTokens} ${nextTokens === 1 ? 'token' : 'tokens'} left this month.`,
        'success'
      );
      releaseLock(lockKey);
      return;
    }

    void recoverHabitStreak(verifiedUid, habit, yesterdayStr, nextTokens, currentMonth, logId)
      .then((createdLog) => {
        setLogs((prev) => prev.map((l) => (l.id === logId ? createdLog : l)));
        pushToast(
          'Streak recovered',
          `${habit.name} Day ${habit.streak} preserved · ${nextTokens} ${nextTokens === 1 ? 'token' : 'tokens'} left this month.`,
          'success'
        );
      })
      .catch(() => {
        setRecoveryTokensRemaining(prevTokens);
        setLogs((prev) => prev.filter((l) => l.id !== logId));
        setHabits((prev) =>
          prev.map((h) => (h.id === habitId ? { ...h, lastCompleted: prevLastCompleted } : h))
        );
        pushToast('Recovery failed', 'Token refunded and changes reverted. Please try again.', 'error');
      })
      .finally(() => {
        releaseLock(lockKey);
      });
  };

  const handleToggleHabit = (id: string, duration?: number, lateMins?: number) => {
    const lockKey = `habit_toggle_${id}`;
    if (!acquireLock(lockKey)) return;
    const habit = habits.find((h) => h.id === id);
    if (!habit) {
      releaseLock(lockKey);
      return;
    }
    if (!requireWriteAccess()) {
      releaseLock(lockKey);
      return;
    }

    const matchedBlocks = findMatchingTimeBlocksForHabit(timeBlocks, habit, todayStr);
    const linkedBlockIds = matchedBlocks.map((b) => b.id);
    const linkedBlockIdSet = new Set(linkedBlockIds);
    const prevMatchedBlocks = matchedBlocks.map((b) => ({ ...b }));

    const existingLogs = logs.filter((l) => l.habitId === id && l.date === todayStr);
    if (existingLogs.length > 0) {
      const removedIds = new Set(existingLogs.map((l) => l.id));
      const prevStreak = habit.streak;

      // Optimistic undo
      setLogs((prev) => prev.filter((l) => !removedIds.has(l.id)));
      setHabits((prev) =>
        prev.map((h) => (h.id === id ? { ...h, streak: Math.max(0, h.streak - 1) } : h))
      );
      if (linkedBlockIdSet.size > 0) {
        setTimeBlocks((prev) =>
          prev.map((b) =>
            linkedBlockIdSet.has(b.id)
              ? { ...b, completed: false, actualDuration: undefined }
              : b
          )
        );
      }

      if (isGuest || !verifiedUid) {
        pushToast('Completion undone', `${habit.name} marked incomplete.`, 'info');
        releaseLock(lockKey);
        return;
      }

      void undoHabitCompletion(
        verifiedUid,
        habit,
        existingLogs.map((l) => l.id),
        linkedBlockIds
      )
        .then(() => {
          pushToast('Completion undone', `${habit.name} marked incomplete.`, 'info');
        })
        .catch(() => {
          setLogs((prev) => [...prev, ...existingLogs]);
          setHabits((prev) =>
            prev.map((h) => (h.id === id ? { ...h, streak: prevStreak } : h))
          );
          if (prevMatchedBlocks.length > 0) {
            const restoreMap = new Map(prevMatchedBlocks.map((b) => [b.id, b]));
            setTimeBlocks((prev) => prev.map((b) => restoreMap.get(b.id) ?? b));
          }
          pushToast('Could not update protocol', 'Changes were reverted. Please try again.', 'error');
        })
        .finally(() => {
          releaseLock(lockKey);
        });
      return;
    }

    const cleanDuration =
      duration !== undefined && Number.isFinite(duration) && duration > 0
        ? Math.min(1440, Math.round(duration))
        : undefined;
    const points = calculatePoints(habit, cleanDuration, lateMins);
    const penaltyReason = lateMins && lateMins > 0 ? `${lateMins}m late` : undefined;
    const logId = generateDocId('log');
    const prevStreak = habit.streak;
    const prevLastCompleted = habit.lastCompleted;
    const optimisticLog: HabitLog = {
      id: logId,
      userId: actorUid,
      habitId: habit.id,
      date: todayStr,
      completedAt: new Date().toISOString(),
      completed: true,
      status: 'completed',
      actualDuration: cleanDuration,
      earnedPoints: points,
      penaltyReason,
      lateMins,
    };

    const prevBestStreak = habit.bestStreak ?? habit.streak;
    const targetMins = habit.targetDuration && habit.targetDuration > 0 ? habit.targetDuration : undefined;
    const formatCompletionDescription = () => {
      if (cleanDuration !== undefined) {
        const base = targetMins
          ? `Logged ${cleanDuration} / ${targetMins} min · +${points} XP`
          : `Logged ${cleanDuration} min · +${points} XP`;
        return penaltyReason ? `${base} · ${penaltyReason}` : base;
      }
      return `+${points} XP${penaltyReason ? ` · ${penaltyReason}` : ''}`;
    };

    // Optimistic completion + Schedule sync + confetti immediately
    setLogs((prev) => [...prev, optimisticLog]);
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h;
        const nextStreak = h.streak + 1;
        return {
          ...h,
          streak: nextStreak,
          bestStreak: Math.max(h.bestStreak ?? h.streak, nextStreak),
          lastCompleted: todayStr,
        };
      })
    );
    if (linkedBlockIdSet.size > 0) {
      setTimeBlocks((prev) =>
        prev.map((b) =>
          linkedBlockIdSet.has(b.id)
            ? {
                ...b,
                completed: true,
                actualDuration: cleanDuration !== undefined ? cleanDuration : b.actualDuration,
              }
            : b
        )
      );
    }
    confetti({
      particleCount: 55,
      spread: 55,
      origin: { y: 0.72 },
      colors: ['#C26B4E', '#2C3B4D', '#3B4F66', '#F4F1EC'],
    });

    if (isGuest || !verifiedUid) {
      pushToast(`Completed ${habit.name}`, formatCompletionDescription(), 'success');
      releaseLock(lockKey);
      return;
    }

    void recordHabitCompletion(
      verifiedUid,
      habit,
      todayStr,
      points,
      cleanDuration,
      lateMins,
      penaltyReason,
      logId,
      linkedBlockIds
    )
      .then((createdLog) => {
        setLogs((prev) => prev.map((l) => (l.id === logId ? createdLog : l)));
        pushToast(`Completed ${habit.name}`, formatCompletionDescription(), 'success');
      })
      .catch(() => {
        setLogs((prev) => prev.filter((l) => l.id !== logId));
        setHabits((prev) =>
          prev.map((h) =>
            h.id === id
              ? {
                  ...h,
                  streak: prevStreak,
                  bestStreak: prevBestStreak,
                  lastCompleted: prevLastCompleted,
                }
              : h
          )
        );
        if (prevMatchedBlocks.length > 0) {
          const restoreMap = new Map(prevMatchedBlocks.map((b) => [b.id, b]));
          setTimeBlocks((prev) => prev.map((b) => restoreMap.get(b.id) ?? b));
        }
        pushToast('Could not log completion', 'Changes were reverted. Please try again.', 'error');
      })
      .finally(() => {
        releaseLock(lockKey);
      });
  };

  const handleAddTask = (title: string, quadrant: TaskQuadrant): boolean => {
    if (!acquireLock('add_task')) return false;
    const taskId = generateDocId('task');
    const cleanTitle = title.trim().slice(0, 160);
    if (!cleanTitle) {
      releaseLock('add_task');
      return false;
    }
    if (!requireWriteAccess()) {
      releaseLock('add_task');
      return false;
    }

    const optimisticTask: Task = {
      id: taskId,
      userId: actorUid,
      title: cleanTitle,
      type: HabitType.INSTANT,
      quadrant,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    // Optimistic insert
    setTasks((prev) => [optimisticTask, ...prev]);

    if (isGuest || !verifiedUid) {
      pushToast('Task added', optimisticTask.title, 'info');
      releaseLock('add_task');
      return true;
    }

    void createTask(verifiedUid, cleanTitle, quadrant, HabitType.INSTANT, undefined, taskId)
      .then((created) => {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? created : t)));
        pushToast('Task added', created.title, 'info');
      })
      .catch(() => {
        setTasks((prev) => prev.filter((t) => t.id !== taskId));
        pushToast('Could not add task', 'Please try again.', 'error');
      })
      .finally(() => {
        releaseLock('add_task');
      });
    return true;
  };

  const handleToggleTask = (id: string) => {
    const lockKey = `task_toggle_${id}`;
    if (!acquireLock(lockKey)) return;
    const task = tasks.find((t) => t.id === id);
    if (!task) {
      releaseLock(lockKey);
      return;
    }
    if (!requireWriteAccess()) {
      releaseLock(lockKey);
      return;
    }
    const prevCompleted = task.completed;
    const prevCompletedAt = task.completedAt;
    const nextCompleted = !task.completed;
    const optimisticCompletedAt = nextCompleted ? new Date().toISOString() : undefined;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, completed: nextCompleted, completedAt: optimisticCompletedAt } : t
      )
    );

    if (isGuest || !verifiedUid) {
      if (nextCompleted) {
        const xp = task.quadrant === TaskQuadrant.URGENT_IMPORTANT ? 15 : 8;
        pushToast('Task completed', `${task.title} · +${xp} XP`, 'success');
      }
      releaseLock(lockKey);
      return;
    }

    void toggleTaskCompletion(verifiedUid, id, nextCompleted)
      .then((completedAt) => {
        setTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, completed: nextCompleted, completedAt } : t))
        );
        if (nextCompleted) {
          const xp = task.quadrant === TaskQuadrant.URGENT_IMPORTANT ? 15 : 8;
          pushToast('Task completed', `${task.title} · +${xp} XP`, 'success');
        }
      })
      .catch(() => {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, completed: prevCompleted, completedAt: prevCompletedAt } : t
          )
        );
        pushToast('Could not update task', 'Changes were reverted. Please try again.', 'error');
      })
      .finally(() => {
        releaseLock(lockKey);
      });
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete || !acquireLock('confirm_delete')) return;
    if (!requireWriteAccess()) {
      setPendingDelete(null);
      releaseLock('confirm_delete');
      return;
    }
    const { id, type, label } = pendingDelete;

    const prevHabit = type === 'habit' ? habits.find((h) => h.id === id) : undefined;
    const linkedBlocksToDelete =
      type === 'habit'
        ? timeBlocks.filter((b) => !b.parentId && b.relatedId === id)
        : [];
    const linkedBlockIds = new Set(linkedBlocksToDelete.map((b) => b.id));
    const prevTask = type === 'task' ? tasks.find((t) => t.id === id) : undefined;
    const prevBlock = type === 'block' ? timeBlocks.find((b) => b.id === id) : undefined;

    // Optimistic delete (+ cleanup of linked recurring schedule blocks) + close confirm modal immediately
    if (type === 'habit') {
      setHabits((prev) => prev.filter((h) => h.id !== id));
      if (linkedBlocksToDelete.length > 0) {
        setTimeBlocks((prev) => prev.filter((b) => !linkedBlockIds.has(b.id)));
      }
    } else if (type === 'task') {
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } else {
      setTimeBlocks((prev) => prev.filter((b) => b.id !== id));
    }
    setPendingDelete(null);

    if (isGuest || !verifiedUid) {
      pushToast(
        'Removed',
        linkedBlocksToDelete.length > 0
          ? `${label} and its linked schedule block deleted.`
          : `${label} deleted.`,
        'info'
      );
      releaseLock('confirm_delete');
      return;
    }

    const request =
      type === 'habit'
        ? Promise.all([
            removeHabit(verifiedUid, id),
            ...linkedBlocksToDelete.map((b) => removeTimeBlock(verifiedUid, b.id)),
          ])
        : type === 'task'
          ? removeTask(verifiedUid, id)
          : removeTimeBlock(verifiedUid, id);

    void request
      .then(() => {
        pushToast(
          'Removed',
          linkedBlocksToDelete.length > 0
            ? `${label} and its linked schedule block deleted.`
            : `${label} deleted.`,
          'info'
        );
      })
      .catch(() => {
        if (prevHabit) setHabits((prev) => [...prev, prevHabit]);
        if (linkedBlocksToDelete.length > 0) {
          setTimeBlocks((prev) => {
            const existingIds = new Set(prev.map((b) => b.id));
            return [...prev, ...linkedBlocksToDelete.filter((b) => !existingIds.has(b.id))];
          });
        }
        if (prevTask) setTasks((prev) => [prevTask, ...prev]);
        if (prevBlock) setTimeBlocks((prev) => [...prev, prevBlock]);
        pushToast('Could not delete item', 'Item restored. Please try again.', 'error');
      })
      .finally(() => {
        releaseLock('confirm_delete');
      });
  };

  const handleHabitConflictNotify = useCallback(
    (conflictTitle: string, start: string, end: string) => {
      pushToast(
        'Schedule time conflict',
        `Overlaps with “${conflictTitle}” (${formatTime12h(start)} – ${formatTime12h(end)}). Pick a suggested slot.`,
        'error'
      );
    },
    [pushToast]
  );

  const handleSaveUnifiedHabit = (payload: UnifiedHabitSavePayload) => {
    if (!acquireLock('save_habit')) return;
    const trimmedName = payload.name.trim();
    if (!trimmedName) {
      releaseLock('save_habit');
      return;
    }
    if (findMatchingHabit(habits, trimmedName, editingHabit?.id)) {
      pushToast('Already exists', 'This item already exists.', 'error');
      releaseLock('save_habit');
      return;
    }

    const isTimeBased = payload.kind === 'instant';
    const shouldMap = isTimeBased && payload.mapToSchedule && Boolean(payload.startTime && payload.endTime);

    const existingLinkedBlocks: TimeBlock[] = editingHabit
      ? timeBlocks.filter((b) => !b.parentId && b.relatedId === editingHabit.id)
      : [];
    const excludeBlockIds = new Set<string>(existingLinkedBlocks.map((b) => b.id));

    if (shouldMap && payload.startTime && payload.endTime) {
      if (payload.startTime >= payload.endTime) {
        pushToast('Invalid time range', 'Finish time must be after start time.', 'error');
        releaseLock('save_habit');
        return;
      }
      const conflict = findScheduleConflict(
        timeBlocks,
        selectedScheduleDate,
        payload.startTime,
        payload.endTime,
        excludeBlockIds
      );
      if (conflict) {
        pushToast(
          'Schedule time conflict',
          `Overlaps with “${conflict.title}” (${formatTime12h(conflict.startTime)} – ${formatTime12h(conflict.endTime)}).`,
          'error'
        );
        releaseLock('save_habit');
        return;
      }
    }

    if (!requireWriteAccess()) {
      releaseLock('save_habit');
      return;
    }

    const selectedKind: HabitKind = payload.kind;
    const inputMode: HabitType = isTimeBased ? HabitType.TIMER : HabitType.INSTANT;
    const targetDuration = isTimeBased ? payload.targetDuration : undefined;
    const targetTime = isTimeBased ? payload.startTime : undefined;
    const habitId = editingHabit?.id ?? generateDocId('habit');
    const isEdit = Boolean(editingHabit);
    const prevHabit = editingHabit;
    const prevBlocksSnapshot = timeBlocks;

    const optimisticHabit: Habit = isEdit && prevHabit
      ? {
          ...prevHabit,
          name: trimmedName,
          type: selectedKind,
          inputMode,
          tier: payload.tier,
          icon: payload.icon,
          color: payload.color,
          targetDuration,
          targetTime,
        }
      : {
          id: habitId,
          userId: actorUid,
          name: trimmedName,
          type: selectedKind,
          inputMode,
          tier: payload.tier,
          icon: payload.icon,
          color: payload.color,
          targetDuration,
          targetTime,
          frequency: Frequency.DAILY,
          goalValue: 1,
          streak: 0,
          bestStreak: 0,
          lastCompleted: null,
        };

    // Plan linked recurring schedule block mutations
    let blockToSave: { block: TimeBlock; isBlockEdit: boolean } | null = null;
    let blocksToRemove: TimeBlock[] = [];

    if (shouldMap && payload.startTime && payload.endTime) {
      const primaryExisting =
        existingLinkedBlocks.find((b) => b.isRecurring) ?? existingLinkedBlocks[0] ?? null;

      if (primaryExisting) {
        blockToSave = {
          block: {
            ...primaryExisting,
            title: trimmedName,
            startTime: payload.startTime,
            endTime: payload.endTime,
            color: payload.color,
            relatedId: habitId,
            isRecurring: true,
          },
          isBlockEdit: true,
        };
        blocksToRemove = existingLinkedBlocks.filter((b) => b.id !== primaryExisting.id);
      } else {
        blockToSave = {
          block: {
            id: generateDocId('block'),
            userId: actorUid,
            date: selectedScheduleDate,
            title: trimmedName,
            startTime: payload.startTime,
            endTime: payload.endTime,
            color: payload.color,
            relatedId: habitId,
            isRecurring: true,
          },
          isBlockEdit: false,
        };
      }
    } else if (existingLinkedBlocks.length > 0) {
      // Switched to Instant / Streak or disabled Map to Daily Schedule -> clean up linked blocks
      blocksToRemove = existingLinkedBlocks;
    }

    // Optimistic UI updates + close modal immediately
    if (isEdit) {
      setHabits((prev) => prev.map((h) => (h.id === habitId ? optimisticHabit : h)));
    } else {
      setHabits((prev) => [...prev, optimisticHabit]);
    }

    if (blockToSave || blocksToRemove.length > 0) {
      const removeIds = new Set(blocksToRemove.map((b) => b.id));
      setTimeBlocks((prev) => {
        let next = prev.filter((b) => !removeIds.has(b.id));
        if (blockToSave) {
          if (blockToSave.isBlockEdit) {
            next = next.map((b) => (b.id === blockToSave!.block.id ? blockToSave!.block : b));
          } else {
            next = [...next, blockToSave.block];
          }
        }
        return next;
      });
    }

    setEditingHabit(null);
    setHabitFormError(null);
    setIsHabitModalOpen(false);

    if (isGuest || !verifiedUid) {
      pushToast(
        isEdit
          ? 'Habit updated'
          : selectedKind === 'streak'
            ? 'Streak saved'
            : 'Protocol saved',
        blockToSave
          ? `${trimmedName} · Synced to Schedule (${formatTime12h(blockToSave.block.startTime)} – ${formatTime12h(blockToSave.block.endTime)})`
          : trimmedName,
        isEdit ? 'info' : 'success'
      );
      releaseLock('save_habit');
      return;
    }

    void (async () => {
      try {
        if (!isEdit && !profileReadyRef.current && auth?.currentUser) {
          const tokenOk = await ensureFreshVerifiedToken(auth.currentUser);
          if (!tokenOk) {
            throw new Error('Verified session token unavailable.');
          }
          await ensureUserProfileAndDefaults(auth.currentUser, theme);
          profileReadyRef.current = true;
          setSyncError(null);
        }

        if (isEdit) {
          await updateHabitDetails(verifiedUid, habitId, {
            name: trimmedName,
            type: selectedKind,
            inputMode,
            tier: payload.tier,
            icon: payload.icon,
            color: payload.color,
            targetDuration,
            targetTime,
            frequency: prevHabit?.frequency ?? Frequency.DAILY,
            goalValue: prevHabit?.goalValue ?? 1,
          });
        } else {
          const created = await createHabit(
            verifiedUid,
            {
              name: trimmedName,
              type: selectedKind,
              inputMode,
              tier: payload.tier,
              icon: payload.icon,
              color: payload.color,
              targetDuration,
              targetTime,
              frequency: Frequency.DAILY,
              goalValue: 1,
            },
            habitId
          );
          setHabits((prev) => prev.map((h) => (h.id === habitId ? created : h)));
        }

        if (blockToSave) {
          const savedBlock = await saveTimeBlock(
            verifiedUid,
            {
              id: blockToSave.block.id,
              date: blockToSave.block.date,
              title: blockToSave.block.title,
              startTime: blockToSave.block.startTime,
              endTime: blockToSave.block.endTime,
              color: blockToSave.block.color,
              relatedId: blockToSave.block.relatedId,
              actualDuration: blockToSave.block.actualDuration,
              completed: blockToSave.block.completed,
              isRecurring: true,
            },
            blockToSave.isBlockEdit
          );
          setTimeBlocks((prev) =>
            prev.map((b) => (b.id === savedBlock.id ? savedBlock : b))
          );
        }

        if (blocksToRemove.length > 0) {
          await Promise.all(
            blocksToRemove.map((b) => removeTimeBlock(verifiedUid, b.id))
          );
        }

        pushToast(
          isEdit
            ? 'Habit updated'
            : selectedKind === 'streak'
              ? 'Streak saved'
              : 'Protocol saved',
          blockToSave
            ? `${trimmedName} · Synced to Schedule (${formatTime12h(blockToSave.block.startTime)} – ${formatTime12h(blockToSave.block.endTime)})`
            : blocksToRemove.length > 0 && selectedKind === 'streak'
              ? `${trimmedName} · Moved to Streaks & removed from Schedule`
              : trimmedName,
          isEdit ? 'info' : 'success'
        );
      } catch {
        // Revert optimistic updates cleanly on error
        if (isEdit && prevHabit) {
          setHabits((prev) => prev.map((h) => (h.id === habitId ? prevHabit : h)));
        } else {
          setHabits((prev) => prev.filter((h) => h.id !== habitId));
        }
        setTimeBlocks(prevBlocksSnapshot);
        pushToast(
          isEdit ? 'Could not update habit' : 'Could not save habit',
          'Changes were reverted. Please try again.',
          'error'
        );
      } finally {
        releaseLock('save_habit');
      }
    })();
  };

  const handleRequestTaskAdvice = async () => {
    if (isGuest || !verifiedUid) {
      openAuthModal('ai', 'login');
      return;
    }
    const trimmed = wizardTask.title.trim();
    if (!trimmed) {
      pushToast('Enter a task first', 'Describe the task for placement advice.', 'info');
      return;
    }
    setWizardAdviceLoading(true);
    setWizardAdvice(null);
    try {
      const advice = await getTaskAdvice(trimmed);
      setWizardAdvice(advice);
    } catch (error) {
      setWizardAdvice(
        error instanceof Error ? error.message : 'Unable to fetch task suggestion.'
      );
    } finally {
      setWizardAdviceLoading(false);
    }
  };

  const derivedStats = useMemo(() => {
    const dates = Array.from({ length: 14 })
      .map((_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - i);
        return d.toISOString().split('T')[0];
      })
      .reverse();

    return dates.map((dStr) => {
      const dayLogs = logs.filter((l) => l.date === dStr);
      const dayTasks = tasks.filter((t) => t.completedAt?.startsWith(dStr));
      const dayBlocks = timeBlocks.filter((b) => b.date === dStr);

      const earnedPoints =
        dayLogs.reduce((acc, l) => acc + l.earnedPoints, 0) +
        dayTasks.reduce(
          (acc, t) => acc + (t.quadrant === TaskQuadrant.URGENT_IMPORTANT ? 15 : 8),
          0
        );
      const habitPotential = habits.reduce(
        (acc, h) => acc + ({ 1: 20, 2: 10, 3: 5 }[h.tier] || 10),
        0
      );
      const totalPotential = Math.max(1, habitPotential + 40);

      const scheduledCompleted = dayBlocks.filter((b) => {
        if (!b.relatedId) return false;
        const isHabitDone = dayLogs.some((l) => l.habitId === b.relatedId);
        const isTaskDone = dayTasks.some((t) => t.id === b.relatedId);
        return isHabitDone || isTaskDone;
      }).length;
      const syncScore =
        dayBlocks.length > 0 ? Math.round((scheduledCompleted / dayBlocks.length) * 100) : 0;

      const [y, m, d] = dStr.split('-').map(Number);
      const dateLabel = new Date(y, m - 1, d).toLocaleDateString('en-US', {
        weekday: 'short',
      });

      return {
        date: dateLabel,
        fullDate: dStr,
        points: earnedPoints,
        potential: totalPotential,
        efficiency: Math.min(100, Math.round((earnedPoints / totalPotential) * 100)),
        productiveMinutes: dayLogs.reduce((acc, l) => acc + (l.actualDuration || 0), 0),
        syncScore,
        taskVelocity: dayTasks.length,
      };
    });
  }, [logs, tasks, habits, timeBlocks]);

  const todayStats = useMemo(
    () =>
      derivedStats.find((s) => s.fullDate === todayStr) || {
        points: 0,
        efficiency: 0,
        productiveMinutes: 0,
        syncScore: 0,
      },
    [derivedStats, todayStr]
  );
  const totalXP = useMemo(
    () => derivedStats.reduce((sum, d) => sum + d.points, 0),
    [derivedStats]
  );
  const longestStreak = useMemo(
    () => habits.reduce((max, h) => Math.max(max, h.streak), 0),
    [habits]
  );

  // Strict mutually exclusive separation between Streaks and Active Protocols
  const streakHabits = useMemo(() => habits.filter((h) => isStreakHabit(h)), [habits]);
  const protocolHabits = useMemo(() => habits.filter((h) => !isStreakHabit(h)), [habits]);
  const todayLogByHabitId = useMemo(() => {
    const map = new Map<string, HabitLog>();
    for (const log of logs) {
      if (log.date === todayStr && log.status !== 'recovered') {
        map.set(log.habitId, log);
      }
    }
    return map;
  }, [logs, todayStr]);

  const sortedProtocolHabits = useMemo(() => {
    return [...protocolHabits].sort((a, b) => {
      const aDone = todayLogByHabitId.has(a.id) ? 1 : 0;
      const bDone = todayLogByHabitId.has(b.id) ? 1 : 0;
      return aDone - bDone;
    });
  }, [protocolHabits, todayLogByHabitId]);

  const completedProtocolsToday = useMemo(
    () =>
      protocolHabits.reduce((sum, h) => sum + (todayLogByHabitId.has(h.id) ? 1 : 0), 0),
    [protocolHabits, todayLogByHabitId]
  );
  const remainingProtocolsToday = Math.max(0, protocolHabits.length - completedProtocolsToday);
  const protocolProgressPct =
    protocolHabits.length > 0
      ? Math.round((completedProtocolsToday / protocolHabits.length) * 100)
      : 0;
  const allProtocolsComplete = protocolHabits.length > 0 && remainingProtocolsToday === 0;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#101922] px-4 py-8 sm:px-8">
        <div className="max-w-7xl mx-auto">
          <WorkspaceSkeleton />
        </div>
      </div>
    );
  }

  // Keep email verification gate for signed-in but unverified Firebase accounts
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <Auth
        unverifiedUser={firebaseUser}
        onVerified={handleManualVerified}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  // Show Login / Sign Up first on fresh signed-out sessions until user clicks "Continue without account"
  if (isGuest && !guestSessionActive) {
    return (
      <Auth
        unverifiedUser={null}
        onVerified={handleManualVerified}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onContinueAsGuest={handleContinueAsGuest}
      />
    );
  }

  const displayName = isGuest
    ? 'Guest'
    : profileDisplayName.trim() ||
      firebaseUser.displayName?.trim() ||
      firebaseUser.email?.split('@')[0] ||
      'Member';
  const email = isGuest ? `${guestActionCount} / ${MAX_GUEST_ACTIONS} free actions` : firebaseUser.email || '';
  const avatarInitial = displayName.charAt(0).toUpperCase();

  const authModalBanner =
    authModalReason === 'limit'
      ? "You've used all 5 free guest actions. Create a free account or sign in to keep your progress and continue unlimited tracking."
      : authModalReason === 'ai'
        ? 'Sign in or create a free account to unlock personalized AI briefings and task placement advice.'
        : 'Sign in or create a free account to sync your routines securely across all devices.';

  const navItems: Array<{ id: ActiveTab; icon: typeof LayoutDashboard; label: string }> = [
    { id: 'dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { id: 'matrix', icon: Target, label: 'Priorities' },
    { id: 'schedule', icon: Clock, label: 'Schedule' },
    { id: 'analytics', icon: BarChart3, label: 'Reports' },
  ];

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#FFFFFF] dark:bg-[#182632] border-r border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
      <div className="h-[72px] px-6 flex items-center justify-between border-b border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 bg-[#2C3B4D] dark:bg-[#2C3B4D]/30 border border-[#2C3B4D] dark:border-[#C26B4E]/45 rounded-md flex items-center justify-center text-[#FFFFFF] dark:text-[#C26B4E] shrink-0">
            <Zap size={13} strokeWidth={2} />
          </div>
          <span className="font-serif text-xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
            HabitFlow
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC]"
        >
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-1">
        <p className="px-3 mb-2.5 text-[10px] uppercase tracking-[0.1em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
          Workspace
        </p>
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setIsMobileMenuOpen(false);
              }}
              className={`relative w-full min-h-[42px] flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#2C3B4D]/[0.08] dark:bg-[#2C3B4D]/[0.55] text-[#182632] dark:text-[#F4F1EC] font-medium'
                  : 'text-[#5A6673] dark:text-[#C9C1B1] hover:bg-[#2C3B4D]/[0.05] dark:hover:bg-[#2C3B4D]/40 hover:text-[#182632] dark:hover:text-[#F4F1EC]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="sidebarActiveAccent"
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[#A35139] dark:bg-[#C26B4E]"
                />
              )}
              <item.icon
                size={15}
                className={
                  isActive
                    ? 'text-[#A35139] dark:text-[#C26B4E]'
                    : 'text-[#5A6673] dark:text-[#C9C1B1]'
                }
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] space-y-2.5">
        <button
          type="button"
          onClick={handleToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D]/70 transition-colors"
        >
          <span className="flex items-center gap-2.5">
            {theme === 'dark' ? <Sun size={14} className="text-[#C26B4E]" /> : <Moon size={14} className="text-[#2C3B4D]" />}
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </span>
          <span className="text-[#5A6673] dark:text-[#C9C1B1] font-mono text-[10px]">
            {theme === 'dark' ? 'ON' : 'OFF'}
          </span>
        </button>

        {isGuest ? (
          <>
            <button
              type="button"
              onClick={() => {
                openAuthModal('manual', 'login');
                setIsMobileMenuOpen(false);
              }}
              aria-label="Sign in to save guest progress"
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] hover:border-[#2C3B4D]/40 dark:hover:border-[#C26B4E]/45 text-left transition-colors group"
            >
              <div className="w-8 h-8 rounded-full bg-[#A35139]/12 dark:bg-[#A35139]/25 border border-[#A35139]/35 dark:border-[#C26B4E]/45 text-[#A35139] dark:text-[#C26B4E] text-xs font-semibold flex items-center justify-center shrink-0">
                G
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#182632] dark:text-[#F4F1EC] truncate">
                  Guest Mode
                </div>
                <div className="text-[11px] font-mono text-[#5A6673] dark:text-[#C9C1B1] truncate tabular-nums">
                  {guestActionCount} / {MAX_GUEST_ACTIONS} free actions
                </div>
              </div>
              <ChevronRight
                size={14}
                className="text-[#5A6673] dark:text-[#C9C1B1] group-hover:text-[#A35139] dark:group-hover:text-[#C26B4E] shrink-0 transition-colors"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                openAuthModal('manual', 'login');
                setIsMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors"
            >
              <LogIn size={13} />
              Sign in
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setIsProfileModalOpen(true);
                setIsMobileMenuOpen(false);
              }}
              aria-label="Open profile settings"
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] hover:border-[#2C3B4D]/40 dark:hover:border-[#C26B4E]/45 text-left transition-colors group"
            >
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#A35139]/40 dark:border-[#C26B4E]/45"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#A35139]/12 dark:bg-[#A35139]/25 border border-[#A35139]/35 dark:border-[#C26B4E]/45 text-[#A35139] dark:text-[#C26B4E] text-xs font-semibold flex items-center justify-center shrink-0">
                  {avatarInitial}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#182632] dark:text-[#F4F1EC] truncate">
                  {displayName}
                </div>
                <div className="text-[11px] text-[#5A6673] dark:text-[#C9C1B1] truncate">
                  {email}
                </div>
              </div>
              <ChevronRight
                size={14}
                className="text-[#5A6673] dark:text-[#C9C1B1] group-hover:text-[#A35139] dark:group-hover:text-[#C26B4E] shrink-0 transition-colors"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMobileMenuOpen(false);
                void handleLogout();
              }}
              className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-md text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/[0.06] transition-colors"
            >
              <LogOut size={14} />
              Sign out
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#F6F4EF] dark:bg-[#101922] text-[#182632] dark:text-[#F4F1EC] flex relative">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 w-64 h-screen z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="absolute inset-0 bg-[#101922]/70 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -264 }}
              animate={{ x: 0 }}
              exit={{ x: -264 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-64 max-w-[85vw] h-full"
            >
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Canvas */}
      <div className="flex-1 min-w-0 flex flex-col lg:pl-64">
        {/* Compact Mobile Header */}
        <header className="lg:hidden sticky top-0 z-20 h-14 px-3.5 flex items-center justify-between bg-[#FFFFFF] dark:bg-[#182632] border-b border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center -ml-1.5 rounded-md text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D]"
          >
            <Menu size={19} />
          </button>
          <span className="font-serif text-lg font-medium tracking-tight">HabitFlow</span>
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label="Toggle color theme"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center -mr-1.5 rounded-md text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D]"
          >
            {theme === 'dark' ? <Sun size={16} className="text-[#C26B4E]" /> : <Moon size={16} className="text-[#2C3B4D]" />}
          </button>
        </header>

        <main className="flex-1 px-3.5 sm:px-8 lg:px-12 py-5 sm:py-8 lg:py-10 max-w-[1220px] w-full min-w-0 mx-auto">
          {isGuest && (
            <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 sm:px-4 py-3 rounded-xl bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)]">
              <div className="flex items-start sm:items-center gap-2.5 text-xs text-[#182632] dark:text-[#F4F1EC] leading-relaxed">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#A35139] dark:bg-[#C26B4E] shrink-0 mt-1.5 sm:mt-0"
                  aria-hidden="true"
                />
                <span>
                  Guest mode — progress is saved only in this browser. Sign in to sync securely across devices.
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto">
                <span className="text-[11px] font-mono tabular-nums text-[#5A6673] dark:text-[#C9C1B1] whitespace-nowrap">
                  {guestActionCount} / {MAX_GUEST_ACTIONS} free guest actions used
                </span>
                <button
                  type="button"
                  onClick={() => openAuthModal('manual', 'login')}
                  className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors whitespace-nowrap"
                >
                  Sign in
                </button>
              </div>
            </div>
          )}

          {!isGuest && syncError && (
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-500/[0.08] border border-rose-500/30">
              <div className="flex items-start sm:items-center gap-2.5 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                <AlertTriangle size={14} className="shrink-0 mt-0.5 sm:mt-0" />
                <span>{syncError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => {
                    if (auth?.currentUser) void hydrateWorkspace(auth.currentUser);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors whitespace-nowrap"
                >
                  <RefreshCw size={12} />
                  Retry sync
                </button>
              </div>
            </div>
          )}

          {/* Editorial Page Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 mb-6 sm:mb-10">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.1em] font-medium text-[#A35139] dark:text-[#C26B4E] mb-1.5">
                {TAB_LABELS[activeTab].kicker}
                <span className="mx-2 text-[#5A6673]/40 dark:text-[#C9C1B1]/40">·</span>
                <span className="text-[#5A6673] dark:text-[#C9C1B1] font-mono">
                  {selectedScheduleDate}
                </span>
              </p>
              <h1 className="font-serif text-3xl sm:text-[42px] leading-[1.08] font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
                {TAB_LABELS[activeTab].title}
              </h1>
              <p className="text-sm text-[#5A6673] dark:text-[#C9C1B1] mt-1.5 sm:mt-2">
                {TAB_LABELS[activeTab].subtitle}
              </p>
            </div>

            <div className="flex items-center justify-between sm:justify-start gap-5 sm:gap-7 bg-[#FFFFFF] dark:bg-[#182632] px-4 sm:px-5 py-3.5 sm:py-4 rounded-2xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] w-full sm:w-fit shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] text-[#5A6673] dark:text-[#C9C1B1]">
                  Effectiveness
                </div>
                <div className="text-xl sm:text-2xl font-semibold tracking-tight text-[#182632] dark:text-[#F4F1EC] font-mono tabular-nums mt-0.5">
                  {todayStats.efficiency}%
                </div>
              </div>
              <div className="h-9 w-px bg-[#E3DDD3] dark:bg-[rgba(201,193,177,0.14)]" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.08em] text-[#5A6673] dark:text-[#C9C1B1]">
                  Schedule Sync
                </div>
                <div className="text-xl sm:text-2xl font-semibold tracking-tight text-[#A35139] dark:text-[#C26B4E] font-mono tabular-nums mt-0.5">
                  {todayStats.syncScore}%
                </div>
              </div>
            </div>
          </div>

          {workspaceLoading ? (
            <WorkspaceSkeleton />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'dashboard' && (
                  <div className="space-y-6 sm:space-y-8 w-full min-w-0">
                    {/* Top Split: Core Metrics + AI Intelligence Card */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                      <section className="lg:col-span-2 bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 lg:p-6 flex flex-col justify-between min-w-0 shadow-[0_1px_2px_rgba(16,25,34,0.04)] dark:shadow-none">
                        <div className="pb-4 border-b border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)]">
                          <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
                            Daily Telemetry
                          </p>
                          <h2 className="font-serif text-xl sm:text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-1">
                            Core Metrics
                          </h2>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mt-4 sm:mt-5">
                          <div className="p-4 sm:p-5 rounded-xl bg-[#F6F4EF] dark:bg-[#2C3B4D] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] min-w-0 transition-all duration-150 hover:border-[#2C3B4D]/35 dark:hover:border-[rgba(201,193,177,0.32)] hover:-translate-y-[1px]">
                            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5A6673] dark:text-[#C9C1B1]">
                              Focus Minutes
                            </div>
                            <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#182632] dark:text-[#F4F1EC] font-mono tabular-nums mt-1.5 sm:mt-2">
                              {todayStats.productiveMinutes}m
                            </div>
                          </div>
                          <div className="p-4 sm:p-5 rounded-xl bg-[#F6F4EF] dark:bg-[#2C3B4D] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] min-w-0 transition-all duration-150 hover:border-[#A35139]/40 dark:hover:border-[#C26B4E]/45 hover:-translate-y-[1px]">
                            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5A6673] dark:text-[#C9C1B1]">
                              Today's XP
                            </div>
                            <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#A35139] dark:text-[#E09073] font-mono tabular-nums mt-1.5 sm:mt-2">
                              {todayStats.points}
                            </div>
                          </div>
                          <div className="p-4 sm:p-5 rounded-xl bg-[#F6F4EF] dark:bg-[#2C3B4D] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] min-w-0 sm:col-span-2 lg:col-span-1 transition-all duration-150 hover:border-[#2C3B4D]/35 dark:hover:border-[rgba(201,193,177,0.32)] hover:-translate-y-[1px]">
                            <div className="text-[11px] uppercase tracking-[0.08em] text-[#5A6673] dark:text-[#C9C1B1]">
                              14-Day Total
                            </div>
                            <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#182632] dark:text-[#F4F1EC] font-mono tabular-nums mt-1.5 sm:mt-2">
                              {totalXP}
                            </div>
                          </div>
                        </div>
                      </section>

                      {/* AI Intelligence / Concierge Briefing Card */}
                      <section className="relative bg-[#121D27] border border-[rgba(201,193,177,0.16)] rounded-2xl p-4 sm:p-5 lg:p-6 text-[#F4F1EC] flex flex-col justify-between overflow-hidden min-w-0">
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#C26B4E]/65 to-transparent" />
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-5">
                            <span className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.09em] font-medium text-[#C26B4E]">
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#C26B4E]"
                                aria-hidden="true"
                              />
                              AI Intelligence
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isGuest || !verifiedUid) {
                                  openAuthModal('ai', 'login');
                                  return;
                                }
                                void fetchMotivation(
                                  habits.map((h) => h.name),
                                  longestStreak,
                                  { uid: verifiedUid, forceRefresh: true }
                                );
                              }}
                              disabled={motivationLoading}
                              aria-label={isGuest ? 'Sign in to refresh AI briefing' : 'Refresh daily briefing'}
                              className="p-1.5 rounded-md text-[#C9C1B1] hover:text-[#C26B4E] hover:bg-[#2C3B4D] transition-colors disabled:opacity-50"
                            >
                              <RefreshCw
                                size={13}
                                className={motivationLoading ? 'animate-spin' : ''}
                              />
                            </button>
                          </div>
                          <blockquote className="font-serif italic text-[20px] leading-[1.48] text-[#F4F1EC]">
                            “{isGuest ? GUEST_STATIC_QUOTE : motivation}”
                          </blockquote>
                          {isGuest && (
                            <p className="mt-3 text-[11px] text-[#C9C1B1]/85">
                              <button
                                type="button"
                                onClick={() => openAuthModal('ai', 'login')}
                                className="text-[#C26B4E] hover:underline font-medium"
                              >
                                Sign in
                              </button>{' '}
                              to unlock personalized daily AI briefings.
                            </p>
                          )}
                        </div>

                        <div className="mt-7 pt-4 border-t border-[rgba(201,193,177,0.14)] flex items-center justify-between text-[11px] uppercase tracking-[0.08em] text-[#C9C1B1] tabular-nums">
                          <span className="inline-flex items-center gap-2">
                            <Trophy size={13} className="text-[#C26B4E] shrink-0" />
                            Peak Streak
                          </span>
                          <span className="font-mono text-[#C26B4E]">
                            {longestStreak} days
                          </span>
                        </div>
                      </section>
                    </div>

                    {/* Consistency Heatmap */}
                    <ConsistencyHeatmap logs={logs} totalHabits={habits.length} />

                    {/* Dedicated Streaks Module (strictly type === 'streak') */}
                    <StreaksSection
                      streakHabits={streakHabits}
                      logs={logs}
                      todayStr={todayStr}
                      yesterdayStr={yesterdayStr}
                      recoveryTokensRemaining={recoveryTokensRemaining}
                      busyKeys={busyKeys}
                      onCheckIn={(habitId) => handleToggleHabit(habitId)}
                      onRecoverStreak={handleRecoverStreak}
                      onEdit={(habit) => {
                        setHabitFormError(null);
                        setProtocolKind(isStreakHabit(habit) ? 'streak' : 'instant');
                        setEditingHabit(habit);
                        setIsHabitModalOpen(true);
                      }}
                      onDelete={(id, label) => setPendingDelete({ id, label, type: 'habit' })}
                      onAddStreak={() => {
                        setHabitFormError(null);
                        setProtocolKind('streak');
                        setEditingHabit(null);
                        setIsHabitModalOpen(true);
                      }}
                    />

                    {/* Active Protocols (strictly timed protocols, non-streak) */}
                    <section>
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-4">
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
                            Timed Daily Focus
                          </p>
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
                            <h2 className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
                              Active Protocols
                            </h2>
                            {protocolHabits.length > 0 && (
                              <span
                                className={`text-xs font-mono tabular-nums ${
                                  allProtocolsComplete
                                    ? 'text-[#A35139] dark:text-[#C26B4E] font-medium'
                                    : 'text-[#5A6673] dark:text-[#C9C1B1]'
                                }`}
                              >
                                {allProtocolsComplete
                                  ? `${completedProtocolsToday} / ${protocolHabits.length} completed`
                                  : `${remainingProtocolsToday} left to complete · ${completedProtocolsToday} / ${protocolHabits.length}`}
                              </span>
                            )}
                          </div>
                          {protocolHabits.length > 0 && (
                            <div className="mt-3 max-w-xs h-1.5 w-full rounded-full bg-[#E9E4DA] dark:bg-[#121D27] border border-[#E3DDD3]/70 dark:border-[rgba(201,193,177,0.10)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#A35139] dark:bg-[#C26B4E] transition-all duration-300"
                                style={{ width: `${protocolProgressPct}%` }}
                              />
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setHabitFormError(null);
                            setProtocolKind('instant');
                            setEditingHabit(null);
                            setIsHabitModalOpen(true);
                          }}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#2C3B4D] hover:bg-[#3B4F66] border border-[#2C3B4D] dark:bg-transparent dark:border-[#C26B4E]/60 text-[#FFFFFF] dark:text-[#C26B4E] dark:hover:bg-[#A35139] dark:hover:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C26B4E]/60"
                        >
                          <Plus size={13} />
                          Add Protocol
                        </button>
                      </div>

                      {allProtocolsComplete && (
                        <div className="mb-4 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#A35139]/[0.08] dark:bg-[#A35139]/14 border border-[#A35139]/25 dark:border-[#C26B4E]/35 text-xs text-[#182632] dark:text-[#F4F1EC]">
                          <Check size={14} strokeWidth={2.5} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
                          <span className="font-medium">All timed protocols complete for today.</span>
                          <span className="ml-auto font-mono text-[11px] text-[#A35139] dark:text-[#C26B4E] tabular-nums">
                            100%
                          </span>
                        </div>
                      )}

                      {protocolHabits.length === 0 ? (
                        <div className="bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] rounded-2xl p-6 sm:p-10 text-center">
                          <p className="font-serif text-xl text-[#182632] dark:text-[#F4F1EC] mb-2">
                            Your ledger is clear
                          </p>
                          <p className="text-sm text-[#5A6673] dark:text-[#C9C1B1] mb-6">
                            Establish your first timed protocol to begin tracking daily focus cadence.
                          </p>
                          <div className="flex items-center justify-center gap-3 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setHabitFormError(null);
                                setProtocolKind('instant');
                                setEditingHabit(null);
                                setIsHabitModalOpen(true);
                              }}
                              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 rounded-xl bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-all duration-150 active:scale-[0.98]"
                            >
                              <Plus size={13} />
                              Create Protocol
                            </button>
                            <button
                              type="button"
                              disabled={busyKeys.has('seed_samples')}
                              onClick={handleLoadSampleData}
                              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 rounded-xl border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-medium transition-all duration-150 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              {busyKeys.has('seed_samples') ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Sparkles size={13} />
                              )}
                              {busyKeys.has('seed_samples') ? 'Restoring...' : 'Restore Sample Data'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                          {sortedProtocolHabits.map((h) => {
                            const todayLog = todayLogByHabitId.get(h.id);
                            return (
                              <HabitCard
                                key={h.id}
                                habit={h}
                                isCompletedToday={Boolean(todayLog)}
                                actualDurationToday={todayLog?.actualDuration}
                                earnedPointsToday={todayLog?.earnedPoints}
                                penaltyReason={todayLog?.penaltyReason}
                                isBusy={busyKeys.has(`habit_toggle_${h.id}`)}
                                onToggle={handleToggleHabit}
                                onDelete={(id) =>
                                  setPendingDelete({ id, label: h.name, type: 'habit' })
                                }
                                onEdit={(habit) => {
                                  setHabitFormError(null);
                                  setProtocolKind(isStreakHabit(habit) ? 'streak' : 'instant');
                                  setEditingHabit(habit);
                                  setIsHabitModalOpen(true);
                                }}
                              />
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {activeTab === 'matrix' && (
                  <EisenhowerMatrix
                    tasks={tasks}
                    onAddTask={handleAddTask}
                    onToggleTask={handleToggleTask}
                    onDeleteTask={(id) => {
                      const found = tasks.find((t) => t.id === id);
                      setPendingDelete({
                        id,
                        label: found?.title || 'Task',
                        type: 'task',
                      });
                    }}
                    onOpenWizard={() => {
                      setWizardAdvice(null);
                      setIsTaskWizardOpen(true);
                    }}
                    onLoadSamples={handleLoadSampleData}
                    isSeedingSamples={busyKeys.has('seed_samples')}
                    busyKeys={busyKeys}
                  />
                )}

                {activeTab === 'schedule' && (
                  <TimeBlocker
                    blocks={timeBlocks}
                    selectedDate={selectedScheduleDate}
                    onDateChange={setSelectedScheduleDate}
                    onAddBlock={(pId) => {
                      setEditingBlock(null);
                      setSelectedParentBlockId(pId);
                      setIsScheduleModalOpen(true);
                    }}
                    onEditBlock={(b) => {
                      setEditingBlock(b);
                      setSelectedParentBlockId(b.parentId);
                      setIsScheduleModalOpen(true);
                    }}
                    onDeleteBlock={(id) => {
                      const found = timeBlocks.find((b) => b.id === id);
                      setPendingDelete({
                        id,
                        label: found?.title || 'Session',
                        type: 'block',
                      });
                    }}
                    onLogBlock={handleLogTimeBlock}
                    todayStr={todayStr}
                    habits={habits}
                    tasks={tasks}
                    logs={logs}
                    onLoadSamples={handleLoadSampleData}
                    isSeedingSamples={busyKeys.has('seed_samples')}
                  />
                )}

                {activeTab === 'analytics' && <Analytics stats={derivedStats} theme={theme} />}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Confirm Delete Modal */}
      <AnimatePresence>
        {pendingDelete && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPendingDelete(null)}
              className="absolute inset-0 bg-[#101922]/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="relative w-[calc(100%-1.5rem)] max-w-sm max-h-[90dvh] overflow-y-auto bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-2xl p-5 sm:p-7 text-center"
            >
              <div className="w-10 h-10 bg-rose-500/10 border border-rose-500/20 text-rose-500 rounded-xl flex items-center justify-center mx-auto mb-4">
                <AlertTriangle size={18} />
              </div>
              <h3 className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
                Remove {pendingDelete.type}?
              </h3>
              <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] mt-2 mb-6 leading-relaxed">
                “{pendingDelete.label}” will be permanently removed from your ledger.
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="flex-1 py-2.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-transparent hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyKeys.has('confirm_delete')}
                  onClick={handleConfirmDelete}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {busyKeys.has('confirm_delete') && <Loader2 size={12} className="animate-spin" />}
                  {busyKeys.has('confirm_delete') ? 'Removing...' : 'Remove'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Unified Add / Edit Habit Modal (Instant/Streak & Time-Based Protocol + Schedule Sync) */}
      <HabitModal
        isOpen={isHabitModalOpen}
        onClose={() => {
          setIsHabitModalOpen(false);
          setEditingHabit(null);
          setHabitFormError(null);
        }}
        editingHabit={editingHabit}
        initialKind={protocolKind}
        habits={habits}
        timeBlocks={timeBlocks}
        scheduleDate={selectedScheduleDate}
        isSaving={busyKeys.has('save_habit')}
        onConflictNotify={handleHabitConflictNotify}
        onSave={handleSaveUnifiedHabit}
      />

      {/* Schedule Block Modal (Link-First Auto-Fill & Recurring Daily Routines) */}
      <ScheduleBlockModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        editingBlock={editingBlock}
        habits={habits}
        tasks={tasks}
        timeBlocks={timeBlocks}
        scheduleDate={selectedScheduleDate}
        selectedParentBlockId={selectedParentBlockId}
        isSaving={busyKeys.has('save_block')}
        onSave={handleSaveTimeBlock}
      />

      {/* Decision Hub Modal */}
      <AnimatePresence>
        {isTaskWizardOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTaskWizardOpen(false)}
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
                    Focus Triage
                  </p>
                  <h3 className="font-serif text-2xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-0.5 flex items-center gap-2">
                    <Wand2 size={17} className="text-[#A35139] dark:text-[#C26B4E]" />
                    Decision Hub
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTaskWizardOpen(false)}
                  aria-label="Close modal"
                  className="p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5">
                    Task description
                  </label>
                  <input
                    value={wizardTask.title}
                    onChange={(e) => setWizardTask({ ...wizardTask, title: e.target.value })}
                    placeholder="Draft quarterly strategy memo..."
                    maxLength={160}
                    className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] px-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setWizardTask({ ...wizardTask, urgent: !wizardTask.urgent })}
                    className={`py-2.5 rounded-lg border text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors ${
                      wizardTask.urgent
                        ? 'bg-[#2C3B4D] dark:bg-[#2C3B4D] border-[#2C3B4D] dark:border-[#3B4F66] text-[#FFFFFF] dark:text-[#F4F1EC]'
                        : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] text-[#5A6673] dark:text-[#C9C1B1]'
                    }`}
                  >
                    Urgent
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setWizardTask({ ...wizardTask, important: !wizardTask.important })
                    }
                    className={`py-2.5 rounded-lg border text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors ${
                      wizardTask.important
                        ? 'bg-[#2C3B4D] dark:bg-[#2C3B4D] border-[#2C3B4D] dark:border-[#3B4F66] text-[#FFFFFF] dark:text-[#F4F1EC]'
                        : 'bg-[#F6F4EF] dark:bg-[#121D27] border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] text-[#5A6673] dark:text-[#C9C1B1]'
                    }`}
                  >
                    Important
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleRequestTaskAdvice}
                  disabled={wizardAdviceLoading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-[#A35139]/45 dark:border-[#C26B4E]/45 hover:bg-[#A35139]/10 dark:hover:bg-[#C26B4E]/10 text-[11px] uppercase tracking-[0.07em] font-medium text-[#A35139] dark:text-[#C26B4E] transition-colors disabled:opacity-60"
                >
                  {wizardAdviceLoading ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#A35139] dark:bg-[#C26B4E]" aria-hidden="true" />
                  )}
                  Consult AI Placement
                </button>

                {wizardAdvice && (
                  <div className="p-4 rounded-lg bg-[#121D27] border border-[rgba(201,193,177,0.14)] font-serif italic text-[16px] text-[#F4F1EC] leading-relaxed">
                    “{wizardAdvice}”
                  </div>
                )}

                <button
                  type="button"
                  disabled={busyKeys.has('add_task')}
                  onClick={() => {
                    const trimmed = wizardTask.title.trim();
                    if (!trimmed) return;
                    let quad = TaskQuadrant.NOT_URGENT_NOT_IMPORTANT;
                    if (wizardTask.urgent && wizardTask.important)
                      quad = TaskQuadrant.URGENT_IMPORTANT;
                    else if (!wizardTask.urgent && wizardTask.important)
                      quad = TaskQuadrant.NOT_URGENT_IMPORTANT;
                    else if (wizardTask.urgent && !wizardTask.important)
                      quad = TaskQuadrant.URGENT_NOT_IMPORTANT;

                    const added = handleAddTask(trimmed, quad);
                    if (added) {
                      setWizardTask({ title: '', urgent: false, important: false });
                      setWizardAdvice(null);
                      setIsTaskWizardOpen(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.08em] font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {busyKeys.has('add_task') && <Loader2 size={13} className="animate-spin" />}
                  {busyKeys.has('add_task') ? 'Adding...' : 'Add to priority grid'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {!isGuest && firebaseUser && (
        <ProfileModal
          isOpen={isProfileModalOpen}
          onClose={() => setIsProfileModalOpen(false)}
          displayName={displayName}
          email={email}
          photoURL={firebaseUser.photoURL}
          emailVerified={firebaseUser.emailVerified}
          memberSince={firebaseUser.metadata.creationTime}
          authProviders={firebaseUser.providerData.map((p) => p.providerId)}
          counts={{
            habits: habits.length,
            logs: logs.length,
            tasks: tasks.length,
            timeBlocks: timeBlocks.length,
          }}
          duplicateCount={duplicateCount}
          isSavingProfile={busyKeys.has('update_profile')}
          isImportingData={isImportingData}
          isCleaningDuplicates={isCleaningDuplicates}
          isResettingWorkspace={isResettingWorkspace}
          isDeletingAccount={isDeletingAccount}
          onUpdateDisplayName={handleUpdateDisplayName}
          onExportData={handleExportData}
          onImportData={handleImportData}
          onRemoveDuplicates={handleRemoveDuplicates}
          onOpenTemplates={() => {
            setIsProfileModalOpen(false);
            setOnboardingMode('templates');
            setIsOnboardingOpen(true);
          }}
          onResetWorkspace={handleResetWorkspace}
          onDeleteAccount={handleDeleteAccount}
          onSignOut={() => {
            setIsProfileModalOpen(false);
            void handleLogout();
          }}
        />
      )}

      {/* Optional New-User Goal Setup & Templates Picker */}
      <GoalOnboardingModal
        isOpen={isOnboardingOpen}
        mode={onboardingMode}
        isApplying={isApplyingTemplates}
        onSkip={handleSkipOnboarding}
        onClose={() => setIsOnboardingOpen(false)}
        onApply={handleApplyTemplates}
      />

      {/* Guest Mode Sign In / Create Account Modal */}
      <AnimatePresence>
        {isAuthModalOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute inset-0 bg-[#101922]/75 backdrop-blur-xs"
            />
            <Auth
              key={`${authModalReason}_${authModalInitialMode}`}
              embedded
              unverifiedUser={null}
              initialMode={authModalInitialMode}
              customBanner={authModalBanner}
              onClose={() => setIsAuthModalOpen(false)}
              onVerified={handleManualVerified}
              theme={theme}
              onToggleTheme={handleToggleTheme}
            />
          </div>
        )}
      </AnimatePresence>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

const App: React.FC = () => (
  <ErrorBoundary>
    <HabitFlowApp />
  </ErrorBoundary>
);

export default App;
