import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Loader2 } from 'lucide-react';

interface SwipeToCompleteProps {
  label: string;
  sublabel?: string;
  disabled?: boolean;
  busy?: boolean;
  onComplete: () => void | Promise<void>;
}

const THUMB_SIZE = 48;
const TRACK_PADDING = 4;

/**
 * Tactile 56px Grab/Apple-style Swipe-to-Complete bar that prevents accidental
 * pocket-taps while driving, with an accessible keyboard / tap-and-confirm fallback.
 */
export const SwipeToComplete: React.FC<SwipeToCompleteProps> = ({
  label,
  sublabel,
  disabled = false,
  busy = false,
  onComplete,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [offsetPx, setOffsetPx] = useState(0);
  const [maxTravel, setMaxTravel] = useState(220);
  const [completed, setCompleted] = useState(false);
  const startXRef = useRef(0);
  const startOffsetRef = useRef(0);

  const measureTrack = useCallback(() => {
    const el = trackRef.current;
    if (!el) return 220;
    const travel = Math.max(80, el.clientWidth - THUMB_SIZE - TRACK_PADDING * 2);
    setMaxTravel(travel);
    return travel;
  }, []);

  useEffect(() => {
    measureTrack();
    window.addEventListener('resize', measureTrack);
    return () => window.removeEventListener('resize', measureTrack);
  }, [measureTrack]);

  useEffect(() => {
    if (!busy && completed) {
      const t = window.setTimeout(() => {
        setCompleted(false);
        setOffsetPx(0);
      }, 650);
      return () => window.clearTimeout(t);
    }
  }, [busy, completed]);

  const progress = maxTravel > 0 ? Math.min(1, Math.max(0, offsetPx / maxTravel)) : 0;

  const fireComplete = () => {
    if (disabled || busy) return;
    setCompleted(true);
    setOffsetPx(maxTravel);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(35);
      } catch {
        // ignore unsupported vibration
      }
    }
    void onComplete();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || busy) return;
    const travel = measureTrack();
    setMaxTravel(travel);
    e.currentTarget.setPointerCapture(e.pointerId);
    startXRef.current = e.clientX;
    startOffsetRef.current = offsetPx;
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || disabled || busy) return;
    const delta = e.clientX - startXRef.current;
    const clamped = Math.max(0, Math.min(maxTravel, startOffsetRef.current + delta));
    setOffsetPx(clamped);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    if (progress >= 0.8) {
      fireComplete();
    } else {
      setOffsetPx(0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || busy) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fireComplete();
    }
  };

  const isLocked = disabled || busy;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={isLocked ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-disabled={isLocked}
      onKeyDown={handleKeyDown}
      className={`relative flex h-[56px] w-full select-none items-center overflow-hidden rounded-full border p-1 transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] ${
        disabled
          ? 'cursor-not-allowed border-[var(--hig-separator)] bg-surface-2 opacity-60'
          : completed || progress >= 0.8
            ? 'border-emerald-500/40 bg-emerald-600'
            : 'border-[#8F161D]/40 bg-gradient-to-r from-[#9E1B22] via-[#781318] to-[#580D11] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_8px_20px_rgba(120,19,24,0.32)]'
      }`}
    >
      {/* Progressive emerald reveal fill */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#248A3D] to-[#34C759]"
        style={{
          width: `${Math.min(100, (progress * 100) + (offsetPx > 0 ? 14 : 0))}%`,
          opacity: offsetPx > 4 ? 0.95 : 0,
          transition: dragging ? 'none' : 'width 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms',
        }}
      />

      {/* Centered Label */}
      <div
        className="pointer-events-none relative z-10 flex w-full flex-col items-center justify-center pl-10 pr-4 text-center"
        style={{
          opacity: completed ? 1 : Math.max(0.25, 1 - progress * 0.85),
          transition: dragging ? 'none' : 'opacity 200ms ease',
        }}
      >
        <span className="truncate text-[14px] font-bold tracking-[-0.01em] text-white">
          {busy ? 'Completing trip…' : completed ? 'Arrived at Mapúa!' : label}
        </span>
        {sublabel && !busy && !completed && (
          <span className="truncate text-[11px] font-medium text-white/80">{sublabel}</span>
        )}
      </div>

      {/* Draggable 48px Thumb */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translate3d(${offsetPx}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          touchAction: 'none',
        }}
        className={`absolute left-1 top-1 z-20 flex h-[48px] w-[48px] items-center justify-center rounded-full bg-white text-[#8F161D] shadow-[0_3px_12px_rgba(0,0,0,0.28)] ${
          isLocked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing active:scale-[0.97]'
        }`}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#8F161D]" />
        ) : completed || progress >= 0.8 ? (
          <Check className="h-5 w-5 text-[#248A3D]" strokeWidth={2.6} />
        ) : (
          <span className="flex items-center -space-x-2">
            <ChevronRight className="h-5 w-5 opacity-45" strokeWidth={2.5} />
            <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
          </span>
        )}
      </div>
    </div>
  );
};
