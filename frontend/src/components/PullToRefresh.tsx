import React, { useRef, useState } from 'react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  disabled?: boolean;
  children: React.ReactNode;
}

const PULL_THRESHOLD = 58;
const MAX_PULL = 84;
const RING_RADIUS = 11;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function isInteractiveScrollTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      '.leaflet-container, [role="dialog"], input, textarea, select, [data-no-ptr="true"]'
    )
  );
}

/**
 * Lightweight, Apple-inspired spring Pull-to-Refresh for mobile screens.
 * Uses an orbital Cardinal progress ring with rubber-band drag resistance
 * and stays completely out of the way of maps, dialogs, and scrolling wheels.
 */
export const PullToRefresh: React.FC<PullToRefreshProps> = ({
  onRefresh,
  disabled = false,
  children,
}) => {
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (disabled || refreshing || e.touches.length !== 1) return;
    if (window.scrollY > 2) return;
    if (isInteractiveScrollTarget(e.target)) return;
    startYRef.current = e.touches[0].clientY;
    pullingRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null || refreshing || disabled) return;
    if (window.scrollY > 2) {
      startYRef.current = null;
      setPullPx(0);
      return;
    }
    const deltaY = e.touches[0].clientY - startYRef.current;
    if (deltaY <= 4) {
      if (pullingRef.current) setPullPx(0);
      return;
    }
    pullingRef.current = true;
    // Smooth rubber-band damping
    const damped = Math.min(MAX_PULL, Math.round(Math.pow(deltaY, 0.82) * 1.15));
    setPullPx(damped);
  };

  const handleTouchEnd = async () => {
    const currentPull = pullPx;
    startYRef.current = null;
    pullingRef.current = false;

    if (currentPull >= PULL_THRESHOLD && !refreshing && !disabled) {
      setRefreshing(true);
      setPullPx(48);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullPx(0);
      }
    } else {
      setPullPx(0);
    }
  };

  const progress = Math.min(1, pullPx / PULL_THRESHOLD);
  const indicatorHeight = refreshing ? 52 : pullPx;
  const dashOffset = RING_CIRCUMFERENCE * (1 - Math.max(0.12, progress * 0.88));

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => void handleTouchEnd()}
      onTouchCancel={() => {
        startYRef.current = null;
        pullingRef.current = false;
        if (!refreshing) setPullPx(0);
      }}
      className="relative flex min-w-0 flex-1 flex-col"
    >
      {/* Orbital Apple/Cardinal pull indicator */}
      <div
        aria-hidden={!refreshing && pullPx === 0}
        style={{
          height: `${indicatorHeight}px`,
          opacity: refreshing ? 1 : Math.min(1, pullPx / 32),
          transition: pullingRef.current
            ? 'none'
            : 'height 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
        }}
        className="pointer-events-none flex w-full items-center justify-center overflow-hidden md:hidden"
      >
        <div
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-card"
          style={{
            transform: `scale(${refreshing ? 1 : 0.72 + progress * 0.28})`,
            transition: pullingRef.current
              ? 'none'
              : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <svg
            viewBox="0 0 28 28"
            className={`h-6 w-6 ${refreshing ? 'animate-spin' : ''}`}
            style={
              refreshing
                ? undefined
                : { transform: `rotate(${Math.round(progress * 210 - 90)}deg)` }
            }
          >
            <circle
              cx="14"
              cy="14"
              r={RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="text-slate-300/60 dark:text-white/15"
            />
            <circle
              cx="14"
              cy="14"
              r={RING_RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={refreshing ? RING_CIRCUMFERENCE * 0.28 : dashOffset}
              className="text-hig-accent"
            />
          </svg>
        </div>
      </div>

      {children}
    </div>
  );
};
