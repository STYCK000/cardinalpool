import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Car,
  ChevronDown,
  Eye,
  EyeOff,
  GraduationCap,
  MailCheck,
  Moon,
  ShieldCheck,
  Sun,
  Ticket,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';
import { BrandMark, CrimsonTrails, Spinner, btn, inputCls, labelCls } from './ui';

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
  'School of Media Studies (SMS)',
  'School of Social Sciences and Education (SSSE)',
  'E.T. Yuchengco School of Business (ETYSB)',
  'Senior High School (SHS)',
];

export const AuthView: React.FC = () => {
  const { login } = useAuth();
  const { resolved, setPreference } = useTheme();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setDevVerifyUrl(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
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

        const res = await apiRequest<{ message: string; devVerificationUrl?: string }>(
          '/auth/register',
          { method: 'POST', body: JSON.stringify(payload) }
        );
        setInfo(res.message);
        if (res.devVerificationUrl) {
          setDevVerifyUrl(res.devVerificationUrl);
        }
        setMode('login');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const isRegister = mode === 'register';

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
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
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
        </div>
      </aside>

      {/* Form side */}
      <div className="flex min-h-screen flex-col bg-paper dark:bg-[#100E0E] lg:min-h-0">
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
              aria-label={resolved === 'dark' ? 'Switch to daylight mode' : 'Switch to obsidian dark mode'}
              className="rounded-full border border-[#FDFCF9]/25 bg-black/20 p-2 text-[#FDFCF9] transition hover:bg-black/30 dark:border-[#EDE8E0]/15 dark:bg-[#191616] dark:text-[#EDE8E0] dark:hover:bg-[#242020]"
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
            title={resolved === 'dark' ? 'Switch to daylight mode' : 'Switch to obsidian dark mode'}
            aria-label={resolved === 'dark' ? 'Switch to daylight mode' : 'Switch to obsidian dark mode'}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:text-slate-900"
          >
            {resolved === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                Daylight
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                Obsidian
              </>
            )}
          </button>
        </div>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-8 sm:py-10">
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
                className={`relative z-10 rounded-full py-2 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] ${
                  mode === m ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {m === 'login' ? 'Sign in' : 'Register'}
              </button>
            ))}
          </div>

          <div className="mb-6">
            <h2 className="text-[28px] font-bold tracking-[-0.03em] text-slate-900">
              {isRegister ? 'Create your Mapúa account' : 'Welcome back'}
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">
              {isRegister
                ? 'New accounts start with 100 free distance tickets.'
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
              <div>
                <p>{info}</p>
                {devVerifyUrl && (
                  <a
                    href={devVerifyUrl}
                    className="mt-2 inline-block text-xs font-semibold underline underline-offset-2"
                  >
                    Dev shortcut. Verify this email now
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

            <div>
              <label htmlFor="auth-password" className={labelCls}>
                Password
              </label>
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
                  className={`${inputCls} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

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
                <div className="relative">
                  <select
                    id="auth-dept"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className={`${inputCls} appearance-none truncate pr-10`}
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-3 h-4 w-4 text-slate-400" />
                </div>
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
                      className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] ${
                        initialMode === value
                          ? 'border-[#D62818] bg-cardinal-50 ring-1 ring-[#D62818]/50'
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
                    <label htmlFor="auth-seats" className={labelCls}>
                      Passenger seats you can offer
                    </label>
                    <input
                      id="auth-seats"
                      type="number"
                      min={1}
                      max={8}
                      value={seatCapacity}
                      onChange={(e) => setSeatCapacity(Number(e.target.value))}
                      className={`${inputCls} w-28`}
                    />
                  </div>
                </div>
              </Collapse>
            </Collapse>

            <button type="submit" disabled={submitting} className={`${btn('primary')} w-full py-3`}>
              {submitting && <Spinner />}
              {submitting
                ? 'One moment'
                : isRegister
                  ? 'Create account'
                  : 'Sign in'}
            </button>

            {!isRegister && (
              <div className="rounded-xl border border-slate-200 bg-surface-2 p-3">
                <div className="mb-2 text-[11px] font-semibold text-slate-500">
                  Quick demo accounts (password: <span className="font-mono">Cardinal2026!</span>)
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
                      className="rounded-full border border-slate-200 bg-surface px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-[#D62818]/50 hover:text-slate-900"
                    >
                      {demo.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <p className="flex items-center justify-center gap-1.5 pt-1 text-xs text-slate-500 lg:hidden">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              Only @mymail.mapua.edu.ph and @mapua.edu.ph emails work.
            </p>
          </form>
        </main>
      </div>
    </div>
  );
};
