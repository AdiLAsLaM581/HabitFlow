import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  CheckCircle2,
  Calendar,
  Download,
  Upload,
  LogOut,
  Loader2,
  User as UserIcon,
  ShieldCheck,
  Database,
  Save,
  Sparkles,
  RotateCcw,
  Trash2,
  AlertTriangle,
  CopyCheck,
} from 'lucide-react';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  displayName: string;
  email: string;
  photoURL?: string | null;
  emailVerified: boolean;
  memberSince?: string | null;
  authProviders?: string[];
  counts: {
    habits: number;
    logs: number;
    tasks: number;
    timeBlocks: number;
  };
  duplicateCount?: number;
  isSavingProfile: boolean;
  isImportingData?: boolean;
  isCleaningDuplicates?: boolean;
  isResettingWorkspace?: boolean;
  isDeletingAccount?: boolean;
  onUpdateDisplayName: (nextName: string) => Promise<boolean>;
  onExportData: () => void;
  onImportData: (file: File) => Promise<void>;
  onRemoveDuplicates?: () => Promise<void>;
  onOpenTemplates?: () => void;
  onResetWorkspace: () => Promise<void>;
  onDeleteAccount: (reauthPassword?: string) => Promise<{
    ok: boolean;
    needsReauth?: boolean;
    reauthProvider?: 'password' | 'google';
    error?: string;
  }>;
  onSignOut: () => void;
}

const formatMemberSince = (raw?: string | null): string => {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
};

const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  displayName,
  email,
  photoURL,
  emailVerified,
  memberSince,
  authProviders = [],
  counts,
  duplicateCount = 0,
  isSavingProfile,
  isImportingData = false,
  isCleaningDuplicates = false,
  isResettingWorkspace = false,
  isDeletingAccount = false,
  onUpdateDisplayName,
  onExportData,
  onImportData,
  onRemoveDuplicates,
  onOpenTemplates,
  onResetWorkspace,
  onDeleteAccount,
  onSignOut,
}) => {
  const [draftName, setDraftName] = useState(displayName);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<'none' | 'reset' | 'delete'>('none');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [reauthNeeded, setReauthNeeded] = useState<'none' | 'password' | 'google'>('none');
  const [reauthPassword, setReauthPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftName(displayName);
      setValidationError(null);
      setConfirmMode('none');
      setDeleteConfirmText('');
      setReauthNeeded('none');
      setReauthPassword('');
      setDeleteError(null);
    }
  }, [isOpen, displayName]);

  const avatarInitial = (displayName || email || 'M').trim().charAt(0).toUpperCase();
  const trimmedDraft = draftName.trim();
  const isUnchanged = trimmedDraft === displayName.trim();
  const isBusy =
    isSavingProfile ||
    isImportingData ||
    isCleaningDuplicates ||
    isResettingWorkspace ||
    isDeletingAccount;

  const hasPasswordProvider = authProviders.includes('password');
  const canSubmitDelete =
    deleteConfirmText === 'DELETE' &&
    !isDeletingAccount &&
    (reauthNeeded !== 'password' || reauthPassword.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProfile) return;
    if (trimmedDraft.length < 1) {
      setValidationError('Display name cannot be empty.');
      return;
    }
    if (trimmedDraft.length > 80) {
      setValidationError('Display name must be 80 characters or fewer.');
      return;
    }
    setValidationError(null);
    if (isUnchanged) return;
    await onUpdateDisplayName(trimmedDraft);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportData(file);
  };

  const handleConfirmReset = async () => {
    if (isResettingWorkspace) return;
    await onResetWorkspace();
    setConfirmMode('none');
  };

  const handleConfirmDelete = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSubmitDelete) return;
    setDeleteError(null);
    const result = await onDeleteAccount(
      reauthNeeded === 'password' ? reauthPassword : undefined
    );
    if (!result.ok) {
      if (result.needsReauth) {
        setReauthNeeded(
          result.reauthProvider ?? (hasPasswordProvider ? 'password' : 'google')
        );
      }
      setDeleteError(result.error ?? 'Could not delete account. Please try again.');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={isBusy ? undefined : onClose}
            className="absolute inset-0 bg-[#101922]/70 backdrop-blur-xs"
          />
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-[calc(100%-1.5rem)] max-w-lg max-h-[90dvh] overflow-y-auto bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-2xl p-5 sm:p-8"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)]">
              <div>
                <p className="text-[11px] uppercase tracking-[0.09em] font-medium text-[#A35139] dark:text-[#C26B4E]">
                  Account
                </p>
                <h2
                  id="profile-modal-title"
                  className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC] mt-0.5"
                >
                  Profile
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isBusy}
                aria-label="Close profile modal"
                className="p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D]/60 transition-colors disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            {confirmMode === 'reset' ? (
              <div className="mt-6 space-y-5">
                <div className="rounded-xl bg-[#A35139]/[0.07] dark:bg-[#A35139]/15 border border-[#A35139]/30 dark:border-[#C26B4E]/40 p-5">
                  <div className="flex items-start gap-3">
                    <AlertTriangle size={18} className="text-[#A35139] dark:text-[#C26B4E] shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-serif text-xl font-medium text-[#182632] dark:text-[#F4F1EC]">
                        Start Fresh (Reset Workspace)?
                      </h3>
                      <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] leading-relaxed mt-1.5">
                        This permanently clears your {counts.habits} protocols & streaks,{' '}
                        {counts.logs} logs, {counts.tasks} priorities, and {counts.timeBlocks}{' '}
                        scheduled sessions. Your login account stays intact so you can begin cleanly.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#A35139]/20 dark:border-[#C26B4E]/25">
                    <button
                      type="button"
                      onClick={onExportData}
                      disabled={isResettingWorkspace}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.22)] bg-[#FFFFFF] dark:bg-[#121D27] text-[#182632] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 transition-colors"
                    >
                      <Download size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                      Download JSON Backup First
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isResettingWorkspace}
                    onClick={() => setConfirmMode('none')}
                    className="px-4 py-2.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isResettingWorkspace}
                    onClick={handleConfirmReset}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#A35139] hover:bg-[#C26B4E] text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-60"
                  >
                    {isResettingWorkspace ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RotateCcw size={13} />
                    )}
                    {isResettingWorkspace ? 'Resetting...' : 'Reset Workspace'}
                  </button>
                </div>
              </div>
            ) : confirmMode === 'delete' ? (
              <form onSubmit={handleConfirmDelete} className="mt-6 space-y-5">
                <div className="rounded-xl bg-rose-500/[0.06] dark:bg-rose-500/12 border border-rose-500/30 p-5">
                  <div className="flex items-start gap-3">
                    <AlertTriangle size={18} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-serif text-xl font-medium text-[#182632] dark:text-[#F4F1EC]">
                        Permanently Delete Account?
                      </h3>
                      <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] leading-relaxed mt-1.5">
                        This action cannot be undone. All of your cloud data (protocols, streaks,
                        logs, priorities, sessions, and profile) and your login account will be
                        permanently erased.
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="delete-account-confirm"
                    className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                  >
                    Type <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">DELETE</span> to confirm
                  </label>
                  <input
                    id="delete-account-confirm"
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => {
                      setDeleteConfirmText(e.target.value);
                      if (deleteError) setDeleteError(null);
                    }}
                    placeholder="DELETE"
                    autoComplete="off"
                    className="w-full rounded-lg border border-rose-500/35 bg-[#F6F4EF] dark:bg-[#101922] px-3.5 py-2.5 text-sm font-mono text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-rose-500"
                  />
                </div>

                {reauthNeeded === 'password' && (
                  <div>
                    <label
                      htmlFor="delete-account-password"
                      className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                    >
                      Confirm your password to continue
                    </label>
                    <input
                      id="delete-account-password"
                      type="password"
                      value={reauthPassword}
                      onChange={(e) => {
                        setReauthPassword(e.target.value);
                        if (deleteError) setDeleteError(null);
                      }}
                      placeholder="Current password"
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.18)] bg-[#F6F4EF] dark:bg-[#101922] px-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] outline-none focus:border-rose-500"
                    />
                  </div>
                )}

                {reauthNeeded === 'google' && (
                  <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] leading-relaxed">
                    Click <strong>Re-authenticate & Delete</strong> below to confirm your Google
                    sign-in before permanently removing your account.
                  </p>
                )}

                {deleteError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
                    {deleteError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isDeletingAccount}
                    onClick={() => {
                      setConfirmMode('none');
                      setDeleteConfirmText('');
                      setReauthNeeded('none');
                      setReauthPassword('');
                      setDeleteError(null);
                    }}
                    className="px-4 py-2.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.16)] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!canSubmitDelete}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {isDeletingAccount ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                    {isDeletingAccount
                      ? 'Deleting...'
                      : reauthNeeded === 'google'
                        ? 'Re-authenticate & Delete'
                        : 'Delete Permanently'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-6 mt-6">
                {/* Account Details */}
                <section className="rounded-xl bg-[#F6F4EF] dark:bg-[#121D27] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] p-5">
                  <div className="flex items-center gap-4">
                    {photoURL ? (
                      <img
                        src={photoURL}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-full object-cover shrink-0 border border-[#A35139]/40 dark:border-[#C26B4E]/45"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-[#A35139]/12 dark:bg-[#A35139]/25 border border-[#A35139]/35 dark:border-[#C26B4E]/45 text-[#A35139] dark:text-[#C26B4E] text-lg font-serif font-semibold flex items-center justify-center shrink-0">
                        {avatarInitial}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#182632] dark:text-[#F4F1EC] truncate">
                          {displayName}
                        </h3>
                        {emailVerified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2C3B4D]/[0.08] dark:bg-[#2C3B4D]/70 border border-[#2C3B4D]/20 dark:border-[#C26B4E]/35 text-[10px] uppercase tracking-[0.06em] font-semibold text-[#2C3B4D] dark:text-[#E09073]">
                            <CheckCircle2 size={10} />
                            Verified
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] truncate mt-0.5">
                        {email}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.12)]">
                    <div className="flex items-center gap-2.5 text-xs text-[#5A6673] dark:text-[#C9C1B1]">
                      <ShieldCheck size={14} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
                      <span>
                        Status:{' '}
                        <strong className="font-medium text-[#182632] dark:text-[#F4F1EC]">
                          {emailVerified ? 'Email Verified' : 'Unverified'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs text-[#5A6673] dark:text-[#C9C1B1]">
                      <Calendar size={14} className="text-[#A35139] dark:text-[#C26B4E] shrink-0" />
                      <span>
                        Member since:{' '}
                        <strong className="font-mono font-medium text-[#182632] dark:text-[#F4F1EC] tabular-nums">
                          {formatMemberSince(memberSince)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </section>

                {/* Edit Profile */}
                <section>
                  <div className="flex items-center gap-2 mb-3">
                    <UserIcon size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                    <h3 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[#5A6673] dark:text-[#C9C1B1]">
                      Edit Profile
                    </h3>
                  </div>
                  <form onSubmit={handleSubmit} className="space-y-3">
                    <div>
                      <label
                        htmlFor="profile-display-name"
                        className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5"
                      >
                        Display Name
                      </label>
                      <input
                        id="profile-display-name"
                        type="text"
                        value={draftName}
                        onChange={(e) => {
                          setDraftName(e.target.value);
                          if (validationError) setValidationError(null);
                        }}
                        maxLength={80}
                        placeholder="Your name"
                        className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] px-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] placeholder:text-[#5A6673]/70 dark:placeholder:text-[#C9C1B1]/60 outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E] transition-colors"
                      />
                      {validationError && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">
                          {validationError}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSavingProfile || isUnchanged || trimmedDraft.length === 0}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isSavingProfile ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Save size={13} />
                        )}
                        {isSavingProfile ? 'Saving...' : 'Save Name'}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Danger Zone & Data */}
                <section className="pt-5 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Database size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                      <h3 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-[#5A6673] dark:text-[#C9C1B1]">
                        Danger Zone & Data
                      </h3>
                    </div>
                    {onOpenTemplates && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenTemplates();
                        }}
                        className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.07em] font-semibold text-[#A35139] dark:text-[#C26B4E] hover:underline"
                      >
                        <Sparkles size={11} />
                        Setup Templates
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1] leading-relaxed">
                    Current snapshot: {counts.habits} protocols, {counts.logs} logs, {counts.tasks}{' '}
                    priorities, {counts.timeBlocks} sessions.
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={onExportData}
                      disabled={isBusy}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#F6F4EF] dark:bg-[#121D27] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 text-[#182632] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-50"
                    >
                      <Download size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                      Export My Data (JSON)
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isBusy}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.20)] bg-[#F6F4EF] dark:bg-[#121D27] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 text-[#182632] dark:text-[#F4F1EC] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-50"
                    >
                      {isImportingData ? (
                        <Loader2 size={13} className="animate-spin text-[#A35139] dark:text-[#C26B4E]" />
                      ) : (
                        <Upload size={13} className="text-[#A35139] dark:text-[#C26B4E]" />
                      )}
                      {isImportingData ? 'Importing...' : 'Import / Recover Data'}
                    </button>
                  </div>

                  {onRemoveDuplicates && duplicateCount > 0 && (
                    <button
                      type="button"
                      onClick={onRemoveDuplicates}
                      disabled={isBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#A35139]/35 dark:border-[#C26B4E]/40 bg-[#A35139]/[0.06] dark:bg-[#A35139]/12 hover:bg-[#A35139]/[0.12] text-[#A35139] dark:text-[#E09073] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-50"
                    >
                      {isCleaningDuplicates ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <CopyCheck size={13} />
                      )}
                      Remove {duplicateCount} Duplicate {duplicateCount === 1 ? 'Item' : 'Items'}
                    </button>
                  )}

                  <div className="pt-3 border-t border-rose-500/20 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmMode('reset')}
                      disabled={isBusy}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#A35139]/35 dark:border-[#C26B4E]/40 bg-[#A35139]/[0.05] dark:bg-[#A35139]/10 hover:bg-[#A35139]/[0.12] text-[#A35139] dark:text-[#E09073] text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-50"
                    >
                      <RotateCcw size={13} />
                      Start Fresh (Reset)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteConfirmText('');
                        setReauthNeeded('none');
                        setReauthPassword('');
                        setDeleteError(null);
                        setConfirmMode('delete');
                      }}
                      disabled={isBusy}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-rose-500/35 bg-rose-500/[0.06] hover:bg-rose-500/[0.14] text-rose-700 dark:text-rose-400 text-[11px] uppercase tracking-[0.07em] font-semibold transition-colors disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      Delete Account
                    </button>
                  </div>
                </section>

                {/* Footer Sign out */}
                <div className="pt-5 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onSignOut}
                    disabled={isBusy}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/[0.06] transition-colors"
                  >
                    <LogOut size={14} />
                    Sign out
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isBusy}
                    className="px-4 py-2 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] text-[11px] uppercase tracking-[0.07em] font-medium text-[#5A6673] dark:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ProfileModal;
