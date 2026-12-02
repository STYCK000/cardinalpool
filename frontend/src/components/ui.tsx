import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, HelpCircle, Loader2, X } from 'lucide-react';

/* ---------- Shared class recipes ---------- */

const btnBase =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.01em] transition duration-150 ease-hig-snappy active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100';

const BTN_VARIANTS = {
  primary: `${btnBase} bg-gradient-to-b from-[#9E1B22] to-[#6E1117] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_rgba(110,17,23,0.34)] hover:from-[#8C161D] hover:to-[#5B0D12] active:from-[#781318] active:to-[#4A0A0E]`,
  secondary: `${btnBase} border border-[var(--hig-separator)] bg-surface-2 text-slate-900 hover:bg-surface-3`,
  success: `${btnBase} bg-[#047857] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:bg-[#065F46] focus-visible:ring-emerald-500`,
  danger: `${btnBase} border border-rose-500/30 bg-rose-500/[0.12] text-rose-700 hover:bg-rose-500/20`,
  gold: `${btnBase} bg-gold-400 text-[#1D1D1F] hover:bg-gold-500`,
  light: `${btnBase} bg-white text-[#1D1D1F] shadow-hig-card hover:bg-[#F2F2F7]`,
  ghost: `${btnBase} text-slate-500 hover:bg-surface-2 hover:text-slate-900`,
} as const;

const BTN_SIZES = {
  sm: 'min-h-[40px] px-4 py-2 text-[13.5px] sm:min-h-[36px] sm:px-3.5 sm:text-[13px]',
  md: 'min-h-[44px] px-5 py-2.5 text-[15px]',
} as const;

export function btn(
  variant: keyof typeof BTN_VARIANTS = 'primary',
  size: keyof typeof BTN_SIZES = 'md'
): string {
  return `${BTN_VARIANTS[variant]} ${BTN_SIZES[size]}`;
}

export const inputCls =
  'w-full min-h-[44px] rounded-[12px] border-[1.5px] border-transparent bg-hig-tertiary px-3.5 py-2.5 text-[16px] text-hig-label placeholder:text-hig-label-secondary transition duration-150 focus:border-hig-accent focus:bg-hig-elevated focus:outline-none focus:ring-[3px] focus:ring-[var(--hig-accent-ring)] disabled:opacity-45 sm:text-[15px]';

export const labelCls = 'mb-1.5 block text-[13px] font-medium tracking-[-0.005em] text-slate-600';

export const cardCls =
  'rounded-[16px] border border-[var(--hig-tile-border,var(--hig-separator))] bg-[image:var(--hig-tile-surface)] bg-hig-elevated shadow-hig-card';

/* ---------- Atmospheric Hero & Auth Backdrops ---------- */

export const CrimsonTrails: React.FC<{ variant?: 'auth' | 'hero' | 'spotlight'; className?: string }> = ({
  variant = 'hero',
  className = '',
}) => {
  const uid = variant;
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden>
      {/* Light-mode warm berry-crimson base matching the dark-mode trajectory shape */}
      <div
        className="absolute inset-0 transition-opacity duration-300 dark:opacity-0"
        style={{
          background:
            variant === 'auth'
              ? 'radial-gradient(circle at 28% 58%, rgba(196, 46, 36, 0.92) 0%, rgba(140, 26, 34, 0.96) 44%, #5B1427 86%)'
              : variant === 'spotlight'
                ? 'radial-gradient(circle at 86% 22%, rgba(226, 86, 42, 0.9) 0%, rgba(158, 27, 34, 0.96) 50%, #581224 100%)'
                : 'radial-gradient(circle at 78% 36%, rgba(226, 86, 42, 0.94) 0%, rgba(164, 30, 32, 0.97) 52%, #5B1427 100%)',
        }}
      />

      {/* Dark-mode velvety crimson-ember wash for spotlight & hero depth */}
      {variant !== 'auth' && (
        <div
          className="absolute inset-0 opacity-0 transition-opacity duration-300 dark:opacity-100"
          style={{
            background:
              variant === 'spotlight'
                ? 'radial-gradient(circle at 86% 20%, rgba(181, 37, 45, 0.36) 0%, rgba(62, 16, 20, 0.58) 48%, #130C0D 100%)'
                : 'radial-gradient(circle at 80% 28%, rgba(181, 37, 45, 0.28) 0%, rgba(44, 13, 16, 0.45) 48%, #0E0B0B 100%)',
          }}
        />
      )}

      {/* Diffused atmospheric glows — same spatial placement in both Dark and Light */}
      <div
        className={
          variant === 'auth'
            ? 'absolute -left-16 top-1/4 h-[420px] w-[420px] rounded-full opacity-45 blur-[110px] dark:opacity-30'
            : 'absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-55 blur-[90px] dark:opacity-40'
        }
        style={{ background: 'radial-gradient(circle, var(--trail-glow-a, #F5B841) 0%, transparent 70%)' }}
      />
      <div
        className={
          variant === 'auth'
            ? 'absolute -bottom-24 left-8 h-80 w-80 rounded-full opacity-35 blur-[110px] dark:opacity-25'
            : 'absolute -bottom-28 left-1/4 h-72 w-96 rounded-full opacity-35 blur-[100px] dark:opacity-25'
        }
        style={{ background: 'radial-gradient(circle, var(--trail-glow-b, #E85A34) 0%, transparent 72%)' }}
      />

      {/* Shared sweeping motion-blur light-trail geometry across Dark & Light */}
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
          <linearGradient id={`trail-grad-a-dark-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9E1B22" stopOpacity="0" />
            <stop offset="42%" stopColor="#9E1B22" stopOpacity="0.8" />
            <stop offset="78%" stopColor="#FF5A45" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#9E1B22" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`trail-grad-b-dark-${uid}`} x1="0%" y1="80%" x2="100%" y2="10%">
            <stop offset="0%" stopColor="#9E170C" stopOpacity="0" />
            <stop offset="48%" stopColor="#9E1B22" stopOpacity="0.55" />
            <stop offset="82%" stopColor="#F5B841" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F5B841" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`trail-grad-a-light-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0" />
            <stop offset="42%" stopColor="#FBBF24" stopOpacity="0.68" />
            <stop offset="78%" stopColor="#FEF3C7" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#FDE68A" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`trail-grad-b-light-${uid}`} x1="0%" y1="80%" x2="100%" y2="10%">
            <stop offset="0%" stopColor="#FB7185" stopOpacity="0" />
            <stop offset="48%" stopColor="#FDBA74" stopOpacity="0.55" />
            <stop offset="82%" stopColor="#FEF9C3" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#FEF9C3" stopOpacity="0" />
          </linearGradient>
        </defs>

        {(['dark', 'light'] as const).map((themeKey) => {
          const isDark = themeKey === 'dark';
          const gradA = `url(#trail-grad-a-${themeKey}-${uid})`;
          const gradB = `url(#trail-grad-b-${themeKey}-${uid})`;
          return (
            <g key={themeKey} className={isDark ? 'hidden dark:inline' : 'inline dark:hidden'}>
              {variant === 'auth' ? (
                <>
                  <path
                    d="M-80 860 C 110 740, 210 600, 360 510 S 540 310, 640 160"
                    stroke={gradA}
                    strokeWidth="24"
                    strokeLinecap="round"
                    filter={`url(#blur-wide-${uid})`}
                    opacity={isDark ? 0.5 : 0.62}
                  />
                  <path
                    d="M-60 885 C 140 765, 240 620, 390 528 S 565 335, 655 180"
                    stroke={gradA}
                    strokeWidth="3"
                    strokeLinecap="round"
                    filter={`url(#blur-mid-${uid})`}
                    opacity={isDark ? 0.75 : 0.85}
                  />
                  <path
                    d="M-40 740 C 125 650, 260 560, 415 440 S 575 245, 635 90"
                    stroke={gradB}
                    strokeWidth="12"
                    strokeLinecap="round"
                    filter={`url(#blur-wide-${uid})`}
                    opacity={isDark ? 0.42 : 0.52}
                  />
                </>
              ) : (
                <>
                  <path
                    d="M220 330 C 420 275, 510 175, 680 140 S 860 85, 990 22"
                    stroke={gradA}
                    strokeWidth="24"
                    strokeLinecap="round"
                    filter={`url(#blur-wide-${uid})`}
                    opacity={isDark ? 0.65 : 0.7}
                  />
                  <path
                    d="M240 335 C 435 282, 520 182, 688 148 S 865 92, 995 28"
                    stroke={gradA}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    filter={`url(#blur-mid-${uid})`}
                  />
                  <path
                    d="M360 320 C 520 250, 620 205, 760 120 S 900 50, 1000 10"
                    stroke={gradB}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                </>
              )}
            </g>
          );
        })}
      </svg>

      {/* Subtle analog film grain */}
      <div className="editorial-grain absolute inset-0 opacity-[0.06]" />
    </div>
  );
};

/* ---------- Small building blocks ---------- */

export const BrandMark: React.FC<{ size?: 'sm' | 'md' | 'lg'; stage?: boolean }> = ({
  size = 'md',
  stage = false,
}) => {
  const dim =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
  return (
    <img
      src="/cardiride-icon.png"
      alt=""
      decoding="sync"
      style={
        stage
          ? {
              filter:
                'brightness(1.12) saturate(1.12) drop-shadow(0 0 1px rgba(253,252,249,0.95)) drop-shadow(0 0 2px rgba(253,252,249,0.65)) drop-shadow(0 8px 18px rgba(0,0,0,0.5))',
            }
          : {
              filter:
                'brightness(1.06) drop-shadow(0 0 0.75px rgba(253,252,249,0.55)) drop-shadow(0 2px 6px rgba(0,0,0,0.28))',
            }
      }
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
  cardinal: 'bg-[#9E1B22]/15 text-[#B81D10] dark:text-[#F4897B] ring-1 ring-inset ring-[#9E1B22]/30',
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
  IN_PROGRESS: { label: 'Live Now', tone: 'green', live: true },
  COMPLETED: { label: 'Completed', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'rose' },
  REFUNDED: { label: 'Released', tone: 'sky' },
  CONFIRMED: { label: 'Confirmed', tone: 'cardinal' },
  BOARDED: { label: 'Picked Up', tone: 'green' },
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
  raised?: boolean;
  onClose: () => void;
}> = ({ type, text, raised = false, onClose }) => (
  <div
    className={`pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4 md:bottom-8 ${
      raised ? 'bottom-[152px]' : 'bottom-28'
    }`}
  >
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-[16px] border px-4 py-3 text-sm shadow-hig-sheet animate-toast-in ${
        type === 'success'
          ? 'border-white/15 bg-[#1C1C1E] text-[#F5F5F7]'
          : 'border-rose-500/40 bg-[#3B1014] text-[#F5F5F7]'
      }`}
    >
      {type === 'success' ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#30D158]" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF453A]" />
      )}
      <p className="flex-1 leading-snug">{text}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="-mr-1.5 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#AEAEB2] transition hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  </div>
);

/* ---------- Custom Editorial Select Menu ---------- */

export interface SelectMenuOption {
  value: string;
  label: string;
  description?: string;
}

interface SelectMenuProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  variant?: 'pill' | 'field' | 'compact';
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  menuClassName?: string;
}

export const SelectMenu: React.FC<SelectMenuProps> = ({
  id,
  ariaLabel,
  value,
  onChange,
  options,
  variant = 'pill',
  placeholder = 'Select an option',
  disabled = false,
  className = '',
  menuClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [focusIdx, setFocusIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setAlignRight(rect.right >= 240 && window.innerWidth - rect.left < 260);
      setFocusIdx(selectedIndex >= 0 ? selectedIndex : 0);
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusIdx((prev) => (options.length === 0 ? -1 : (prev + 1) % options.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusIdx((prev) =>
          options.length === 0 ? -1 : (prev - 1 + options.length) % options.length
        );
      } else if (e.key === 'Enter' && focusIdx >= 0 && options[focusIdx]) {
        e.preventDefault();
        onChange(options[focusIdx].value);
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, focusIdx, options, onChange]);

  const triggerVariantCls =
    variant === 'field'
      ? 'w-full min-h-[44px] justify-between rounded-[12px] border-[1.5px] bg-hig-tertiary px-3.5 py-2.5 text-left text-[15px]'
      : variant === 'compact'
        ? 'min-h-[34px] justify-between gap-1.5 rounded-[10px] border bg-hig-elevated px-2.5 py-1 text-xs font-semibold'
        : 'min-h-[38px] justify-between gap-2 rounded-full border bg-hig-elevated px-3.5 py-1.5 text-[13px] font-semibold';

  const menuWidthCls =
    variant === 'field'
      ? 'inset-x-0 w-full'
      : variant === 'compact'
        ? 'min-w-[5.5rem]'
        : 'min-w-[12rem] max-w-[calc(100vw-2rem)]';

  return (
    <div ref={containerRef} className={`relative ${variant === 'field' ? 'w-full' : 'inline-block'} ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={toggleOpen}
        className={`inline-flex cursor-pointer items-center text-slate-900 transition duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] disabled:cursor-not-allowed disabled:opacity-45 ${triggerVariantCls} ${
          open
            ? 'border-hig-accent bg-hig-elevated ring-[3px] ring-[var(--hig-accent-ring)]'
            : variant === 'field'
              ? 'border-transparent hover:border-slate-300'
              : 'border-[var(--hig-separator)] hover:bg-surface-2'
        }`}
      >
        <span className={`truncate ${selected ? 'text-slate-900' : 'text-slate-400'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-slate-900' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel || placeholder}
          className={`absolute z-50 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-lift animate-fade-in ${menuWidthCls} ${
            variant !== 'field' ? (alignRight ? 'right-0' : 'left-0') : ''
          } ${menuClassName}`}
        >
          {options.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-500">No options available</div>
          ) : (
            options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isFocused = idx === focusIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setFocusIdx(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition ${
                    isSelected
                      ? 'bg-cardinal-50 font-semibold text-slate-900'
                      : isFocused
                        ? 'bg-surface-2 text-slate-900'
                        : 'text-slate-700 hover:bg-surface-2 hover:text-slate-900'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{opt.label}</div>
                    {opt.description && (
                      <div className="mt-0.5 truncate text-[11px] font-normal text-slate-500">
                        {opt.description}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-hig-accent" strokeWidth={2.5} />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

/* ---------- Mobile-First HIG Sheet Drag Handle ---------- */

export const SheetHandle: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex justify-center pb-1 pt-2.5 sm:hidden ${className}`} aria-hidden>
    <span className="h-1 w-10 rounded-full bg-slate-300/90 dark:bg-white/25" />
  </div>
);

/* ---------- Accessible Tap-First Contextual Help Tooltip ---------- */

interface HelpTooltipProps {
  title: string;
  content: string;
  className?: string;
}

export const HelpTooltip: React.FC<HelpTooltipProps> = ({ title, content, className = '' }) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(264, window.innerWidth - 24);
    const idealLeft = rect.left + rect.width / 2 - width / 2;
    const clampedLeft = Math.max(12, Math.min(idealLeft, window.innerWidth - width - 12));
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < 150 && rect.top > 150;
    const top = placeAbove ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left: clampedLeft, placeAbove });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updatePosition();
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  return (
    <span className={`inline-flex items-center ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`About ${title}`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="group -m-2 inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-full p-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)]"
      >
        <span
          className={`inline-flex h-6 w-6 items-center justify-center rounded-full transition duration-150 ${
            open
              ? 'bg-hig-accent-tint text-hig-accent'
              : 'text-slate-400 group-hover:bg-surface-2 group-hover:text-slate-700'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </span>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            style={{
              top: coords.top,
              left: coords.left,
              width: Math.min(276, window.innerWidth - 24),
              transform: coords.placeAbove ? 'translateY(-100%)' : undefined,
            }}
            className="fixed z-[90] rounded-[16px] border border-[var(--hig-separator)] bg-hig-elevated p-3.5 text-left shadow-hig-sheet animate-fade-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="font-display text-[13px] font-semibold tracking-[-0.01em] text-hig-label">
                {title}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="-mr-2 -mt-2 inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-surface-2 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1 text-[13px] leading-[1.45] text-slate-600">{content}</p>
          </div>,
          document.body
        )}
    </span>
  );
};
