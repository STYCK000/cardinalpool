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
const ARM_THRESHOLD = 0.8;

/**
 * Tactile 56px Apple/Grab-style Swipe-to-Complete bar that prevents accidental
 * pocket-taps while driving, with pixel-locked emerald reveal, detent feedback,
 * and an accessible keyboard fallback.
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
  const wasArmedRef = useRef(false);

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
  const isArmed = progress >= ARM_THRESHOLD;

  // Subtle haptic detent tick when crossing the 80% release threshold
  useEffect(() => {
    if (dragging && isArmed && !wasArmedRef.current) {
      try {
        navigator.vibrate?.(12);
      } catch {
        // ignore unsupported vibration
      }
    }
    wasArmedRef.current = isArmed;
  }, [dragging, isArmed]);

  const fireComplete = () => {
    if (disabled || busy) return;
    setCompleted(true);
    setOffsetPx(maxTravel);
    try {
      navigator.vibrate?.(35);
    } catch {
      // ignore unsupported vibration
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
    if (progress >= ARM_THRESHOLD) {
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
  const fillWidth = completed
    ? '100%'
    : `${Math.max(0, offsetPx + THUMB_SIZE + TRACK_PADDING)}px`;
  const defaultLabelOpacity = completed || busy ? 0 : Math.max(0, 1 - progress * 2.2);
  const armedLabelOpacity = completed || busy ? 1 : Math.max(0, (progress - 0.55) / 0.3);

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
      className={`relative flex h-[56px] w-full select-none items-center overflow-hidden rounded-full border p-1 transition-colors duration-300 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] ${
        disabled
          ? 'cursor-not-allowed border-[var(--hig-separator)] bg-surface-2 opacity-60'
          : completed
            ? 'border-emerald-400/50 bg-[#1F8A3B] shadow-[0_8px_22px_rgba(31,138,59,0.34)]'
            : 'border-[#8F161D]/45 bg-gradient-to-r from-[#9E1B22] via-[#781318] to-[#580D11] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_20px_rgba(120,19,24,0.32)]'
      }`}
    >
      {/* Pixel-locked emerald fill that terminates cleanly behind the circular thumb */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#1E7E36] via-[#248A3D] to-[#30C457] shadow-[inset_0_1px_0_rgba(255,255,255,0.26)]"
        style={{
          width: fillWidth,
          opacity: completed ? 1 : offsetPx > 2 ? Math.min(1, 0.35 + progress * 0.9) : 0,
          transition: dragging
            ? 'opacity 120ms ease'
            : 'width 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
        }}
      />

      {/* Layer 1: Idle Label — fades & glides out smoothly before the thumb reaches center */}
      <div
        className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center pl-14 pr-5 text-center"
        style={{
          opacity: defaultLabelOpacity,
          transform: `translate3d(${Math.round(progress * 14)}px, 0, 0)`,
          transition: dragging
            ? 'none'
            : 'opacity 220ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <span className="max-w-full truncate text-[14px] font-bold tracking-[-0.01em] text-white">
          {label}
        </span>
        {sublabel && (
          <span className="max-w-full truncate text-[11px] font-medium text-white/80">
            {sublabel}
          </span>
        )}
      </div>

      {/* Layer 2: Armed / Completed Label — revealed cleanly inside the emerald track left of the thumb */}
      <div
        className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center pl-5 pr-14 text-center"
        style={{
          opacity: armedLabelOpacity,
          transform: `scale(${0.96 + Math.min(1, armedLabelOpacity) * 0.04})`,
          transition: dragging
            ? 'opacity 100ms ease, transform 120ms ease'
            : 'opacity 220ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <span className="max-w-full truncate text-[14px] font-bold tracking-[-0.01em] text-white">
          {busy ? 'Completing trip…' : completed ? 'Arrived at Mapúa!' : 'Release to Complete'}
        </span>
      </div>

      {/* Draggable 48px Thumb */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translate3d(${offsetPx}px, 0, 0) scale(${dragging ? (isArmed ? 1.04 : 0.96) : 1})`,
          transition: dragging
            ? 'box-shadow 150ms ease'
            : 'transform 340ms cubic-bezier(0.22, 1.12, 0.36, 1), box-shadow 200ms ease',
          touchAction: 'none',
        }}
        className={`absolute left-1 top-1 z-20 flex h-[48px] w-[48px] items-center justify-center rounded-full bg-white shadow-[0_3px_12px_rgba(0,0,0,0.28)] ${
          isLocked
            ? 'cursor-not-allowed'
            : dragging
              ? 'cursor-grabbing shadow-[0_6px_18px_rgba(0,0,0,0.36)]'
              : 'cursor-grab'
        }`}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#8F161D]" />
        ) : (
          <div className="relative flex h-5 w-5 items-center justify-center">
            <span
              className="absolute inset-0 flex items-center justify-center -space-x-2 text-[#8F161D] transition-all duration-200"
              style={{
                opacity: completed || isArmed ? 0 : 1,
                transform: completed || isArmed ? 'scale(0.6) rotate(12deg)' : 'scale(1)',
              }}
            >
              <ChevronRight className="h-5 w-5 opacity-45" strokeWidth={2.5} />
              <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
            </span>
            <Check
              className="absolute h-5 w-5 text-[#248A3D] transition-all duration-200"
              strokeWidth={2.8}
              style={{
                opacity: completed || isArmed ? 1 : 0,
                transform: completed || isArmed ? 'scale(1)' : 'scale(0.5) rotate(-18deg)',
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
