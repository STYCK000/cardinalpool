import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Car,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  MailCheck,
  Minus,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Ticket,
} from 'lucide-react';
import { ALLOW_PUBLIC_DEMO } from '../config/admin';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';
import { UserProfile } from '../types';
import { BrandMark, CrimsonTrails, SelectMenu, Spinner, btn, inputCls, labelCls } from './ui';

/** Smoothly reveals extra form fields. A disabled fieldset skips validation while hidden. */
const Collapse: React.FC<{ open: boolean; children: React.ReactNode }> = ({ open, children }) => (
  <div
    aria-hidden={!open}
    className={`!mt-0 grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
      open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none invisible grid-rows-[0fr] opacity-0'
    }`}
  >
    <div className="min-h-0 overflow-hidden">
      <fieldset disabled={!open} className="m-0 min-w-0 border-0 p-0">
        <div className={`space-y-4 px-1 ${open ? 'pb-1 pt-4' : 'py-0'}`}>{children}</div>
      </fieldset>
    </div>
  </div>
);

const DEPARTMENTS = [
  'School of Civil, Environmental, and Geological Engineering (SCEGE)',
  'School of Chemical, Biological, and Materials Engineering and Sciences (CBMES)',
  'School of Electrical, Electronics, and Computer Engineering (EECE)',
  'School of Industrial Engineering and Engineering Management (IE-EMG)',
  'School of Mechanical and Manufacturing Engineering (MME)',
  'School of Architecture, Industrial Design, and the Built Environment (ARIDBE)',
  'School of Information Technology (SOIT)',
  'School of Health Sciences (SOHS)',
  'School of Media Studies (SMS)',
  'School of Social Sciences and Education (SSSE)',
  'E.T. Yuchengco School of Business (ETYSB)',
  'Senior High School (SHS)',
  'Administration / Campus Operations',
];

interface AuthViewProps {
  onOpenAbout?: () => void;
  onOpenGuidelines?: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onOpenAbout,
  onOpenGuidelines,
  onOpenLegal,
}) => {
  const { login, setSession, enterDemoMode } = useAuth();
  const { resolved, setPreference } = useTheme();
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetOtp, setResetOtp] = useState('');
  const [devResetOtp, setDevResetOtp] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [skipping, setSkipping] = useState(false);
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[6]);
  const [universityIdNumber, setUniversityIdNumber] = useState('');
  const [initialMode, setInitialMode] = useState<'RIDER' | 'DRIVER'>('RIDER');

  // Vehicle details (for drivers)
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [seatCapacity, setSeatCapacity] = useState(3);

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Automatically process /verify-email?token=... links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('token');
    if (verifyToken) {
      apiRequest<{ message: string }>(`/auth/verify-email?token=${encodeURIComponent(verifyToken)}`)
        .then((res) => {
          setInfo(res.message);
          window.history.replaceState({}, '', '/');
        })
        .catch((err) => setError((err as Error).message));
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const handleResendCode = async () => {
    if (!email.trim() || resendCooldown > 0) return;
    setError(null);
    setInfo(null);
    try {
      const res = await apiRequest<{ message: string; devOtp?: string; devVerificationUrl?: string }>(
        '/auth/resend-verification',
        { method: 'POST', body: JSON.stringify({ email }) }
      );
      setInfo(res.message);
      setDevOtp(res.devOtp ?? null);
      if (res.devVerificationUrl) setDevVerifyUrl(res.devVerificationUrl);
      setResendCooldown(45);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSkipVerification = async () => {
    setError(null);
    setSkipping(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile; message: string }>(
        '/auth/skip-verification',
        { method: 'POST', body: JSON.stringify({ email, password }) }
      );
      setSession(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSkipping(false);
    }
  };

  const handleResendResetCode = async () => {
    if (!email.trim() || resendCooldown > 0) return;
    setError(null);
    setInfo(null);
    try {
      const res = await apiRequest<{ message: string; devOtp?: string; devResetOtp?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfo(res.message);
      setDevResetOtp(res.devResetOtp ?? res.devOtp ?? null);
      setResendCooldown(45);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        try {
          await login(email, password);
        } catch (err) {
          const msg = (err as Error).message;
          if (msg.toLowerCase().includes('verify your mapúa')) {
            const allowSkip =
              import.meta.env.DEV || import.meta.env.VITE_ALLOW_SKIP_VERIFY === 'true';
            setInfo(
              allowSkip
                ? 'Your Mapúa email is not verified yet. Enter your 6-digit code or verify later.'
                : 'Your Mapúa email is not verified yet. Enter the 6-digit code sent to your inbox.'
            );
            setMode('verify');
            return;
          }
          throw err;
        }
      } else if (mode === 'register') {
        if (!acceptedLegal) {
          setError('Please agree to the Terms of Service and Data Privacy Policy (RA 10173) to create an account.');
          return;
        }
        const payload: Record<string, unknown> = {
          email,
          password,
          fullName,
          department,
          universityIdNumber,
          initialMode,
        };
        if (initialMode === 'DRIVER') {
          payload.vehicle = {
            make: vehicleMake,
            model: vehicleModel,
            color: vehicleColor,
            plateNumber: vehiclePlate,
            seatCapacity: Number(seatCapacity),
          };
        }

        const res = await apiRequest<{
          message: string;
          requiresVerification?: boolean;
          devVerificationUrl?: string;
          devOtp?: string;
        }>('/auth/register', { method: 'POST', body: JSON.stringify(payload) });
        setInfo(res.message);
        setDevVerifyUrl(res.devVerificationUrl ?? null);
        setDevOtp(res.devOtp ?? null);
        if (res.requiresVerification) {
          setOtpCode('');
          setMode('verify');
        } else {
          setMode('login');
        }
      } else if (mode === 'verify') {
        const res = await apiRequest<{ message: string; token: string; user: UserProfile }>(
          '/auth/verify-otp',
          { method: 'POST', body: JSON.stringify({ email, otp: otpCode.trim() }) }
        );
        setSession(res.token, res.user);
      } else if (mode === 'reset') {
        if (resetStep === 'request') {
          const res = await apiRequest<{ message: string; devOtp?: string; devResetOtp?: string }>('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email }),
          });
          setInfo(res.message);
          setDevResetOtp(res.devResetOtp ?? res.devOtp ?? null);
          setResetOtp('');
          setResetStep('confirm');
          setResendCooldown(45);
          return;
        }
        if (resetOtp.trim().length !== 6) {
          setError('Enter the 6-digit password reset code sent to your Mapúa email.');
          return;
        }
        if (newPassword !== confirmPassword) {
          setError('Passwords do not match.');
          return;
        }
        const res = await apiRequest<{ message: string }>('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, otp: resetOtp.trim(), newPassword }),
        });
        setInfo(res.message);
        setPassword('');
        setResetOtp('');
        setDevResetOtp(null);
        setResetStep('request');
        setNewPassword('');
        setConfirmPassword('');
        setMode('login');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const isRegister = mode === 'register';
  const isVerify = mode === 'verify';
  const isReset = mode === 'reset';

  const perks = [
    {
      Icon: ShieldCheck,
      title: 'Verified Mapúans only',
      body: 'Sign up with @mymail.mapua.edu.ph for students or @mapua.edu.ph for faculty.',
    },
    {
      Icon: CalendarClock,
      title: 'Plan ahead',
      body: 'Seats are booked at least 12 hours before departure.',
    },
    {
      Icon: Ticket,
      title: 'No cash needed',
      body: 'Pay with color-coded distance tickets. Every new account starts with 100.',
    },
  ];

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Editorial night-drive / daylight stage */}
      <aside className="relative hidden overflow-hidden bg-[#5B1427] text-[#FDFCF9] dark:border-r dark:border-[#EDE8E0]/[0.11] dark:bg-[#0A0909] dark:text-[#EDE8E0] lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <CrimsonTrails variant="auth" />

        <div className="relative flex items-center gap-4">
          <BrandMark size="lg" stage />
          <div className="leading-none">
            <div className="font-display text-xl font-bold tracking-[-0.03em] text-[#FDFCF9] dark:text-[#EDE8E0]">
              CardiRide
            </div>
            <div className="mt-1 text-xs text-[#FDFCF9]/80 dark:text-[#A8A097]">
              Mapúa University Intramuros
            </div>
          </div>
        </div>

        <div className="relative my-auto max-w-lg py-8">
          <h1 className="font-display text-[52px] font-bold leading-[0.98] tracking-[-0.04em] text-[#FDFCF9] dark:text-[#EDE8E0] xl:text-[62px]">
            Mapúans moving Mapúans.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#FDFCF9]/85 dark:text-[#A8A097]">
            Campus carpooling engineered around verified institutional email, scheduled Manila corridors, and live Intramuros arrival tracking.
          </p>

          {/* Integrated route-timeline commitments */}
          <div className="relative mt-9">
            <span
              aria-hidden
              className="absolute bottom-7 left-[17px] top-5 w-px border-l-2 border-dotted border-[#FDFCF9]/30 dark:border-[#EDE8E0]/20"
            />
            <ul className="space-y-5">
              {perks.map(({ Icon, title, body }) => (
                <li key={title} className="relative flex items-start gap-4">
                  <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#FDFCF9]/25 bg-[#6E1A2E]/90 text-[#FDE6A2] dark:border-[#EDE8E0]/15 dark:bg-[#161313] dark:text-[#F26C5C]">
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <div className="pt-0.5">
                    <div className="text-[14px] font-semibold tracking-[-0.015em] text-[#FDFCF9] dark:text-[#EDE8E0]">
                      {title}
                    </div>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[#FDFCF9]/80 dark:text-[#A8A097]">
                      {body}
                    </p>
                  </div>
                </li>
              ))}
              <li className="relative flex items-center gap-4 pt-1">
                <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F5B841] shadow-sm">
                    <span className="h-2 w-2 rounded-full bg-[#7A1E2E] dark:bg-[#0A0909]" />
                  </span>
                </span>
                <div className="text-xs font-semibold tracking-[-0.01em] text-[#FDE6A2] dark:text-[#F5B841]">
                  Arriving at Mapúa University Intramuros
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="relative flex items-center justify-between gap-4 text-xs text-[#FDFCF9]/75 dark:text-[#847B74]">
          <span>Carpool to Intramuros with people you can trust.</span>
          {onOpenAbout && (
            <button
              type="button"
              onClick={onOpenAbout}
              className="font-semibold text-[#FDFCF9] underline-offset-4 transition hover:underline dark:text-[#EDE8E0]"
            >
              About CardiRide
            </button>
          )}
        </div>
      </aside>

      {/* Form side */}
      <div className="flex min-h-dvh flex-col bg-paper dark:bg-[#100E0E] lg:min-h-0">
        {/* Mobile editorial header */}
        <div className="relative overflow-hidden bg-[#5B1427] px-5 py-5 text-[#FDFCF9] dark:bg-[#0A0909] dark:text-[#EDE8E0] lg:hidden">
          <CrimsonTrails variant="hero" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandMark size="md" stage />
              <div className="leading-none">
                <div className="font-display text-lg font-bold tracking-[-0.03em] text-[#FDFCF9] dark:text-[#EDE8E0]">
                  CardiRide
                </div>
                <div className="mt-1 text-[11px] text-[#FDFCF9]/80 dark:text-[#A8A097]">
                  Mapúans Moving Mapúans
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
              aria-label={resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#FDFCF9]/25 bg-black/20 text-[#FDFCF9] transition hover:bg-black/30 dark:border-[#EDE8E0]/15 dark:bg-[#191616] dark:text-[#EDE8E0] dark:hover:bg-[#242020]"
            >
              {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Desktop theme toggle corner */}
        <div className="hidden justify-end px-8 pt-6 lg:flex">
          <button
            type="button"
            onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}
            title={resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-xs font-medium text-slate-600 transition hover:text-slate-900"
          >
            {resolved === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                Light
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                Dark
              </>
            )}
          </button>
        </div>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-8 sm:py-10">
          {!isVerify && !isReset ? (
            <div
              role="tablist"
              aria-label="Sign in or register"
              className="relative mb-7 grid grid-cols-2 rounded-full border border-slate-200 bg-surface-2 p-1 text-[13px] font-semibold"
            >
              <span
                aria-hidden
                className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-thumb shadow-thumb transition-transform duration-300 ease-apple ${
                  isRegister ? 'translate-x-full' : 'translate-x-0'
                }`}
              />
              {(['login', 'register'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => {
                    setMode(m);
                    setError(null);
                  }}
                  className={`relative z-10 rounded-full py-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                    mode === m ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {m === 'login' ? 'Sign in' : 'Register'}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setResetStep('request');
                setResetOtp('');
                setDevResetOtp(null);
                setError(null);
                setInfo(null);
              }}
              className="mb-5 inline-flex min-h-[36px] w-fit cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </button>
          )}

          <div className="mb-6">
            <h2 className="text-[28px] font-bold tracking-[-0.03em] text-slate-900">
              {isVerify
                ? 'Verify Your Mapúa Email'
                : isReset
                  ? resetStep === 'request'
                    ? 'Reset Password'
                    : 'Enter Reset Code'
                  : isRegister
                    ? 'Create Your Account'
                    : 'Welcome Back'}
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">
              {isVerify
                ? import.meta.env.DEV || import.meta.env.VITE_ALLOW_SKIP_VERIFY === 'true'
                  ? `Enter the 6-digit code sent to ${email || 'your Mapúa email'}, or verify later from Profile.`
                  : `Enter the 6-digit code sent to ${email || 'your Mapúa email'} to activate your account.`
                : isReset
                  ? resetStep === 'request'
                    ? 'Enter your Mapúa email and we will send you a 6-digit reset code.'
                    : `Enter the 6-digit code sent to ${email || 'your Mapúa email'} and choose a new password.`
                  : isRegister
                    ? 'New accounts include 100 starting tickets.'
                    : 'Sign in with your Mapúa email to find or post a ride.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-50 p-3.5 text-sm text-rose-800 animate-fade-in"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3.5 text-sm text-emerald-900 animate-fade-in"
            >
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="space-y-1.5">
                <p>{info}</p>
                {import.meta.env.DEV && devOtp && isVerify && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                    <span className="font-medium">Dev OTP:</span>
                    <button
                      type="button"
                      onClick={() => setOtpCode(devOtp)}
                      className="rounded-md border border-emerald-500/40 bg-white/80 px-2 py-0.5 font-mono font-bold tracking-widest text-emerald-900 hover:bg-white dark:bg-black/30 dark:text-[#30D158]"
                    >
                      {devOtp} (fill)
                    </button>
                  </div>
                )}
                {import.meta.env.DEV && devResetOtp && isReset && resetStep === 'confirm' && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                    <span className="font-medium">Dev Reset OTP:</span>
                    <button
                      type="button"
                      onClick={() => setResetOtp(devResetOtp)}
                      className="rounded-md border border-emerald-500/40 bg-white/80 px-2 py-0.5 font-mono font-bold tracking-widest text-emerald-900 hover:bg-white dark:bg-black/30 dark:text-[#30D158]"
                    >
                      {devResetOtp} (fill)
                    </button>
                  </div>
                )}
                {import.meta.env.DEV && devVerifyUrl && (
                  <a
                    href={devVerifyUrl}
                    className="inline-block text-xs font-semibold underline underline-offset-2"
                  >
                    Dev shortcut: Verify via link
                  </a>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-email" className={labelCls}>
                Mapúa email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                placeholder="jdelacruz@mymail.mapua.edu.ph"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>

            {isVerify && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="auth-otp" className="text-xs font-medium tracking-[-0.01em] text-slate-600">
                    6-digit verification code
                  </label>
                  <button
                    type="button"
                    disabled={resendCooldown > 0}
                    onClick={handleResendCode}
                    className="text-xs font-semibold text-accent transition hover:underline disabled:opacity-45"
                  >
                    {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                  </button>
                </div>
                <input
                  id="auth-otp"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className={`${inputCls} text-center font-mono text-lg font-bold tracking-[0.35em]`}
                />
              </div>
            )}

            {isReset && resetStep === 'confirm' && (
              <>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="auth-reset-otp" className="text-xs font-medium tracking-[-0.01em] text-slate-600">
                      6-digit reset code
                    </label>
                    <button
                      type="button"
                      disabled={resendCooldown > 0}
                      onClick={handleResendResetCode}
                      className="cursor-pointer text-xs font-semibold text-accent transition hover:underline disabled:opacity-45"
                    >
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                    </button>
                  </div>
                  <input
                    id="auth-reset-otp"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    placeholder="000000"
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className={`${inputCls} text-center font-mono text-lg font-bold tracking-[0.35em]`}
                  />
                </div>
                <div>
                  <label htmlFor="auth-new-password" className={labelCls}>
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-new-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={`${inputCls} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:text-slate-900"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="auth-confirm-password" className={labelCls}>
                    Confirm new password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </>
            )}

            {!isVerify && !isReset && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-xs font-medium tracking-[-0.01em] text-slate-600">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setResetStep('request');
                        setResetOtp('');
                        setDevResetOtp(null);
                        setError(null);
                        setInfo(null);
                      }}
                      className="cursor-pointer text-xs font-semibold text-accent transition hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${inputCls} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <Collapse open={isRegister}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="auth-name" className={labelCls}>
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="Juan Dela Cruz"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="auth-id" className={labelCls}>
                    Student or faculty ID
                  </label>
                  <input
                    id="auth-id"
                    type="text"
                    required
                    placeholder="2023104821"
                    value={universityIdNumber}
                    onChange={(e) => setUniversityIdNumber(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-dept" className={labelCls}>
                  School or department
                </label>
                <SelectMenu
                  id="auth-dept"
                  variant="field"
                  ariaLabel="School or department"
                  value={department}
                  onChange={setDepartment}
                  options={DEPARTMENTS.map((dept) => ({ value: dept, label: dept }))}
                />
              </div>

              <div>
                <span className={labelCls}>I want to start as a</span>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { value: 'RIDER', label: 'Rider', hint: 'Book seats', Icon: GraduationCap },
                      { value: 'DRIVER', label: 'Driver', hint: 'Post trips', Icon: Car },
                    ] as const
                  ).map(({ value, label, hint, Icon }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={initialMode === value}
                      onClick={() => setInitialMode(value)}
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                        initialMode === value
                          ? 'border-[#9E1B22] bg-cardinal-50 ring-1 ring-[#9E1B22]/50'
                          : 'border-slate-200 bg-surface hover:border-slate-300'
                      }`}
                    >
                      <Icon
                        className={`h-5 w-5 ${initialMode === value ? 'text-accent' : 'text-slate-400'}`}
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{label}</span>
                        <span className="block text-xs text-slate-500">{hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <Collapse open={isRegister && initialMode === 'DRIVER'}>
                <div className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Car className="h-4 w-4 text-accent" />
                    Your vehicle
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      aria-label="Vehicle make"
                      placeholder="Make, e.g. Toyota"
                      value={vehicleMake}
                      onChange={(e) => setVehicleMake(e.target.value)}
                      className={inputCls}
                    />
                    <input
                      type="text"
                      required
                      aria-label="Vehicle model"
                      placeholder="Model, e.g. Vios"
                      value={vehicleModel}
                      onChange={(e) => setVehicleModel(e.target.value)}
                      className={inputCls}
                    />
                    <input
                      type="text"
                      required
                      aria-label="Vehicle color"
                      placeholder="Color, e.g. Silver"
                      value={vehicleColor}
                      onChange={(e) => setVehicleColor(e.target.value)}
                      className={inputCls}
                    />
                    <input
                      type="text"
                      required
                      aria-label="Plate number"
                      placeholder="Plate, e.g. NGA 4821"
                      value={vehiclePlate}
                      onChange={(e) => setVehiclePlate(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <span className={labelCls}>Passenger seats you can offer</span>
                    <div className="inline-flex items-center gap-3 rounded-full border border-[var(--hig-separator)] bg-surface-2 p-1">
                      <button
                        type="button"
                        disabled={seatCapacity <= 1}
                        onClick={() => setSeatCapacity((s) => Math.max(1, s - 1))}
                        aria-label="Decrease passenger seats"
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-hig-elevated text-hig-label shadow-sm transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus className="h-4 w-4" strokeWidth={2.4} />
                      </button>
                      <span
                        aria-live="polite"
                        className="min-w-[64px] text-center font-display text-[17px] font-bold tabular-nums text-hig-label"
                      >
                        {seatCapacity} {seatCapacity === 1 ? 'seat' : 'seats'}
                      </span>
                      <button
                        type="button"
                        disabled={seatCapacity >= 8}
                        onClick={() => setSeatCapacity((s) => Math.min(8, s + 1))}
                        aria-label="Increase passenger seats"
                        className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-hig-elevated text-hig-label shadow-sm transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" strokeWidth={2.4} />
                      </button>
                    </div>
                  </div>
                </div>
              </Collapse>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--hig-separator)] bg-surface-2/70 p-3 text-[12.5px] leading-snug text-slate-600">
                <input
                  type="checkbox"
                  checked={acceptedLegal}
                  onChange={(e) => setAcceptedLegal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#8F161D]"
                />
                <span>
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegal?.('terms')}
                    className="cursor-pointer font-semibold text-hig-accent underline-offset-2 hover:underline"
                  >
                    Terms of Service
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegal?.('privacy')}
                    className="cursor-pointer font-semibold text-hig-accent underline-offset-2 hover:underline"
                  >
                    Data Privacy Policy (RA 10173)
                  </button>
                  .
                </span>
              </label>
            </Collapse>

            <button type="submit" disabled={submitting} className={`${btn('primary')} w-full py-3`}>
              {submitting && <Spinner />}
              {!submitting && isReset && <KeyRound className="h-4 w-4" />}
              {submitting
                ? 'One moment'
                : isVerify
                  ? 'Verify & Sign In'
                  : isReset
                    ? resetStep === 'request'
                      ? 'Send 6-Digit Reset Code'
                      : 'Update Password'
                    : isRegister
                      ? 'Create Account'
                      : 'Sign In'}
            </button>

            {isVerify && (import.meta.env.DEV || import.meta.env.VITE_ALLOW_SKIP_VERIFY === 'true') && (
              <button
                type="button"
                disabled={skipping || !email || !password}
                onClick={handleSkipVerification}
                className={`${btn('secondary')} w-full py-2.5 text-[13px]`}
              >
                {skipping && <Spinner className="h-3.5 w-3.5" />}
                Verify Later
              </button>
            )}

            {mode === 'login' && ALLOW_PUBLIC_DEMO && (
              <div className="space-y-3 rounded-2xl border border-[var(--hig-separator)] bg-surface-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12px] font-semibold text-hig-label">
                    Interactive Demo (No Server Needed)
                  </div>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-[#FFD60A]">
                    Dual-Side
                  </span>
                </div>
                <p className="text-[12px] leading-relaxed text-slate-500">
                  Explore both the Driver Active Lock-In &amp; 3-Step Wizard and the Rider Live Tracker on one shared Manila carpool world.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => enterDemoMode('DRIVER')}
                    className={`${btn('secondary', 'sm')} min-h-[44px] w-full`}
                  >
                    <Car className="h-4 w-4 text-hig-accent" />
                    Try Driver Demo
                  </button>
                  <button
                    type="button"
                    onClick={() => enterDemoMode('RIDER')}
                    className={`${btn('secondary', 'sm')} min-h-[44px] w-full`}
                  >
                    <GraduationCap className="h-4 w-4 text-emerald-600 dark:text-[#30D158]" />
                    Try Rider Demo
                  </button>
                </div>
                <div className="border-t border-[var(--hig-separator)] pt-2.5">
                  <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                    Or autofill dev server accounts
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Student Rider', email: 'jdelacruz@mymail.mapua.edu.ph' },
                      { label: 'Student Driver', email: 'mreyes@mymail.mapua.edu.ph' },
                      { label: 'Faculty Admin', email: 'engr.santos@mapua.edu.ph' },
                    ].map((demo) => (
                      <button
                        key={demo.email}
                        type="button"
                        onClick={() => {
                          setEmail(demo.email);
                          setPassword('Cardinal2026!');
                          setError(null);
                        }}
                        className="cursor-pointer rounded-full border border-slate-200 bg-surface px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-hig-accent/50 hover:text-hig-label"
                      >
                        {demo.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <p className="flex items-center justify-center gap-1.5 pt-1 text-xs text-slate-500 lg:hidden">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              Only @mymail.mapua.edu.ph and @mapua.edu.ph emails work.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1 text-center text-xs">
              {onOpenAbout && (
                <button
                  type="button"
                  onClick={onOpenAbout}
                  className="cursor-pointer font-semibold text-accent underline-offset-4 hover:underline lg:hidden"
                >
                  Learn how CardiRide works
                </button>
              )}
              {onOpenGuidelines && (
                <button
                  type="button"
                  onClick={onOpenGuidelines}
                  className="cursor-pointer font-medium text-slate-500 underline-offset-4 transition hover:text-hig-label hover:underline"
                >
                  Community Guidelines
                </button>
              )}
              {onOpenLegal && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terms')}
                    className="cursor-pointer font-medium text-slate-500 underline-offset-4 transition hover:text-hig-label hover:underline"
                  >
                    Terms of Service
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('privacy')}
                    className="cursor-pointer font-medium text-slate-500 underline-offset-4 transition hover:text-hig-label hover:underline"
                  >
                    Privacy (RA 10173)
                  </button>
                </>
              )}
            </div>
          </form>
        </main>
      </div>
    </div>
  );
};
