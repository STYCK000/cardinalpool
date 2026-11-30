import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, X } from 'lucide-react';
import { btn, inputCls } from './ui';

interface DateTimePickerProps {
  id?: string;
  value: string; // YYYY-MM-DDTHH:mm (local)
  onChange: (nextValue: string) => void;
  minDate?: Date;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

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

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  id,
  value,
  onChange,
  minDate,
}) => {
  const selectedDate = useMemo(() => parseLocalValue(value), [value]);
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const mobile = window.innerWidth < 640;
        setIsMobileSheet(mobile);
        if (!mobile && containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const spaceBelow = window.innerHeight - rect.bottom;
          const spaceAbove = rect.top;
          setOpenAbove(spaceBelow < 380 && spaceAbove > spaceBelow);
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
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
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
  }, [open]);

  const today = useMemo(() => startOfDay(new Date()), []);
  const minDay = useMemo(() => startOfDay(minDate ?? new Date()), [minDate]);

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

  const updateDatePart = (day: Date) => {
    const next = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      selectedDate.getHours(),
      selectedDate.getMinutes()
    );
    onChange(formatLocalValue(next));
  };

  const updateHour12 = (nextHour12: number) => {
    const next24 = isPM
      ? nextHour12 === 12
        ? 12
        : nextHour12 + 12
      : nextHour12 === 12
        ? 0
        : nextHour12;
    const next = new Date(selectedDate);
    next.setHours(next24);
    onChange(formatLocalValue(next));
  };

  const updateMeridiem = (targetPM: boolean) => {
    if (targetPM === isPM) return;
    const next = new Date(selectedDate);
    next.setHours(targetPM ? hours24 + 12 : hours24 - 12);
    onChange(formatLocalValue(next));
  };

  const updateMinute = (nextMin: number) => {
    const wrapped = ((nextMin % 60) + 60) % 60;
    const next = new Date(selectedDate);
    next.setMinutes(wrapped);
    onChange(formatLocalValue(next));
  };

  const stepHour12 = (delta: number) => {
    const nextHour12 = ((((hour12 - 1) + delta) % 12) + 12) % 12 + 1;
    updateHour12(nextHour12);
  };

  const stepMinute = (delta: number) => {
    updateMinute(minute + delta);
  };

  const toggleMeridiem = () => {
    updateMeridiem(!isPM);
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const applyEarliestValid = () => {
    const earliest = new Date(Date.now() + 12.5 * 60 * 60 * 1000);
    earliest.setMinutes(Math.ceil(earliest.getMinutes() / 5) * 5, 0, 0);
    onChange(formatLocalValue(earliest));
  };

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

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
      <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-[1.15fr_1fr] sm:divide-x sm:divide-y-0">
        {/* Calendar Pane */}
        <div className="p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-display text-sm font-bold tracking-[-0.02em] text-slate-900">
              {monthLabel}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900 sm:h-7 sm:w-7"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900 sm:h-7 sm:w-7"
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
              const isDisabled = startOfDay(date) < minDay;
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
                      ? 'bg-gradient-to-b from-[#B5252D] to-[#8C151C] font-bold text-[#EDE8E0] shadow-sm'
                      : isDisabled
                        ? 'cursor-not-allowed text-slate-400/35'
                        : inMonth
                          ? 'font-medium text-slate-900 hover:bg-surface-2'
                          : 'text-slate-400 hover:bg-surface-2'
                  } ${isToday && !isSelected ? 'ring-1 ring-inset ring-slate-400/60' : ''}`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Digital Stepper Time Pane */}
        <div className="flex flex-col justify-center p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Clock className="h-3.5 w-3.5 text-[#9E1B22] dark:text-[#E06C75]" />
              Departure time
            </span>
            <span className="text-[11px] font-medium text-slate-400">HH : MM</span>
          </div>

          <div className="mx-auto w-full max-w-[238px]">
            {/* Up Arrows Row */}
            <div className="mb-1.5 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center text-center">
              <button
                type="button"
                onClick={() => stepHour12(1)}
                aria-label="Increase hour"
                className="mx-auto inline-flex h-9 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-2 hover:text-slate-900 active:scale-95"
              >
                <ChevronUp className="h-5 w-5" strokeWidth={2} />
              </button>
              <span className="w-3" aria-hidden />
              <button
                type="button"
                onClick={() => stepMinute(1)}
                aria-label="Increase minute"
                className="mx-auto inline-flex h-9 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-2 hover:text-slate-900 active:scale-95"
              >
                <ChevronUp className="h-5 w-5" strokeWidth={2} />
              </button>
              <span className="w-2" aria-hidden />
              <button
                type="button"
                onClick={toggleMeridiem}
                aria-label="Toggle AM or PM"
                className="mx-auto inline-flex h-9 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-2 hover:text-slate-900 active:scale-95"
              >
                <ChevronUp className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            {/* Recessed Digital Display Tray */}
            <div className="relative grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center overflow-hidden rounded-xl border border-slate-200 bg-surface-2 px-2 py-3 text-center shadow-inner">
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#C82E36] via-[#9E1B22] to-[#C82E36]"
              />
              <input
                type="text"
                inputMode="numeric"
                aria-label="Hour"
                value={pad2(hour12)}
                onChange={(e) => {
                  const raw = parseInt(e.target.value.replace(/\D/g, ''), 10);
                  if (!Number.isNaN(raw) && raw >= 1 && raw <= 12) updateHour12(raw);
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  stepHour12(e.deltaY < 0 ? 1 : -1);
                }}
                className="w-full bg-transparent text-center font-display text-[28px] font-bold leading-none tabular-nums text-slate-900 focus:outline-none"
              />
              <span
                className="w-3 font-display text-2xl font-bold leading-none text-slate-400"
                aria-hidden
              >
                :
              </span>
              <input
                type="text"
                inputMode="numeric"
                aria-label="Minute"
                value={pad2(minute)}
                onChange={(e) => {
                  const raw = parseInt(e.target.value.replace(/\D/g, ''), 10);
                  if (!Number.isNaN(raw) && raw >= 0 && raw <= 59) updateMinute(raw);
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  stepMinute(e.deltaY < 0 ? 1 : -1);
                }}
                className="w-full bg-transparent text-center font-display text-[28px] font-bold leading-none tabular-nums text-slate-900 focus:outline-none"
              />
              <span className="w-2" aria-hidden />
              <button
                type="button"
                onClick={toggleMeridiem}
                aria-label="Switch AM or PM"
                className="rounded-lg py-1 font-display text-xl font-bold leading-none tracking-tight text-[#9E1B22] transition hover:bg-surface-3 dark:text-[#E87A82]"
              >
                {isPM ? 'PM' : 'AM'}
              </button>
            </div>

            {/* Down Arrows Row */}
            <div className="mt-1.5 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center text-center">
              <button
                type="button"
                onClick={() => stepHour12(-1)}
                aria-label="Decrease hour"
                className="mx-auto inline-flex h-9 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-2 hover:text-slate-900 active:scale-95"
              >
                <ChevronDown className="h-5 w-5" strokeWidth={2} />
              </button>
              <span className="w-3" aria-hidden />
              <button
                type="button"
                onClick={() => stepMinute(-1)}
                aria-label="Decrease minute"
                className="mx-auto inline-flex h-9 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-2 hover:text-slate-900 active:scale-95"
              >
                <ChevronDown className="h-5 w-5" strokeWidth={2} />
              </button>
              <span className="w-2" aria-hidden />
              <button
                type="button"
                onClick={toggleMeridiem}
                aria-label="Toggle AM or PM"
                className="mx-auto inline-flex h-9 w-11 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-2 hover:text-slate-900 active:scale-95"
              >
                <ChevronDown className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-center gap-1.5">
              {[
                { label: '7:00 AM', h: 7, m: 0 },
                { label: '8:30 AM', h: 8, m: 30 },
                { label: '1:00 PM', h: 13, m: 0 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    const next = new Date(selectedDate);
                    next.setHours(preset.h, preset.m, 0, 0);
                    onChange(formatLocalValue(next));
                  }}
                  className="whitespace-nowrap rounded-full border border-slate-200 bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:border-[#9E1B22]/50 hover:text-slate-900"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 bg-surface-2/60 px-4 py-3">
        <button
          type="button"
          onClick={applyEarliestValid}
          className="py-1 text-xs font-semibold text-accent transition hover:underline"
        >
          +12h earliest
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
        className={`${inputCls} flex items-center justify-between gap-2 text-left`}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <CalendarClock className="h-4 w-4 shrink-0 text-[#9E1B22]" />
          <span className="truncate font-medium text-slate-900 tabular-nums">{formattedDisplay}</span>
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
              <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-[24px] border-t border-slate-200 bg-surface shadow-lift animate-sheet-in">
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-surface px-4 py-3">
                  <div>
                    <div className="font-display text-sm font-bold text-slate-900">
                      Choose departure
                    </div>
                    <div className="text-[11px] tabular-nums text-slate-500">{formattedDisplay}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close date picker"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
                  >
                    <X className="h-5 w-5" />
                  </button>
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
            className={`absolute left-0 right-0 z-40 overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-lift animate-fade-in sm:w-[500px] ${
              openAbove ? 'bottom-full mb-2' : 'top-full mt-2'
            }`}
          >
            {pickerBody}
          </div>
        ))}
    </div>
  );
};
