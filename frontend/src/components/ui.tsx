import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

/* ---------- Shared class recipes ---------- */

const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.015em] transition duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cardinal-500 focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100';

const BTN_VARIANTS = {
  primary: `${btnBase} bg-[#D62818] text-[#EDE8E0] hover:bg-[#E03626] active:bg-[#B81D10]`,
  secondary: `${btnBase} border border-slate-200 bg-surface-2 text-slate-900 hover:bg-surface-3`,
  success: `${btnBase} bg-emerald-600 text-white hover:bg-emerald-500 focus-visible:ring-emerald-500`,
  danger: `${btnBase} border border-rose-500/30 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20`,
  gold: `${btnBase} bg-gold-400 text-[#0A0909] hover:bg-gold-500`,
  light: `${btnBase} bg-[#EDE8E0] text-[#0A0909] hover:bg-white`,
  ghost: `${btnBase} text-slate-500 hover:bg-surface-2 hover:text-slate-900`,
} as const;

const BTN_SIZES = {
  sm: 'px-3.5 py-1.5 text-[13px]',
  md: 'px-5 py-2.5 text-[14px]',
} as const;

export function btn(
  variant: keyof typeof BTN_VARIANTS = 'primary',
  size: keyof typeof BTN_SIZES = 'md'
): string {
  return `${BTN_VARIANTS[variant]} ${BTN_SIZES[size]}`;
}

export const inputCls =
  'w-full rounded-xl border border-slate-300 bg-surface-2 px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 transition duration-200 hover:border-slate-400 focus:border-[#D62818] focus:outline-none focus:ring-2 focus:ring-[#D62818]/25 disabled:opacity-50 sm:py-2.5 sm:text-[14px]';

export const labelCls = 'mb-1.5 block text-xs font-medium tracking-[-0.01em] text-slate-600';

export const cardCls = 'rounded-[20px] border border-slate-200/90 bg-surface shadow-card';

/* ---------- Atmospheric Hero & Auth Backdrops ---------- */

export const CrimsonTrails: React.FC<{ variant?: 'auth' | 'hero'; className?: string }> = ({
  variant = 'hero',
  className = '',
}) => {
  const uid = variant;
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      {/* Light-mode warm sunset-cardinal gradient */}
      <div
        className="absolute inset-0 transition-opacity duration-300 dark:opacity-0"
        style={{
          background:
            variant === 'auth'
              ? 'radial-gradient(circle at 92% 10%, rgba(245, 184, 65, 0.92) 0%, rgba(224, 82, 46, 0.82) 40%, rgba(164, 32, 34, 0.96) 74%, #5B1427 100%)'
              : 'radial-gradient(circle at 92% 8%, rgba(242, 169, 48, 0.92) 0%, rgba(218, 74, 42, 0.88) 44%, rgba(158, 28, 32, 0.97) 78%, #5B1427 100%)',
        }}
      />

      {/* Dark-mode diffused Cardinal Red atmospheric glows — feathered well before the right edge so Auth blends seamlessly into #0A0909 */}
      <div
        className={
          variant === 'auth'
            ? 'absolute -left-16 top-1/4 hidden h-[420px] w-[420px] rounded-full opacity-30 blur-[110px] dark:block'
            : 'absolute -right-24 -top-24 hidden h-80 w-80 rounded-full opacity-40 blur-[90px] dark:block'
        }
        style={{ background: 'radial-gradient(circle, #D62818 0%, rgba(214,40,24,0) 70%)' }}
      />
      <div
        className={
          variant === 'auth'
            ? 'absolute -bottom-24 left-8 hidden h-80 w-80 rounded-full opacity-25 blur-[110px] dark:block'
            : 'absolute -bottom-28 left-1/4 hidden h-72 w-96 rounded-full opacity-25 blur-[100px] dark:block'
        }
        style={{ background: 'radial-gradient(circle, #9E170C 0%, rgba(158,23,12,0) 72%)' }}
      />

      {/* Motion-blur light trails (Dark) & delicate wave contours (Light) */}
      <svg
        viewBox={variant === 'auth' ? '0 0 700 900' : '0 0 960 320'}
        className="absolute inset-0 h-full w-full animate-trail-drift"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <filter id={`blur-wide-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <filter id={`blur-mid-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <linearGradient id={`trail-grad-a-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D62818" stopOpacity="0" />
            <stop offset="42%" stopColor="#D62818" stopOpacity="0.8" />
            <stop offset="78%" stopColor="#FF5A45" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#D62818" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`trail-grad-b-${uid}`} x1="0%" y1="80%" x2="100%" y2="10%">
            <stop offset="0%" stopColor="#9E170C" stopOpacity="0" />
            <stop offset="48%" stopColor="#D62818" stopOpacity="0.55" />
            <stop offset="82%" stopColor="#F5B841" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F5B841" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`light-wave-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FDFCF9" stopOpacity="0.32" />
            <stop offset="60%" stopColor="#FDE6A2" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FDFCF9" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Dark-mode crimson light trails */}
        <g className="hidden dark:inline">
          {variant === 'auth' ? (
            <>
              <path
                d="M-80 860 C 110 740, 210 600, 360 510 S 540 310, 640 160"
                stroke={`url(#trail-grad-a-${uid})`}
                strokeWidth="24"
                strokeLinecap="round"
                filter={`url(#blur-wide-${uid})`}
                opacity="0.5"
              />
              <path
                d="M-60 885 C 140 765, 240 620, 390 528 S 565 335, 655 180"
                stroke={`url(#trail-grad-a-${uid})`}
                strokeWidth="3"
                strokeLinecap="round"
                filter={`url(#blur-mid-${uid})`}
                opacity="0.75"
              />
              <path
                d="M-40 740 C 125 650, 260 560, 415 440 S 575 245, 635 90"
                stroke={`url(#trail-grad-b-${uid})`}
                strokeWidth="12"
                strokeLinecap="round"
                filter={`url(#blur-wide-${uid})`}
                opacity="0.42"
              />
            </>
          ) : (
            <>
              <path
                d="M220 330 C 420 275, 510 175, 680 140 S 860 85, 990 22"
                stroke={`url(#trail-grad-a-${uid})`}
                strokeWidth="24"
                strokeLinecap="round"
                filter={`url(#blur-wide-${uid})`}
                opacity="0.65"
              />
              <path
                d="M240 335 C 435 282, 520 182, 688 148 S 865 92, 995 28"
                stroke={`url(#trail-grad-a-${uid})`}
                strokeWidth="3.5"
                strokeLinecap="round"
                filter={`url(#blur-mid-${uid})`}
              />
              <path
                d="M360 320 C 520 250, 620 205, 760 120 S 900 50, 1000 10"
                stroke={`url(#trail-grad-b-${uid})`}
                strokeWidth="1.75"
                strokeLinecap="round"
                opacity="0.7"
              />
            </>
          )}
        </g>

        {/* Light-mode delicate layered wave ribbons */}
        <g className="dark:hidden">
          {variant === 'auth' ? (
            <>
              <path
                d="M-40 840 C 100 720, 210 770, 320 650 S 510 530, 680 410"
                stroke={`url(#light-wave-${uid})`}
                strokeWidth="1.4"
              />
              <path
                d="M-40 865 C 110 745, 225 795, 335 675 S 525 555, 695 435"
                stroke={`url(#light-wave-${uid})`}
                strokeWidth="1.2"
              />
              <path
                d="M-40 890 C 120 770, 240 820, 350 700 S 540 580, 710 460"
                stroke={`url(#light-wave-${uid})`}
                strokeWidth="1"
              />
            </>
          ) : (
            <>
              <path
                d="M-30 300 C 110 230, 190 275, 290 195 S 470 120, 620 40"
                stroke={`url(#light-wave-${uid})`}
                strokeWidth="1.5"
              />
              <path
                d="M-10 318 C 125 250, 205 292, 305 212 S 485 138, 635 58"
                stroke={`url(#light-wave-${uid})`}
                strokeWidth="1.2"
              />
              <path
                d="M15 335 C 140 268, 220 310, 320 230 S 500 156, 650 76"
                stroke={`url(#light-wave-${uid})`}
                strokeWidth="1"
              />
            </>
          )}
        </g>
      </svg>

      {/* Subtle analog film grain */}
      <div className="editorial-grain absolute inset-0 opacity-[0.06]" />
    </div>
  );
};

/* ---------- Small building blocks ---------- */

export const BrandMark: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const dim =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  return (
    <img
      src="/cardiride-icon.png"
      alt=""
      decoding="sync"
      className={`shrink-0 object-contain ${dim}`}
    />
  );
};

export const Spinner: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <Loader2 className={`animate-spin ${className}`} aria-hidden />
);

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton rounded-xl ${className}`} aria-hidden />
);

type Tone = 'neutral' | 'cardinal' | 'green' | 'amber' | 'rose' | 'sky';

const TONES: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-slate-600 ring-1 ring-inset ring-slate-200',
  cardinal: 'bg-[#D62818]/15 text-[#B81D10] dark:text-[#F4897B] ring-1 ring-inset ring-[#D62818]/30',
  green: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 ring-1 ring-inset ring-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-900 dark:text-amber-300 ring-1 ring-inset ring-amber-500/30',
  rose: 'bg-rose-500/15 text-rose-800 dark:text-rose-300 ring-1 ring-inset ring-rose-500/30',
  sky: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 ring-1 ring-inset ring-sky-500/30',
};

export const Pill: React.FC<{
  tone?: Tone;
  live?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ tone = 'neutral', live = false, className = '', children }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-[-0.01em] ${TONES[tone]} ${className}`}
  >
    {live && <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />}
    {children}
  </span>
);

const STATUS_META: Record<string, { label: string; tone: Tone; live?: boolean }> = {
  SCHEDULED: { label: 'Scheduled', tone: 'neutral' },
  IN_PROGRESS: { label: 'Live now', tone: 'green', live: true },
  COMPLETED: { label: 'Completed', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'rose' },
  REFUNDED: { label: 'Released', tone: 'sky' },
  CONFIRMED: { label: 'Confirmed', tone: 'cardinal' },
  BOARDED: { label: 'Picked up', tone: 'green' },
  PENDING: { label: 'Pending', tone: 'amber' },
  VERIFIED: { label: 'Verified', tone: 'sky' },
  DISPENSED: { label: 'Dispensed', tone: 'green' },
};

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const meta = STATUS_META[status];
  if (meta) {
    return (
      <Pill tone={meta.tone} live={meta.live}>
        {meta.label}
      </Pill>
    );
  }
  const readable = status.replace(/_/g, ' ').toLowerCase();
  return <Pill>{readable.charAt(0).toUpperCase() + readable.slice(1)}</Pill>;
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ icon, title, children, action }) => (
  <div className={`${cardCls} flex flex-col items-center px-6 py-14 text-center`}>
    <div className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-surface-2 text-slate-500">
      {icon}
    </div>
    <h3 className="mt-4 text-[17px] font-semibold tracking-tight text-slate-900">{title}</h3>
    {children && <p className="mt-1.5 max-w-sm text-[14px] leading-relaxed text-slate-500">{children}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const Toast: React.FC<{
  type: 'success' | 'error';
  text: string;
  onClose: () => void;
}> = ({ type, text, onClose }) => (
  <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 md:bottom-8">
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-lift backdrop-blur-xl animate-toast-in ${
        type === 'success'
          ? 'border-slate-200 bg-[#131111]/95 text-[#EDE8E0]'
          : 'border-rose-500/40 bg-[#2C0B0A]/95 text-[#EDE8E0]'
      }`}
    >
      {type === 'success' ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F4897B]" />
      )}
      <p className="flex-1 leading-snug">{text}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss message"
        className="-mr-1 rounded-md p-0.5 text-[#A8A097] transition hover:bg-white/10 hover:text-[#EDE8E0]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  </div>
);
