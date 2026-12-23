'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn, getSession } from 'next-auth/react';
import { LogoFull } from '@/components/brand/LogoFull';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import {
  Phone,
  Lock,
  User,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface AuthScreenProps {
  initialTab?: 'signin' | 'signup';
}

export function AuthScreen({ initialTab = 'signin' }: AuthScreenProps) {
  const router = useRouter();
  const [tab, setTab] = useState<'signin' | 'signup'>(initialTab);

  // Sign-in state
  const [signinMethod, setSigninMethod] = useState<'password' | 'otp'>('password');
  const [signinPhone, setSigninPhone] = useState('');
  const [signinPassword, setSigninPassword] = useState('');
  const [showSigninPwd, setShowSigninPwd] = useState(false);
  const [signinOtp, setSigninOtp] = useState('');
  const [signinOtpSent, setSigninOtpSent] = useState(false);
  const [signinDebugOtp, setSigninDebugOtp] = useState<string | null>(null);
  const [signinCooldown, setSigninCooldown] = useState(0);

  // Sign-up state
  const [signupStep, setSignupStep] = useState<'phone' | 'otp' | 'details'>('phone');
  const [signupIdentifier, setSignupIdentifier] = useState('');
  const [signupIsEmail, setSignupIsEmail] = useState(false);
  const [signupPhone, setSignupPhone] = useState('');
  const [signupOtp, setSignupOtp] = useState('');
  const [signupDebugOtp, setSignupDebugOtp] = useState<string | null>(null);
  const [signupCooldown, setSignupCooldown] = useState(0);
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [showSignupPwd, setShowSignupPwd] = useState(false);
  const [hasGoogleProvider, setHasGoogleProvider] = useState(false);

  useEffect(() => {
    fetch('/api/auth/providers')
      .then((r) => (r.ok ? r.json() : {}))
      .then((p: Record<string, unknown>) => setHasGoogleProvider(Boolean(p?.google)))
      .catch(() => setHasGoogleProvider(false));
  }, []);

  // Shared UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ctaAction, setCtaAction] = useState<'to_signup' | 'to_signin' | 'to_forgot' | null>(null);

  useEffect(() => {
    if (signinCooldown <= 0) return;
    const t = setTimeout(() => setSigninCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [signinCooldown]);

  useEffect(() => {
    if (signupCooldown <= 0) return;
    const t = setTimeout(() => setSignupCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [signupCooldown]);

  const routeAfterAuth = async () => {
    const session = await getSession();
    const status = (session?.user as { accessStatus?: string } | undefined)?.accessStatus;
    if (status === 'PENDING') {
      router.push('/awaiting-approval');
    } else if (status === 'DENIED' || status === 'SUSPENDED') {
      router.push('/access-denied');
    } else {
      router.push('/dashboard');
    }
    router.refresh();
  };

  const switchTab = (next: 'signin' | 'signup') => {
    setTab(next);
    setError(null);
    setCtaAction(null);
  };

  // --- SIGN IN HANDLERS ---
  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCtaAction(null);
    setLoading(true);
    try {
      const res = await signIn('phone-password', {
        redirect: false,
        phone: signinPhone,
        password: signinPassword,
      });

      if (res?.error) {
        if (res.error === 'NO_ACCOUNT_FOUND') {
          setError('No account found. Please sign up.');
          setCtaAction('to_signup');
        } else if (res.error === 'LEGACY_HASH_RESET_REQUIRED') {
          setError('Please reset your password using OTP to upgrade your account security.');
          setCtaAction('to_forgot');
        } else {
          setError(res.error);
        }
        setLoading(false);
        return;
      }

      await routeAfterAuth();
    } catch {
      setError('An unexpected error occurred during sign in.');
      setLoading(false);
    }
  };

  const handleSendSigninOtp = async () => {
    setError(null);
    setCtaAction(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: signinPhone, type: 'login' }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'NO_ACCOUNT_FOUND') {
          setError('No account found for this number. Please sign up.');
          setCtaAction('to_signup');
        } else {
          setError(data.error || 'Failed to send OTP');
        }
      } else {
        setSigninOtpSent(true);
        setSigninCooldown(30);
        setSigninDebugOtp(data.debugCode || null);
      }
    } catch {
      setError('Failed to contact server for OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCtaAction(null);
    setLoading(true);
    try {
      const res = await signIn('phone-otp', {
        redirect: false,
        phone: signinPhone,
        otp: signinOtp,
      });
      if (res?.error) {
        if (res.error === 'NO_ACCOUNT_FOUND') {
          setError('No account found. Please sign up.');
          setCtaAction('to_signup');
        } else if (res.error === 'LEGACY_HASH_RESET_REQUIRED') {
          setError('Please reset your password using OTP to upgrade your account security.');
          setCtaAction('to_forgot');
        } else {
          setError(res.error);
        }
        setLoading(false);
        return;
      }
      await routeAfterAuth();
    } catch {
      setError('An error occurred during OTP verification.');
      setLoading(false);
    }
  };

  // --- SIGN UP HANDLERS ---
  const handleSendSignupOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setCtaAction(null);
    setLoading(true);
    const trimmed = signupIdentifier.trim();
    const isEmail = trimmed.includes('@');
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: trimmed, type: 'signup' }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'ALREADY_REGISTERED') {
          setError('This account is already registered. Please sign in.');
          setCtaAction('to_signin');
        } else {
          setError(data.error || 'Failed to send verification code');
        }
      } else {
        setSignupIsEmail(isEmail);
        if (isEmail) {
          setSignupEmail(data.phone || trimmed.toLowerCase());
          setSignupPhone('');
        } else {
          setSignupPhone(data.phone || trimmed);
          setSignupEmail('');
        }
        setSignupDebugOtp(data.debugCode || null);
        setSignupCooldown(30);
        setSignupStep('otp');
      }
    } catch {
      setError('Network error sending verification code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const target = signupIsEmail ? signupEmail : signupPhone || signupIdentifier.trim();
    try {
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: target, code: signupOtp, type: 'signup' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Incorrect OTP');
      } else {
        setSignupStep('details');
      }
    } catch {
      setError('Network error verifying OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCtaAction(null);

    if (signupPassword !== signupConfirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (signupPassword.length < 8) {
      setError('Password must be at least 8 characters long');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: signupName,
          phone: signupPhone,
          email: signupEmail,
          password: signupPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'ALREADY_REGISTERED') {
          setError('This account is already registered. Please sign in.');
          setCtaAction('to_signin');
        } else {
          setError(data.error || 'Registration failed');
        }
        setLoading(false);
        return;
      }

      // Immediately sign in the newly registered user and route to /awaiting-approval
      await signIn('phone-password', {
        redirect: false,
        phone: signupIsEmail ? signupEmail : signupPhone,
        password: signupPassword,
      });
      router.push('/awaiting-approval');
      router.refresh();
    } catch {
      setError('An error occurred during account registration');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#F5F0E6] dark:bg-[#171719] relative transition-colors duration-200">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="mb-6 flex justify-center">
          <LogoFull layout="col" size="lg" />
        </div>

        {/* Primary Auth Tabs: Sign in | Sign up */}
        <div className="flex border border-[#C8A56A]/25 rounded-lg p-1 mb-6 bg-gray-50 dark:bg-[#171719]">
          <button
            type="button"
            onClick={() => switchTab('signin')}
            className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider rounded-md transition-colors ${
              tab === 'signin'
                ? 'bg-[#C8A56A] text-[#171719]'
                : 'text-gray-600 dark:text-gray-400 hover:text-[#C8A56A]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => switchTab('signup')}
            className={`flex-1 py-2 text-xs font-bold uppercase tracking-wider rounded-md transition-colors ${
              tab === 'signup'
                ? 'bg-[#C8A56A] text-[#171719]'
                : 'text-gray-600 dark:text-gray-400 hover:text-[#C8A56A]'
            }`}
          >
            Sign up
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646] text-xs flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {ctaAction === 'to_signup' && (
              <button
                type="button"
                onClick={() => {
                  setSignupPhone(signinPhone);
                  switchTab('signup');
                }}
                className="self-start px-3 py-1 rounded bg-[#C8A56A] text-[#171719] font-semibold text-xs hover:bg-[#E3C994]"
              >
                Go to Sign up
              </button>
            )}
            {ctaAction === 'to_signin' && (
              <button
                type="button"
                onClick={() => {
                  setSigninPhone(signupPhone);
                  switchTab('signin');
                }}
                className="self-start px-3 py-1 rounded bg-[#C8A56A] text-[#171719] font-semibold text-xs hover:bg-[#E3C994]"
              >
                Go to Sign in
              </button>
            )}
            {ctaAction === 'to_forgot' && (
              <Link
                href="/forgot-password"
                className="self-start px-3 py-1 rounded bg-[#C8A56A] text-[#171719] font-semibold text-xs hover:bg-[#E3C994]"
              >
                Reset password with OTP
              </Link>
            )}
          </div>
        )}

        {/* ==================== SIGN IN TAB ==================== */}
        {tab === 'signin' && (
          <div className="space-y-4">
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSigninMethod('password');
                  setError(null);
                  setCtaAction(null);
                }}
                className={`flex-1 py-1.5 rounded-md border font-semibold transition-colors ${
                  signinMethod === 'password'
                    ? 'border-[#C8A56A] bg-[#C8A56A]/10 text-[#C8A56A]'
                    : 'border-gray-200 dark:border-gray-700 text-gray-500'
                }`}
              >
                Phone + Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setSigninMethod('otp');
                  setError(null);
                  setCtaAction(null);
                }}
                className={`flex-1 py-1.5 rounded-md border font-semibold transition-colors ${
                  signinMethod === 'otp'
                    ? 'border-[#C8A56A] bg-[#C8A56A]/10 text-[#C8A56A]'
                    : 'border-gray-200 dark:border-gray-700 text-gray-500'
                }`}
              >
                Phone + OTP
              </button>
            </div>

            {signinMethod === 'password' ? (
              <form onSubmit={handlePasswordSignIn} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Registered Phone Number or Email
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={signinPhone}
                      onChange={(e) => setSigninPhone(e.target.value)}
                      placeholder="+919876543210 or email@example.com"
                      required
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-xs text-[#C8A56A] hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type={showSigninPwd ? 'text' : 'password'}
                      value={signinPassword}
                      onChange={(e) => setSigninPassword(e.target.value)}
                      placeholder="Enter your password"
                      required
                      className="w-full pl-9 pr-9 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSigninPwd(!showSigninPwd)}
                      aria-label={showSigninPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                    >
                      {showSigninPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] font-bold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? 'Signing in...' : 'Sign in'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleOtpSignIn} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Registered Phone Number
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                      <input
                        type="tel"
                        value={signinPhone}
                        onChange={(e) => setSigninPhone(e.target.value)}
                        placeholder="+919876543210"
                        required
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSendSigninOtp}
                      disabled={loading || signinCooldown > 0}
                      className="px-3 py-2 rounded-lg bg-[#C8A56A] text-[#171719] text-xs font-bold hover:bg-[#E3C994] disabled:opacity-50 shrink-0"
                    >
                      {signinCooldown > 0
                        ? `Wait ${signinCooldown}s`
                        : signinOtpSent
                        ? 'Resend OTP'
                        : 'Send OTP'}
                    </button>
                  </div>
                </div>

                {signinDebugOtp && (
                  <div
                    data-testid="dev-otp-banner"
                    className="p-2.5 rounded-lg bg-[#D99A27]/15 border border-[#D99A27]/40 text-xs text-gray-800 dark:text-gray-200"
                  >
                    <span className="font-semibold">Dev OTP:</span>{' '}
                    <code className="font-mono font-bold text-[#C8A56A]">{signinDebugOtp}</code>
                  </div>
                )}

                {signinOtpSent && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        6-Digit OTP
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={signinOtp}
                          onChange={(e) => setSigninOtp(e.target.value.replace(/\D/g, ''))}
                          placeholder="Enter 6-digit OTP"
                          required
                          className="w-full pl-9 pr-3 py-2 text-sm font-mono tracking-widest rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || signinOtp.length !== 6}
                      className="w-full py-2.5 bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] font-bold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {loading ? 'Verifying...' : 'Verify & Sign in'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </form>
            )}

            {hasGoogleProvider && (
              <>
                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-200 dark:border-gray-700" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-2 bg-white dark:bg-[#242428] text-gray-400">or</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => signIn('google', { callbackUrl: '/dashboard' })}
                  className="w-full py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:border-[#C8A56A] transition-colors"
                >
                  Continue with Google
                </button>
              </>
            )}
          </div>
        )}

        {/* ==================== SIGN UP TAB ==================== */}
        {tab === 'signup' && (
          <div className="space-y-4">
            {signupStep === 'phone' && (
              <form onSubmit={handleSendSignupOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Mobile Number (+91) or Gmail / Email ID
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={signupIdentifier}
                      onChange={(e) => setSignupIdentifier(e.target.value)}
                      placeholder="+919876543210 or name@gmail.com"
                      required
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] font-bold text-sm rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Sending OTP...' : 'Send Verification OTP'}
                </button>

                {hasGoogleProvider && (
                  <>
                    <div className="relative my-2">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-gray-200 dark:border-gray-700" />
                      </div>
                      <div className="relative flex justify-center text-xs">
                        <span className="px-2 bg-white dark:bg-[#242428] text-gray-400">or</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => signIn('google', { callbackUrl: '/awaiting-approval' })}
                      className="w-full py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:border-[#C8A56A] transition-colors"
                    >
                      Sign up with Google
                    </button>
                  </>
                )}
              </form>
            )}

            {signupStep === 'otp' && (
              <form onSubmit={handleVerifySignupOtp} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    Enter the 6-digit code sent to <strong>{signupIsEmail ? signupEmail : signupPhone}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSignupStep('phone');
                      setSignupOtp('');
                      setError(null);
                    }}
                    className="text-xs text-[#C8A56A] hover:underline shrink-0"
                  >
                    Change
                  </button>
                </div>

                {signupDebugOtp && (
                  <div
                    data-testid="dev-otp-banner"
                    className="p-2.5 rounded-lg bg-[#D99A27]/15 border border-[#D99A27]/40 text-xs text-gray-800 dark:text-gray-200"
                  >
                    <span className="font-semibold">Dev OTP:</span>{' '}
                    <code className="font-mono font-bold text-[#C8A56A]">{signupDebugOtp}</code>
                  </div>
                )}

                <div className="relative">
                  <KeyRound className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={signupOtp}
                    onChange={(e) => setSignupOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="6-digit OTP"
                    required
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono tracking-widest rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendSignupOtp()}
                    disabled={loading || signupCooldown > 0}
                    className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-300 disabled:opacity-50"
                  >
                    {signupCooldown > 0 ? `Resend (${signupCooldown}s)` : 'Resend OTP'}
                  </button>
                  <button
                    type="submit"
                    disabled={loading || signupOtp.length !== 6}
                    className="flex-1 py-2 bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] font-bold text-sm rounded-lg transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Verifying...' : 'Verify OTP'}
                  </button>
                </div>
              </form>
            )}

            {signupStep === 'details' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="p-2.5 rounded-lg bg-[#21865B]/10 border border-[#21865B]/30 text-[#21865B] text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{signupIsEmail ? `Email ${signupEmail}` : `Phone ${signupPhone}`} verified</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="e.g. Rajesh Gowda"
                      required
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                    />
                  </div>
                </div>

                {signupIsEmail ? (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Mobile Number (Optional)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                      <input
                        type="tel"
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value)}
                        placeholder="+919876543210"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                      Email Address (Optional)
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="rajesh@gmail.com"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Password (min 8 characters)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type={showSignupPwd ? 'text' : 'password'}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Create a strong password"
                      required
                      className="w-full pl-9 pr-9 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignupPwd(!showSignupPwd)}
                      aria-label={showSignupPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                    >
                      {showSignupPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                    <input
                      type={showSignupPwd ? 'text' : 'password'}
                      value={signupConfirmPassword}
                      onChange={(e) => setSignupConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      required
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-[#171719] text-gray-900 dark:text-white focus:outline-none focus:border-[#C8A56A]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] font-bold text-sm rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Creating account...' : 'Create Account'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
