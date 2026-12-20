import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  Sun,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { auth, googleProvider, isFirebaseConfigured, missingFirebaseEnvVars } from '../services/firebase';

type AuthMode = 'login' | 'signup' | 'forgot';

interface AuthProps {
  unverifiedUser: FirebaseUser | null;
  onVerified: () => Promise<void>;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  embedded?: boolean;
  initialMode?: AuthMode;
  customBanner?: string;
  onClose?: () => void;
  onContinueAsGuest?: () => void;
}

function mapFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Firebase Auth. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

const Auth: React.FC<AuthProps> = ({
  unverifiedUser,
  onVerified,
  theme,
  onToggleTheme,
  embedded = false,
  initialMode = 'login',
  customBanner,
  onClose,
  onContinueAsGuest,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const resetFeedback = () => {
    setError(null);
    setUnauthorizedDomain(null);
    setCopiedDomain(false);
    setNotice(null);
  };

  const applyAuthError = (err: unknown) => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
      setUnauthorizedDomain(hostname || null);
    } else {
      setUnauthorizedDomain(null);
    }
    setError(mapFirebaseAuthError(err));
  };

  const handleCopyDomain = async () => {
    if (!unauthorizedDomain) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomain);
      setCopiedDomain(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = unauthorizedDomain;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedDomain(true);
      } finally {
        document.body.removeChild(textarea);
      }
    }
    window.setTimeout(() => setCopiedDomain(false), 2000);
  };

  const renderErrorContent = () => (
    <div className="min-w-0 flex-1 space-y-2">
      <span>{error}</span>
      {unauthorizedDomain && (
        <div className="flex items-center gap-2 rounded-md border border-rose-500/25 bg-[#FFFFFF]/80 dark:bg-[#101922]/80 px-2.5 py-1.5">
          <code className="min-w-0 flex-1 break-all select-all font-mono text-[11px] text-[#182632] dark:text-[#F4F1EC]">
            {unauthorizedDomain}
          </code>
          <button
            type="button"
            onClick={handleCopyDomain}
            className="shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-rose-800 dark:text-rose-200 transition-colors"
            aria-label="Copy hostname"
          >
            {copiedDomain ? <Check size={12} /> : <Copy size={12} />}
            <span>{copiedDomain ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      )}
    </div>
  );

  const switchMode = (next: AuthMode) => {
    setMode(next);
    resetFeedback();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    resetFeedback();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else if (mode === 'signup') {
        const trimmedName = displayName.trim();
        if (!trimmedName) {
          setError('Please enter your name.');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(credential.user, { displayName: trimmedName.slice(0, 80) });
        await sendEmailVerification(credential.user);
        setNotice(`Verification link sent to ${trimmedEmail}. Please verify your email to access your dashboard.`);
      } else {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice(`Password reset link sent to ${trimmedEmail}. Check your inbox or spam folder.`);
      }
    } catch (err) {
      applyAuthError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!auth || !googleProvider) return;
    resetFeedback();
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      applyAuthError(err);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    resetFeedback();
    setLoading(true);
    try {
      await sendEmailVerification(unverifiedUser);
      setNotice(`Verification email resent to ${unverifiedUser.email}.`);
    } catch (err) {
      applyAuthError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!unverifiedUser) return;
    resetFeedback();
    setLoading(true);
    try {
      await unverifiedUser.reload();
      if (auth?.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true);
        await onVerified();
      } else {
        setError('Your email is still unverified. Click the link in your inbox, then try again.');
      }
    } catch (err) {
      applyAuthError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    resetFeedback();
    await signOut(auth);
  };

  const cardContent = (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: embedded ? 0.97 : 1 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={embedded ? { opacity: 0, y: 8, scale: 0.97 } : undefined}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-[calc(100%-1.5rem)] max-w-[440px] bg-[#FFFFFF] dark:bg-[#182632] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-2xl p-5 sm:p-9 max-h-[90dvh] overflow-y-auto"
    >
      {embedded && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 p-1.5 rounded-md text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] transition-colors"
        >
          <X size={16} />
        </button>
      )}
      {customBanner && (
        <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#A35139]/10 dark:bg-[#A35139]/15 border border-[#A35139]/30 dark:border-[#C26B4E]/40 text-[#182632] dark:text-[#F4F1EC] text-xs leading-relaxed">
          <AlertCircle size={15} className="shrink-0 mt-0.5 text-[#A35139] dark:text-[#C26B4E]" />
          <span>{customBanner}</span>
        </div>
      )}
          {!isFirebaseConfigured ? (
            <div className="space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#A35139]/12 dark:bg-[#A35139]/25 border border-[#A35139]/30 dark:border-[#C26B4E]/30 text-[#A35139] dark:text-[#C26B4E] flex items-center justify-center">
                <AlertCircle size={19} />
              </div>
              <h1 className="font-serif text-2xl font-medium tracking-tight">Firebase configuration required</h1>
              <p className="text-sm text-[#5A6673] dark:text-[#C9C1B1] leading-relaxed">
                Add the following environment variables to enable authentication and personal cloud sync:
              </p>
              <ul className="space-y-1.5 bg-[#F6F4EF] dark:bg-[#101922] border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] rounded-lg p-3.5 font-mono text-xs text-[#182632] dark:text-[#F4F1EC]">
                {missingFirebaseEnvVars.map((envName) => (
                  <li key={envName}>{envName}</li>
                ))}
              </ul>
              <p className="text-xs text-[#5A6673] dark:text-[#C9C1B1]">
                Copy <span className="font-mono">.env.example</span> to <span className="font-mono">.env.local</span> or configure them in your hosting environment.
              </p>
            </div>
          ) : unverifiedUser ? (
            <div className="space-y-6">
              <div>
                <p className="text-[11px] uppercase tracking-[0.09em] font-medium text-[#A35139] dark:text-[#C26B4E] mb-2">
                  Verification Required
                </p>
                <h1 className="font-serif text-3xl font-medium tracking-tight">Verify your email</h1>
                <p className="text-sm text-[#5A6673] dark:text-[#C9C1B1] mt-2 leading-relaxed">
                  We sent a verification link to{' '}
                  <span className="font-medium text-[#182632] dark:text-[#C26B4E]">
                    {unverifiedUser.email}
                  </span>
                  . Please confirm your address to enter your workspace.
                </p>
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs"
                  >
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    {renderErrorContent()}
                  </motion.div>
                )}
                {notice && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-[#A35139]/10 dark:bg-[#A35139]/10 border border-[#A35139]/35 dark:border-[#C26B4E]/45 text-[#A35139] dark:text-[#C26B4E] text-xs"
                  >
                    <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleCheckVerified}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] disabled:opacity-60 text-xs uppercase tracking-[0.08em] font-semibold transition-colors"
                >
                  {loading ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  I've verified my email
                </button>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-transparent hover:bg-[#F6F4EF] dark:hover:bg-[#2C3B4D] disabled:opacity-60 text-[#182632] dark:text-[#F4F1EC] text-xs uppercase tracking-[0.07em] font-medium transition-colors"
                >
                  <RefreshCw size={14} />
                  Resend verification email
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] text-xs font-medium transition-colors"
                >
                  <LogOut size={13} />
                  Sign out and use another account
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-7">
                <p className="text-[11px] uppercase tracking-[0.09em] font-medium text-[#A35139] dark:text-[#C26B4E] mb-2">
                  {mode === 'login' ? 'Private Access' : mode === 'signup' ? 'New Membership' : 'Account Recovery'}
                </p>
                <h1 className="font-serif text-3xl font-medium tracking-tight text-[#182632] dark:text-[#F4F1EC]">
                  {mode === 'login'
                    ? 'Sign in to HabitFlow'
                    : mode === 'signup'
                      ? 'Create your account'
                      : 'Reset your password'}
                </h1>
                <p className="text-sm text-[#5A6673] dark:text-[#C9C1B1] mt-1.5">
                  {mode === 'login'
                    ? 'A quiet workspace for disciplined routines and daily focus.'
                    : mode === 'signup'
                      ? 'Begin tracking rituals and priorities with private cloud sync.'
                      : 'Enter your email and we will send a recovery link.'}
                </p>
              </div>

              {mode !== 'forgot' && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={googleLoading || loading}
                    className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#121D27] hover:border-[#2C3B4D] dark:hover:border-[#556E8A] text-[#182632] dark:text-[#F4F1EC] text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {googleLoading ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.27 14.29A7.18 7.18 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                        />
                      </svg>
                    )}
                    Continue with Google
                  </button>

                  <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.08em] text-[#5A6673] dark:text-[#C9C1B1]">
                    <div className="h-px flex-1 bg-[#E3DDD3] dark:bg-[rgba(201,193,177,0.14)]" />
                    <span>or</span>
                    <div className="h-px flex-1 bg-[#E3DDD3] dark:bg-[rgba(201,193,177,0.14)]" />
                  </div>
                </>
              )}

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs"
                  >
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    {renderErrorContent()}
                  </motion.div>
                )}
                {notice && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-[#A35139]/10 dark:bg-[#A35139]/10 border border-[#A35139]/35 dark:border-[#C26B4E]/45 text-[#A35139] dark:text-[#C26B4E] text-xs"
                  >
                    <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5">
                      Display name
                    </label>
                    <div className="relative">
                      <UserIcon
                        size={14}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5A6673] dark:text-[#C9C1B1]"
                      />
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Alex Rivera"
                        maxLength={80}
                        required
                        className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] pl-10 pr-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] placeholder:text-[#5A6673]/70 dark:placeholder:text-[#C9C1B1]/70 outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E] transition-colors"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1] mb-1.5">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail
                      size={14}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5A6673] dark:text-[#C9C1B1]"
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      required
                      className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] pl-10 pr-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] placeholder:text-[#5A6673]/70 dark:placeholder:text-[#C9C1B1]/70 outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E] transition-colors"
                    />
                  </div>
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] uppercase tracking-[0.08em] font-medium text-[#5A6673] dark:text-[#C9C1B1]">
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-medium text-[#2C3B4D] dark:text-[#C26B4E] hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock
                        size={14}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5A6673] dark:text-[#C9C1B1]"
                      />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        required
                        className="w-full rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#F6F4EF] dark:bg-[#101922] pl-10 pr-3.5 py-2.5 text-sm text-[#182632] dark:text-[#F4F1EC] placeholder:text-[#5A6673]/70 dark:placeholder:text-[#C9C1B1]/70 outline-none focus:border-[#2C3B4D] dark:focus:border-[#C26B4E] transition-colors"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || googleLoading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-[#2C3B4D] hover:bg-[#3B4F66] dark:bg-[#A35139] dark:hover:bg-[#C26B4E] text-[#FFFFFF] dark:text-[#F4F1EC] disabled:opacity-60 text-xs uppercase tracking-[0.08em] font-semibold transition-colors mt-2"
                >
                  {loading ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? 'Sign in'
                          : mode === 'signup'
                            ? 'Create account'
                            : 'Send reset link'}
                      </span>
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </form>

              {!embedded && onContinueAsGuest && (
                <div className="mt-5 pt-4 border-t border-[#E3DDD3]/80 dark:border-[rgba(201,193,177,0.12)] text-center space-y-2.5">
                  <button
                    type="button"
                    onClick={onContinueAsGuest}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#5A6673] dark:text-[#C9C1B1] hover:text-[#182632] dark:hover:text-[#F4F1EC] underline underline-offset-4 decoration-[#E3DDD3] dark:decoration-[rgba(201,193,177,0.3)] hover:decoration-[#2C3B4D] dark:hover:decoration-[#C26B4E] transition-colors"
                  >
                    Continue without account
                  </button>
                  <div className="flex items-start gap-2 rounded-lg border border-[#A35139]/25 dark:border-[#C26B4E]/30 bg-[#A35139]/[0.06] dark:bg-[#A35139]/[0.09] px-3 py-2.5 text-left">
                    <AlertCircle size={13} className="shrink-0 mt-0.5 text-[#A35139] dark:text-[#C26B4E]" />
                    <p className="text-[11px] leading-relaxed text-[#5A6673] dark:text-[#C9C1B1]">
                      Without an account, you may lose your progress. Log in or sign up to save and sync your data safely.
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-6 pt-5 border-t border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] text-center text-xs text-[#5A6673] dark:text-[#C9C1B1]">
                {mode === 'login' && (
                  <>
                    Don't have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-medium text-[#2C3B4D] dark:text-[#C26B4E] hover:underline"
                    >
                      Sign up
                    </button>
                  </>
                )}
                {mode === 'signup' && (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-medium text-[#2C3B4D] dark:text-[#C26B4E] hover:underline"
                    >
                      Sign in
                    </button>
                  </>
                )}
                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="inline-flex items-center gap-1.5 font-medium text-[#182632] dark:text-[#F4F1EC] hover:opacity-80"
                  >
                    <ArrowLeft size={13} />
                    Back to sign in
                  </button>
                )}
              </div>
            </div>
          )}
    </motion.div>
  );

  if (embedded) {
    return cardContent;
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F4EF] dark:bg-[#101922] text-[#182632] dark:text-[#F4F1EC] flex flex-col justify-between p-4 sm:p-8 transition-colors">
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#2C3B4D] dark:bg-[#2C3B4D]/30 border border-[#2C3B4D] dark:border-[#C26B4E]/45 flex items-center justify-center text-[#FFFFFF] dark:text-[#C26B4E]">
            <Zap size={14} strokeWidth={2} />
          </div>
          <span className="font-serif text-xl font-medium tracking-tight">HabitFlow</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle color theme"
          className="p-2 rounded-lg border border-[#E3DDD3] dark:border-[rgba(201,193,177,0.14)] bg-[#FFFFFF] dark:bg-[#182632] text-[#5A6673] dark:text-[#F4F1EC] hover:border-[#2C3B4D] dark:hover:border-[#C26B4E]/60 transition-colors"
        >
          {theme === 'dark' ? <Sun size={15} className="text-[#C26B4E]" /> : <Moon size={15} className="text-[#2C3B4D]" />}
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center py-10">{cardContent}</main>

      <footer className="text-center text-[11px] uppercase tracking-[0.1em] text-[#5A6673] dark:text-[#C9C1B1]">
        HabitFlow Productivity Suite
      </footer>
    </div>
  );
};

export default Auth;
