import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { SheetHandle, btn, inputCls } from './ui';

interface DateTimePickerProps {
  id?: string;
  value: string; // YYYY-MM-DDTHH:mm (local)
  onChange: (nextValue: string) => void;
  minDate?: Date;
  minHoursFromNow?: number;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i);
const MERIDIEMS: Array<'AM' | 'PM'> = ['AM', 'PM'];
const WHEEL_ITEM_HEIGHT = 40;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseLocalValue(value: string): Date {
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return new Date(Date.now() + 15 * 60 * 60 * 1000);
}

function formatLocalValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

function to24Hour(hour12: number, isPM: boolean): number {
  if (isPM) return hour12 === 12 ? 12 : hour12 + 12;
  return hour12 === 12 ? 0 : hour12;
}

function computeMinimumDeparture(minDate: Date | undefined, minHoursFromNow: number): Date {
  const raw = minDate ? new Date(minDate.getTime()) : new Date(Date.now() + minHoursFromNow * 60 * 60 * 1000);
  // Round up to the next full minute so the earliest selectable slot strictly satisfies >= 12h
  if (raw.getSeconds() > 0 || raw.getMilliseconds() > 0) {
    raw.setMinutes(raw.getMinutes() + 1, 0, 0);
  } else {
    raw.setSeconds(0, 0);
  }
  return raw;
}

interface ScrollWheelColumnProps<T extends string | number> {
  items: T[];
  value: T;
  onChange: (next: T) => void;
  formatLabel?: (item: T) => string;
  isItemDisabled?: (item: T) => boolean;
  ariaLabel: string;
  accentSelected?: boolean;
  loop?: boolean;
}

const LOOP_COPIES = 5;
const LOOP_MIDDLE_COPY = Math.floor(LOOP_COPIES / 2);

function ScrollWheelColumn<T extends string | number>({
  items,
  value,
  onChange,
  formatLabel = (item) => String(item),
  isItemDisabled,
  ariaLabel,
  accentSelected = false,
  loop = false,
}: ScrollWheelColumnProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const isUserScrollingRef = useRef(false);
  const isRecenteringRef = useRef(false);

  const baseLen = items.length;
  const shouldLoop = loop && baseLen > 1;
  const copies = shouldLoop ? LOOP_COPIES : 1;
  const middleOffset = shouldLoop ? LOOP_MIDDLE_COPY * baseLen : 0;
  const selectedIdx = Math.max(0, items.indexOf(value));

  const renderedItems = useMemo(() => {
    if (!shouldLoop) return items.map((item, idx) => ({ item, baseIdx: idx, copy: 0 }));
    const out: Array<{ item: T; baseIdx: number; copy: number }> = [];
    for (let c = 0; c < copies; c++) {
      for (let i = 0; i < baseLen; i++) {
        out.push({ item: items[i], baseIdx: i, copy: c });
      }
    }
    return out;
  }, [items, shouldLoop, copies, baseLen]);

  const modBase = (idx: number) => ((idx % baseLen) + baseLen) % baseLen;

  const findNearestValidBaseIndex = (targetBaseIdx: number): number => {
    const clamped = shouldLoop
      ? modBase(targetBaseIdx)
      : Math.max(0, Math.min(baseLen - 1, targetBaseIdx));
    if (!isItemDisabled || !isItemDisabled(items[clamped])) return clamped;
    // Prefer snapping forward to the earliest valid option after the cutoff
    for (let step = 1; step < baseLen; step++) {
      const fwd = clamped + step;
      if (shouldLoop) {
        const idx = modBase(fwd);
        if (!isItemDisabled(items[idx])) return idx;
      } else if (fwd < baseLen && !isItemDisabled(items[fwd])) {
        return fwd;
      }
    }
    if (!shouldLoop) {
      for (let i = clamped - 1; i >= 0; i--) {
        if (!isItemDisabled(items[i])) return i;
      }
    }
    return clamped;
  };

  // Position scroll wheel cleanly when opened or when external preset / clamp changes value
  useEffect(() => {
    const el = listRef.current;
    if (!el || isUserScrollingRef.current) return;
    const targetTop = (middleOffset + selectedIdx) * WHEEL_ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      isRecenteringRef.current = true;
      el.scrollTo({ top: targetTop, behavior: 'auto' });
      window.requestAnimationFrame(() => {
        isRecenteringRef.current = false;
      });
    }
  }, [selectedIdx, middleOffset]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  const recenterIntoMiddleCopy = (el: HTMLDivElement, baseIdx: number) => {
    if (!shouldLoop) return;
    const centeredTop = (middleOffset + baseIdx) * WHEEL_ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - centeredTop) > 2) {
      isRecenteringRef.current = true;
      el.scrollTop = centeredTop;
      window.requestAnimationFrame(() => {
        isRecenteringRef.current = false;
      });
    }
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el || isRecenteringRef.current) return;
    isUserScrollingRef.current = true;

    const totalLen = renderedItems.length;
    let rawIdx = Math.max(0, Math.min(totalLen - 1, Math.round(el.scrollTop / WHEEL_ITEM_HEIGHT)));

    // Seamlessly teleport back toward the middle copy before reaching either edge
    if (shouldLoop) {
      const oneCyclePx = baseLen * WHEEL_ITEM_HEIGHT;
      if (rawIdx < baseLen) {
        isRecenteringRef.current = true;
        el.scrollTop += oneCyclePx * 2;
        rawIdx += baseLen * 2;
        window.requestAnimationFrame(() => {
          isRecenteringRef.current = false;
        });
      } else if (rawIdx >= baseLen * (copies - 1)) {
        isRecenteringRef.current = true;
        el.scrollTop -= oneCyclePx * 2;
        rawIdx -= baseLen * 2;
        window.requestAnimationFrame(() => {
          isRecenteringRef.current = false;
        });
      }
    }

    const baseIdx = shouldLoop ? modBase(rawIdx) : rawIdx;
    const nextItem = items[baseIdx];
    const disabled = nextItem !== undefined && Boolean(isItemDisabled?.(nextItem));

    if (nextItem !== undefined && !disabled && nextItem !== value) {
      onChange(nextItem);
    }

    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      isUserScrollingRef.current = false;
      const finalEl = listRef.current;
      if (!finalEl) return;
      const finalRawIdx = Math.max(
        0,
        Math.min(totalLen - 1, Math.round(finalEl.scrollTop / WHEEL_ITEM_HEIGHT))
      );
      const finalBaseIdx = shouldLoop ? modBase(finalRawIdx) : finalRawIdx;
      const validBaseIdx = findNearestValidBaseIndex(finalBaseIdx);

      if (validBaseIdx === finalBaseIdx) {
        const snapTop = finalRawIdx * WHEEL_ITEM_HEIGHT;
        if (Math.abs(finalEl.scrollTop - snapTop) > 1) {
          finalEl.scrollTo({ top: snapTop, behavior: 'smooth' });
        }
        recenterIntoMiddleCopy(finalEl, validBaseIdx);
      } else {
        const targetRawIdx = shouldLoop ? middleOffset + validBaseIdx : validBaseIdx;
        finalEl.scrollTo({ top: targetRawIdx * WHEEL_ITEM_HEIGHT, behavior: 'smooth' });
      }

      if (items[validBaseIdx] !== undefined && items[validBaseIdx] !== value) {
        onChange(items[validBaseIdx]);
      }
    }, 120);
  };

  const scrollToRawIndex = (rawIdx: number) => {
    const baseIdx = shouldLoop ? modBase(rawIdx) : rawIdx;
    const validBaseIdx = findNearestValidBaseIndex(baseIdx);
    const targetRawIdx = validBaseIdx === baseIdx ? rawIdx : middleOffset + validBaseIdx;
    const el = listRef.current;
    if (el) {
      isUserScrollingRef.current = true;
      el.scrollTo({ top: targetRawIdx * WHEEL_ITEM_HEIGHT, behavior: 'smooth' });
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        isUserScrollingRef.current = false;
        if (listRef.current) {
          recenterIntoMiddleCopy(listRef.current, validBaseIdx);
        }
      }, 260);
    }
    if (items[validBaseIdx] !== undefined && items[validBaseIdx] !== value) {
      onChange(items[validBaseIdx]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      for (let step = 1; step < baseLen; step++) {
        const nextBase = shouldLoop ? modBase(selectedIdx + step) : selectedIdx + step;
        if (!shouldLoop && nextBase >= baseLen) break;
        if (!isItemDisabled?.(items[nextBase])) {
          scrollToRawIndex(middleOffset + selectedIdx + step);
          return;
        }
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      for (let step = 1; step < baseLen; step++) {
        const nextBase = shouldLoop ? modBase(selectedIdx - step) : selectedIdx - step;
        if (!shouldLoop && nextBase < 0) break;
        if (!isItemDisabled?.(items[nextBase])) {
          scrollToRawIndex(middleOffset + selectedIdx - step);
          return;
        }
      }
    }
  };

  return (
    <div
      ref={listRef}
      role="listbox"
      tabIndex={0}
      aria-label={ariaLabel}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
      style={{ WebkitOverflowScrolling: 'touch' }}
      className="no-scrollbar relative z-10 h-[200px] touch-pan-y select-none overflow-y-auto snap-y snap-mandatory rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent/50"
    >
      {/* Top spacer so item 0 centers inside the 200px drum */}
      <div className="h-[80px] shrink-0" aria-hidden />
      {renderedItems.map(({ item, baseIdx, copy }, rawIdx) => {
        const circularDist = shouldLoop
          ? Math.min(Math.abs(baseIdx - selectedIdx), baseLen - Math.abs(baseIdx - selectedIdx))
          : Math.abs(baseIdx - selectedIdx);
        const isSelected = circularDist === 0;
        const disabled = Boolean(isItemDisabled?.(item));
        return (
          <button
            key={`${copy}-${String(item)}`}
            type="button"
            role="option"
            disabled={disabled}
            aria-disabled={disabled}
            aria-selected={isSelected && copy === (shouldLoop ? LOOP_MIDDLE_COPY : 0)}
            onClick={() => {
              if (!disabled) scrollToRawIndex(rawIdx);
            }}
            className={`flex h-[40px] w-full snap-center items-center justify-center tabular-nums transition-all duration-150 ${
              disabled
                ? 'cursor-not-allowed font-display text-[15px] font-normal text-slate-400/25 line-through decoration-slate-400/30'
                : isSelected
                  ? accentSelected
                    ? 'font-display text-[20px] font-bold tracking-tight text-hig-accent'
                    : 'font-display text-[24px] font-bold text-hig-label'
                  : circularDist === 1
                    ? 'cursor-pointer font-display text-[17px] font-medium text-slate-500/80'
                    : 'cursor-pointer font-display text-[14px] font-normal text-slate-400/45'
            }`}
          >
            {formatLabel(item)}
          </button>
        );
      })}
      {/* Bottom spacer so last item centers inside the 200px drum */}
      <div className="h-[80px] shrink-0" aria-hidden />
    </div>
  );
}

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  id,
  value,
  onChange,
  minDate,
  minHoursFromNow = 12,
}) => {
  const selectedDate = useMemo(() => parseLocalValue(value), [value]);
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  const effectiveMin = useMemo(
    () => computeMinimumDeparture(minDate, minHoursFromNow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minDate, minHoursFromNow, nowTick]
  );

  // Refresh the 12-hour cutoff whenever the picker opens and every 30s while open
  useEffect(() => {
    if (!open) return;
    setNowTick(Date.now());
    const interval = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, [open]);

  // Auto-clamp if current value ever falls below the live 12-hour minimum
  useEffect(() => {
    if (selectedDate.getTime() < effectiveMin.getTime()) {
      onChange(formatLocalValue(effectiveMin));
    }
  }, [selectedDate, effectiveMin, onChange]);

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setNowTick(Date.now());
        const mobile = window.innerWidth < 640;
        setIsMobileSheet(mobile);
        if (!mobile && containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const spaceBelow = window.innerHeight - rect.bottom;
          const spaceAbove = rect.top;
          setOpenAbove(spaceBelow < 400 && spaceAbove > spaceBelow);
        }
      }
      return next;
    });
  };

  useEffect(() => {
    setViewYear(selectedDate.getFullYear());
    setViewMonth(selectedDate.getMonth());
  }, [selectedDate]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!isMobileSheet && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isMobileSheet]);

  const today = useMemo(() => startOfDay(new Date(nowTick)), [nowTick]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{ date: Date; inMonth: boolean }> = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      cells.push({
        date: new Date(viewYear, viewMonth - 1, daysInPrevMonth - i),
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        date: new Date(viewYear, viewMonth, d),
        inMonth: true,
      });
    }
    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      cells.push({
        date: new Date(viewYear, viewMonth + 1, d),
        inMonth: false,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const hours24 = selectedDate.getHours();
  const isPM = hours24 >= 12;
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minute = selectedDate.getMinutes();

  const clampToMinimum = (candidate: Date): Date => {
    if (candidate.getTime() < effectiveMin.getTime()) {
      return new Date(effectiveMin.getTime());
    }
    return candidate;
  };

  const isMeridiemDisabled = (meridiem: 'AM' | 'PM'): boolean => {
    const maxHour = meridiem === 'AM' ? 11 : 23;
    const latestInMeridiem = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      maxHour,
      59,
      0,
      0
    );
    return latestInMeridiem.getTime() < effectiveMin.getTime();
  };

  const isHour12Disabled = (h12: number): boolean => {
    const h24 = to24Hour(h12, isPM);
    const latestInHour = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      h24,
      59,
      0,
      0
    );
    return latestInHour.getTime() < effectiveMin.getTime();
  };

  const isMinuteDisabled = (m: number): boolean => {
    const candidate = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      hours24,
      m,
      0,
      0
    );
    return candidate.getTime() < effectiveMin.getTime();
  };

  const updateDatePart = (day: Date) => {
    const next = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      selectedDate.getHours(),
      selectedDate.getMinutes()
    );
    onChange(formatLocalValue(clampToMinimum(next)));
  };

  const updateHour12 = (nextHour12: number) => {
    const next24 = to24Hour(nextHour12, isPM);
    const next = new Date(selectedDate);
    next.setHours(next24);
    onChange(formatLocalValue(clampToMinimum(next)));
  };

  const updateMeridiem = (target: 'AM' | 'PM') => {
    const targetPM = target === 'PM';
    if (targetPM === isPM) return;
    const next = new Date(selectedDate);
    next.setHours(targetPM ? hours24 + 12 : hours24 - 12);
    onChange(formatLocalValue(clampToMinimum(next)));
  };

  const updateMinute = (nextMin: number) => {
    const wrapped = ((nextMin % 60) + 60) % 60;
    const next = new Date(selectedDate);
    next.setMinutes(wrapped);
    onChange(formatLocalValue(clampToMinimum(next)));
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const applyEarliestValid = () => {
    const earliest = computeMinimumDeparture(minDate, minHoursFromNow);
    onChange(formatLocalValue(earliest));
  };

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const earliestShortLabel = `${effectiveMin.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })}, ${effectiveMin.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;

  const formattedDisplay = `${selectedDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })} · ${selectedDate.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;

  const pickerBody = (
    <>
      <div className="grid grid-cols-1 divide-y divide-[var(--hig-separator)] sm:grid-cols-[1.12fr_1fr] sm:divide-x sm:divide-y-0">
        {/* Calendar Pane */}
        <div className="p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-display text-sm font-bold tracking-[-0.02em] text-hig-label">
              {monthLabel}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label sm:h-7 sm:w-7"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label sm:h-7 sm:w-7"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {calendarCells.map(({ date, inMonth }) => {
              // Day is disabled if even 11:59 PM on that day is still before the 12-hour minimum
              const isDisabled = endOfDay(date).getTime() < effectiveMin.getTime();
              const isSelected = isSameDay(date, selectedDate);
              const isToday = isSameDay(date, today);
              return (
                <button
                  key={date.toISOString()}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => updateDatePart(date)}
                  className={`flex h-9 w-full items-center justify-center rounded-lg tabular-nums transition sm:h-8 ${
                    isSelected
                      ? 'bg-gradient-to-b from-[#9E1B22] to-[#6E1117] font-bold text-white shadow-sm'
                      : isDisabled
                        ? 'cursor-not-allowed text-slate-400/25 line-through decoration-slate-400/25'
                        : inMonth
                          ? 'cursor-pointer font-medium text-hig-label hover:bg-surface-2'
                          : 'cursor-pointer text-slate-400 hover:bg-surface-2'
                  } ${isToday && !isSelected ? 'ring-1 ring-inset ring-slate-400/50' : ''}`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Time Wheel with 12-Hour Cutoff Enforcement */}
        <div className="flex flex-col justify-between p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-hig-label">
              <Clock className="h-3.5 w-3.5 text-hig-accent" />
              Time
            </span>
            <span className="text-[11px] font-medium tabular-nums text-slate-400">
              Min {earliestShortLabel}
            </span>
          </div>

          {/* Three Snap-Scrolling Drums with Center Highlight Band & Edge Fade */}
          <div className="relative mx-auto w-full max-w-[244px]">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-1/2 z-0 h-[40px] -translate-y-1/2 rounded-xl border border-hig-accent/30 bg-surface-2/95 shadow-inner"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 z-20 h-14 bg-gradient-to-b from-surface via-surface/75 to-transparent"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-14 bg-gradient-to-t from-surface via-surface/75 to-transparent"
            />

            <div className="grid grid-cols-[1fr_auto_1fr_1fr] items-center px-1">
              <ScrollWheelColumn
                items={HOURS_12}
                value={hour12}
                onChange={updateHour12}
                formatLabel={pad2}
                isItemDisabled={isHour12Disabled}
                ariaLabel="Departure hour"
                loop
              />
              <span
                aria-hidden
                className="relative z-10 px-0.5 font-display text-xl font-bold text-slate-400"
              >
                :
              </span>
              <ScrollWheelColumn
                items={MINUTES_60}
                value={minute}
                onChange={updateMinute}
                formatLabel={pad2}
                isItemDisabled={isMinuteDisabled}
                ariaLabel="Departure minute"
                loop
              />
              <ScrollWheelColumn
                items={MERIDIEMS}
                value={isPM ? 'PM' : 'AM'}
                onChange={updateMeridiem}
                isItemDisabled={isMeridiemDisabled}
                ariaLabel="AM or PM"
                accentSelected
              />
            </div>
          </div>

          <div className="mt-3 flex items-center justify-center gap-1.5">
            {[
              { label: '7:00 AM', h: 7, m: 0 },
              { label: '8:30 AM', h: 8, m: 30 },
              { label: '1:00 PM', h: 13, m: 0 },
            ].map((preset) => {
              const presetDate = new Date(
                selectedDate.getFullYear(),
                selectedDate.getMonth(),
                selectedDate.getDate(),
                preset.h,
                preset.m,
                0,
                0
              );
              const presetDisabled = presetDate.getTime() < effectiveMin.getTime();
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={presetDisabled}
                  onClick={() => {
                    if (!presetDisabled) onChange(formatLocalValue(presetDate));
                  }}
                  className={`whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    presetDisabled
                      ? 'cursor-not-allowed border-slate-200/50 bg-surface-2/40 text-slate-400/45 line-through'
                      : 'cursor-pointer border-[var(--hig-separator)] bg-surface-2 text-slate-600 hover:border-hig-accent/50 hover:text-hig-label'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--hig-separator)] bg-surface-2/60 px-4 py-3">
        <button
          type="button"
          onClick={applyEarliestValid}
          className="min-h-[36px] cursor-pointer py-1 text-[13px] font-semibold text-hig-accent transition hover:underline"
        >
          {minDate ? 'Earliest Allowed' : `Earliest (+${minHoursFromNow}h)`}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={btn('primary', 'sm')}
        >
          Done
        </button>
      </div>
    </>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleOpen}
        className={`${inputCls} flex cursor-pointer items-center justify-between gap-2 text-left`}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <CalendarClock className="h-4 w-4 shrink-0 text-hig-accent" />
          <span className="truncate font-medium tabular-nums text-hig-label">{formattedDisplay}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        (isMobileSheet ? (
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Choose departure date and time"
              className="fixed inset-0 z-[80] flex items-end bg-black/65 backdrop-blur-sm animate-overlay-in"
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div className="max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[var(--hig-separator)] bg-hig-elevated pb-[max(8px,env(safe-area-inset-bottom))] shadow-hig-sheet animate-sheet-in">
                <div className="sticky top-0 z-30 border-b border-[var(--hig-separator)] bg-hig-elevated">
                  <SheetHandle />
                  <div className="flex items-center justify-between px-4 pb-3 pt-1">
                    <div>
                      <div className="hig-headline text-hig-label">Departure Time</div>
                      <div className="text-[12px] tabular-nums text-slate-500">{formattedDisplay}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close"
                      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>
                {pickerBody}
              </div>
            </div>,
            document.body
          )
        ) : (
          <div
            role="dialog"
            aria-label="Choose departure date and time"
            className={`absolute left-0 right-0 z-40 overflow-hidden rounded-[20px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-fade-in sm:w-[512px] ${
              openAbove ? 'bottom-full mb-2' : 'top-full mt-2'
            }`}
          >
            {pickerBody}
          </div>
        ))}
    </div>
  );
};
