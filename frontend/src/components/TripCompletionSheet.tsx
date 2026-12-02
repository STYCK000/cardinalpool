import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  MessageSquareText,
  Star,
  Ticket,
  Wallet,
} from 'lucide-react';
import { Trip, TripBookingItem } from '../types';
import { apiRequest } from '../services/api';
import { TicketBadge } from './TicketBadge';
import { Spinner, btn } from './ui';

interface TripCompletionSheetProps {
  trip: Trip;
  completedBookings: TripBookingItem[];
  totalTicketsEarned: number;
  totalPayoutPhp: number;
  onDone: () => void;
  onOpenWallet: () => void;
}

interface RiderFeedbackDraft {
  stars: number;
  tags: string[];
  note: string;
}

interface SubmittedRiderFeedback {
  stars: number;
  tags: string[];
  note: string;
}

const POSITIVE_RIDER_TAGS = [
  'Ready at pick-up',
  'Punctual',
  'Friendly & respectful',
  'Great communication',
  'Considerate',
];

const CONSTRUCTIVE_RIDER_TAGS = [
  'Late at pick-up',
  'Hard to reach',
  'Wrong pin spot',
  'Delayed stop',
  'Needs courtesy',
];

const STAR_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Fair',
  3: 'Good',
  4: 'Great rider',
  5: 'Excellent rider',
};

function getInitials(name?: string | null): string {
  const parts = (name || 'Mapúa Rider').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getFirstName(name?: string | null): string {
  return (name || 'Rider').trim().split(/\s+/)[0] || 'Rider';
}

export const TripCompletionSheet: React.FC<TripCompletionSheetProps> = ({
  trip,
  completedBookings,
  totalTicketsEarned,
  totalPayoutPhp,
  onDone,
  onOpenWallet,
}) => {
  const [selectedBookingId, setSelectedBookingId] = useState<string>(
    () => completedBookings[0]?.id || ''
  );
  const [draftsByBooking, setDraftsByBooking] = useState<Record<string, RiderFeedbackDraft>>({});
  const [submittedByBooking, setSubmittedByBooking] = useState<
    Record<string, SubmittedRiderFeedback>
  >({});
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [ratingBusy, setRatingBusy] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const activeBooking = useMemo(
    () => completedBookings.find((b) => b.id === selectedBookingId) || completedBookings[0] || null,
    [completedBookings, selectedBookingId]
  );

  const ratedCount = useMemo(
    () => completedBookings.filter((b) => Boolean(submittedByBooking[b.id])).length,
    [completedBookings, submittedByBooking]
  );

  const nextUnratedBooking = useMemo(
    () =>
      completedBookings.find(
        (b) => b.id !== activeBooking?.id && !submittedByBooking[b.id]
      ) || null,
    [activeBooking?.id, completedBookings, submittedByBooking]
  );

  const activeDraft: RiderFeedbackDraft = activeBooking
    ? draftsByBooking[activeBooking.id] || { stars: 0, tags: [], note: '' }
    : { stars: 0, tags: [], note: '' };

  const activeSubmitted = activeBooking ? submittedByBooking[activeBooking.id] : undefined;

  const updateDraft = (bookingId: string, updater: (cur: RiderFeedbackDraft) => RiderFeedbackDraft) => {
    setDraftsByBooking((prev) => {
      const cur = prev[bookingId] || { stars: 0, tags: [], note: '' };
      return { ...prev, [bookingId]: updater(cur) };
    });
  };

  const handleSelectStars = (bookingId: string, starVal: number) => {
    setRatingError(null);
    updateDraft(bookingId, (cur) => {
      const wasLow = cur.stars > 0 && cur.stars <= 3;
      const isLow = starVal <= 3;
      // Clear incompatible quick-tags if crossing between praise (4-5) and constructive (1-3)
      const nextTags = cur.stars > 0 && wasLow !== isLow ? [] : cur.tags;
      return { ...cur, stars: starVal, tags: nextTags };
    });
  };

  const handleToggleTag = (bookingId: string, tag: string) => {
    setRatingError(null);
    updateDraft(bookingId, (cur) => {
      const exists = cur.tags.includes(tag);
      return {
        ...cur,
        tags: exists ? cur.tags.filter((t) => t !== tag) : [...cur.tags, tag],
      };
    });
  };

  const handleSubmitRiderFeedback = async (booking: TripBookingItem) => {
    const draft = draftsByBooking[booking.id] || { stars: 0, tags: [], note: '' };
    if (draft.stars < 1) {
      setRatingError(`Select a star rating for ${getFirstName(booking.rider_name)} first.`);
      return;
    }

    const trimmedNote = draft.note.trim();
    const combinedComment = [
      draft.tags.length > 0 ? draft.tags.join(' · ') : '',
      trimmedNote,
    ]
      .filter(Boolean)
      .join(' — ');

    setRatingBusy(booking.id);
    setRatingError(null);
    try {
      await apiRequest('/ratings', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: booking.id,
          stars: draft.stars,
          comment: combinedComment || undefined,
        }),
      });
      setSubmittedByBooking((prev) => ({
        ...prev,
        [booking.id]: {
          stars: draft.stars,
          tags: draft.tags,
          note: trimmedNote,
        },
      }));
    } catch (err) {
      setRatingError((err as Error).message || 'Could not save feedback. Please try again.');
    } finally {
      setRatingBusy(null);
    }
  };

  const displayStars = hoverStars || activeDraft.stars;
  const availableTags =
    activeDraft.stars > 0 && activeDraft.stars <= 3
      ? CONSTRUCTIVE_RIDER_TAGS
      : POSITIVE_RIDER_TAGS;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-stretch justify-center bg-black/65 backdrop-blur-md animate-overlay-in sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-complete-title"
    >
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:h-auto sm:max-h-[92dvh] sm:max-w-lg sm:rounded-[24px] sm:border sm:border-[var(--hig-separator)]">
        <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-[max(20px,env(safe-area-inset-top))] sm:px-6 sm:pt-6">
          {/* Header celebration */}
          <div className="text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-[#30D158]">
              <CheckCircle2 className="h-7 w-7" strokeWidth={2.2} />
            </span>
            <h2 id="trip-complete-title" className="mt-2.5 hig-title-2 text-hig-label">
              Arrived at Mapúa Intramuros
            </h2>
            <p className="mt-1 text-[13.5px] text-slate-500">
              {trip.origin_name} → 658 Muralla St · Held tickets released to your wallet.
            </p>
          </div>

          {/* Payout summary banner */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[18px] border border-[var(--hig-separator)] bg-surface-2 p-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500">
                <Ticket className="h-4 w-4 text-hig-gold" />
                Tickets Earned
              </div>
              <div className="mt-1 font-display text-[26px] font-bold leading-none tabular-nums text-hig-label">
                +{totalTicketsEarned}
              </div>
            </div>
            <div className="rounded-[18px] border border-emerald-500/25 bg-emerald-500/10 p-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
                <Wallet className="h-4 w-4" />
                Cash-Out Value
              </div>
              <div className="mt-1 font-display text-[26px] font-bold leading-none tabular-nums text-emerald-800 dark:text-[#30D158]">
                ₱{totalPayoutPhp.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Per-Rider Feedback System (by person) */}
          {completedBookings.length > 0 && activeBooking && (
            <section aria-labelledby="rider-feedback-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="rider-feedback-heading"
                  className="text-[13.5px] font-semibold text-hig-label"
                >
                  Passenger Feedback
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums ${
                    ratedCount === completedBookings.length
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#30D158]'
                      : 'bg-surface-2 text-slate-500'
                  }`}
                >
                  {ratedCount === completedBookings.length && <Check className="h-3 w-3" />}
                  {ratedCount} of {completedBookings.length} rated
                </span>
              </div>

              {/* Person-by-Person Rider Selector Strip */}
              {completedBookings.length > 1 && (
                <div
                  role="tablist"
                  aria-label="Select passenger to rate"
                  className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
                >
                  {completedBookings.map((b) => {
                    const isSelected = b.id === activeBooking.id;
                    const done = submittedByBooking[b.id];
                    return (
                      <button
                        key={b.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => {
                          setSelectedBookingId(b.id);
                          setHoverStars(0);
                          setRatingError(null);
                        }}
                        className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition active:scale-[0.97] ${
                          isSelected
                            ? 'border-hig-accent/45 bg-hig-accent-tint text-hig-accent shadow-sm'
                            : 'border-[var(--hig-separator)] bg-surface-2/80 text-slate-500 hover:text-hig-label'
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                            done
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-[#30D158]'
                              : isSelected
                                ? 'bg-hig-accent-fill text-white'
                                : 'bg-surface-3 text-hig-label'
                          }`}
                        >
                          {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.6} /> : getInitials(b.rider_name)}
                        </span>
                        <span className="max-w-[110px] truncate">{getFirstName(b.rider_name)}</span>
                        {done && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums text-amber-700 dark:text-[#FFD60A]">
                            <Star className="h-3 w-3 fill-current" />
                            {done.stars}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Focused Per-Person Feedback Card */}
              <div className="rounded-[20px] border border-[var(--hig-separator)] bg-surface-2/60 p-4">
                {/* Rider identity header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#9E1B22] to-[#5C0D12] font-display text-[13px] font-bold text-white shadow-sm">
                      {getInitials(activeBooking.rider_name)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-semibold text-hig-label">
                        {activeBooking.rider_name || 'Mapúa Rider'}
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-slate-500">
                        {activeBooking.rider_department ? `${activeBooking.rider_department} · ` : ''}
                        {activeBooking.pickup_label} · {activeBooking.seats_booked} seat
                        {activeBooking.seats_booked > 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <TicketBadge color={activeBooking.ticket_color} size="sm" />
                    <span className="text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-[#30D158]">
                      +{activeBooking.tickets_escrowed} tickets
                    </span>
                  </div>
                </div>

                {activeSubmitted ? (
                  <div className="mt-4 space-y-3 rounded-[14px] border border-emerald-500/25 bg-emerald-500/10 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-800 dark:text-[#30D158]">
                        <CheckCircle2 className="h-4 w-4" />
                        Feedback saved for {getFirstName(activeBooking.rider_name)}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[13px] font-bold tabular-nums text-amber-700 dark:text-[#FFD60A]">
                        <Star className="h-3.5 w-3.5 fill-current" />
                        {activeSubmitted.stars}/5
                      </span>
                    </div>

                    {activeSubmitted.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {activeSubmitted.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-emerald-500/25 bg-hig-elevated/80 px-2.5 py-0.5 text-[11.5px] font-medium text-hig-label"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {activeSubmitted.note && (
                      <p className="text-[12.5px] leading-relaxed text-slate-600 dark:text-[#D1D1D6]">
                        &ldquo;{activeSubmitted.note}&rdquo;
                      </p>
                    )}

                    {nextUnratedBooking && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBookingId(nextUnratedBooking.id);
                          setHoverStars(0);
                          setRatingError(null);
                        }}
                        className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-hig-elevated px-3.5 py-2 text-[13px] font-semibold text-hig-accent shadow-sm ring-1 ring-[var(--hig-separator)] transition hover:bg-surface-2 active:scale-[0.98]"
                      >
                        Rate Next: {getFirstName(nextUnratedBooking.rider_name)}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 space-y-3.5 border-t border-[var(--hig-separator)] pt-3.5">
                    {ratingError && (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-[12px] border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        {ratingError}
                      </div>
                    )}

                    {/* 1–5 Gold Star Selector */}
                    <div className="text-center">
                      <div
                        className="flex items-center justify-center gap-1"
                        role="group"
                        aria-label={`Rate ${activeBooking.rider_name}`}
                      >
                        {[1, 2, 3, 4, 5].map((starVal) => {
                          const active = displayStars >= starVal;
                          return (
                            <button
                              key={starVal}
                              type="button"
                              disabled={ratingBusy === activeBooking.id}
                              onMouseEnter={() => setHoverStars(starVal)}
                              onMouseLeave={() => setHoverStars(0)}
                              onClick={() => handleSelectStars(activeBooking.id, starVal)}
                              aria-label={`Rate ${getFirstName(activeBooking.rider_name)} ${starVal} star${starVal > 1 ? 's' : ''}`}
                              className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition hover:scale-105 hover:bg-hig-elevated active:scale-90 disabled:opacity-50"
                            >
                              <Star
                                className={`h-6 w-6 transition-colors ${
                                  active
                                    ? 'fill-[#F59E0B] text-[#F59E0B] dark:fill-[#FFD60A] dark:text-[#FFD60A]'
                                    : 'text-slate-400/55 dark:text-slate-500/60'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-1 text-[12px] font-semibold text-amber-700 dark:text-[#FFD60A]">
                        {displayStars > 0
                          ? `${displayStars}/5 · ${STAR_LABELS[displayStars]}`
                          : `Tap a star to rate ${getFirstName(activeBooking.rider_name)}`}
                      </div>
                    </div>

                    {/* Context-aware 1-tap feedback tags */}
                    <div className="space-y-1.5">
                      <div className="text-[11.5px] font-medium text-slate-500">
                        {activeDraft.stars > 0 && activeDraft.stars <= 3
                          ? `What could ${getFirstName(activeBooking.rider_name)} improve?`
                          : `What stood out about ${getFirstName(activeBooking.rider_name)}?`}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {availableTags.map((tag) => {
                          const selected = activeDraft.tags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => handleToggleTag(activeBooking.id, tag)}
                              className={`min-h-[32px] cursor-pointer rounded-full border px-3 py-1 text-[12px] font-medium transition active:scale-[0.97] ${
                                selected
                                  ? 'border-hig-accent bg-hig-accent-tint text-hig-accent'
                                  : 'border-[var(--hig-separator)] bg-hig-elevated text-slate-500 hover:text-hig-label'
                              }`}
                            >
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Per-Rider Written Feedback Note */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11.5px] font-medium text-slate-500">
                        <label
                          htmlFor={`rider-feedback-note-${activeBooking.id}`}
                          className="inline-flex items-center gap-1"
                        >
                          <MessageSquareText className="h-3.5 w-3.5" />
                          Feedback for {getFirstName(activeBooking.rider_name)} (optional)
                        </label>
                        {activeDraft.note.length > 0 && (
                          <span className="tabular-nums text-[11px] text-slate-400">
                            {activeDraft.note.length}/240
                          </span>
                        )}
                      </div>
                      <textarea
                        id={`rider-feedback-note-${activeBooking.id}`}
                        rows={2}
                        maxLength={240}
                        value={activeDraft.note}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateDraft(activeBooking.id, (cur) => ({ ...cur, note: val }));
                        }}
                        placeholder={`Share how the pick-up & ride went with ${getFirstName(activeBooking.rider_name)}…`}
                        className="w-full resize-none rounded-[12px] border border-[var(--hig-separator)] bg-hig-elevated px-3 py-2 text-[16px] text-hig-label placeholder:text-slate-400 transition focus:border-hig-accent focus:outline-none focus:ring-[3px] focus:ring-[var(--hig-accent-ring)] sm:text-[13.5px]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={activeDraft.stars < 1 || ratingBusy === activeBooking.id}
                      onClick={() => handleSubmitRiderFeedback(activeBooking)}
                      className={`${btn('primary', 'sm')} min-h-[44px] w-full`}
                    >
                      {ratingBusy === activeBooking.id ? (
                        <Spinner />
                      ) : (
                        <>Submit Feedback for {getFirstName(activeBooking.rider_name)}</>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Bottom CTAs */}
        <div className="flex items-center gap-2.5 border-t border-[var(--hig-separator)] bg-hig-elevated px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:pb-4">
          <button
            type="button"
            onClick={onOpenWallet}
            className={`${btn('secondary')} min-h-[48px] shrink-0 px-4`}
          >
            <Wallet className="h-4 w-4" />
            Wallet
          </button>
          <button
            type="button"
            onClick={onDone}
            className={`${btn('primary')} min-h-[48px] flex-1`}
          >
            Done — Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};
