import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Car, ChevronRight, MessageSquare, X } from 'lucide-react';
import { TripDirection, TripStatus } from '../types';
import { apiRequest } from '../services/api';
import { formatDepartureCountdown } from '../config/tripPolicies';
import { TripChatPanel } from './TripChatPanel';
import { Pill, Spinner, StatusPill } from './ui';

export interface ChatThreadItem {
  trip_id: string;
  origin_name: string;
  destination_name: string;
  trip_direction?: TripDirection;
  departure_time: string;
  trip_status: TripStatus;
  my_role: 'DRIVER' | 'RIDER';
  driver_name: string;
  rider_count: number;
  last_message?: string | null;
  last_message_at?: string | null;
  last_sender_name?: string | null;
}

interface ChatDrawerProps {
  open: boolean;
  initialTripId: string | null;
  unreadByTrip: Record<string, number>;
  onClose: () => void;
  onMarkTripRead: (tripId: string) => void;
}

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  initialTripId,
  unreadByTrip,
  onClose,
  onMarkTripRead,
}) => {
  const [threads, setThreads] = useState<ChatThreadItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTripId, setActiveTripId] = useState<string | null>(initialTripId);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ threads: ChatThreadItem[] }>('/chat/threads');
      setThreads(res.threads);
    } catch {
      // ignore quietly
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveTripId(initialTripId);
    if (initialTripId) {
      onMarkTripRead(initialTripId);
    }
    void loadThreads();
  }, [open, initialTripId, loadThreads, onMarkTripRead]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeThread = activeTripId
    ? threads.find((t) => t.trip_id === activeTripId) ?? null
    : null;

  const handleOpenThread = (tripId: string) => {
    setActiveTripId(tripId);
    onMarkTripRead(tripId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Trip Messages"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-surface shadow-lift">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {activeTripId && (
              <button
                type="button"
                onClick={() => setActiveTripId(null)}
                aria-label="Back to all conversations"
                className="rounded-full p-1.5 text-slate-600 transition hover:bg-surface-2 hover:text-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <MessageSquare className="h-4 w-4 shrink-0 text-accent" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold tracking-[-0.02em] text-slate-900">
                {activeThread
                  ? activeThread.trip_direction === 'FROM_CAMPUS'
                    ? `Mapúa → ${activeThread.destination_name}`
                    : `${activeThread.origin_name} → Mapúa`
                  : activeTripId
                    ? 'Trip Chat'
                    : 'Trip Messages'}
              </h2>
              {activeThread && (
                <p className="truncate text-[11px] text-slate-500">
                  {activeThread.my_role === 'DRIVER' ? 'You are driving' : `Driver ${activeThread.driver_name}`}
                  {' · '}
                  {activeThread.rider_count} rider{activeThread.rider_count === 1 ? '' : 's'}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close messages"
            className="rounded-full p-1.5 text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        {activeTripId ? (
          <div className="flex flex-1 flex-col overflow-hidden p-3">
            <TripChatPanel
              key={activeTripId}
              tripId={activeTripId}
              isDriver={activeThread?.my_role === 'DRIVER'}
            />
          </div>
        ) : loading ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-xs text-slate-500">
            <Spinner className="h-4 w-4" />
            Loading your trip chats...
          </div>
        ) : threads.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-surface-2 text-slate-400">
              <Car className="h-5 w-5" />
            </span>
            <p className="font-display text-sm font-bold text-slate-900">No active trip chats yet</p>
            <p className="text-xs leading-relaxed text-slate-500">
              Once you book a seat or post a carpool trip, your private driver–rider group chat will appear right here.
            </p>
          </div>
        ) : (
          <div className="flex-1 divide-y divide-slate-200/80 overflow-y-auto">
            {threads.map((t) => {
              const unread = unreadByTrip[t.trip_id] || 0;
              const goingHome = t.trip_direction === 'FROM_CAMPUS';
              const dep = formatDepartureCountdown(t.departure_time, t.trip_status);
              return (
                <button
                  key={t.trip_id}
                  type="button"
                  onClick={() => handleOpenThread(t.trip_id)}
                  className="flex w-full items-start gap-3 px-5 py-4 text-left transition hover:bg-surface-2"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={t.trip_status} />
                      <Pill tone={t.my_role === 'DRIVER' ? 'amber' : 'cardinal'}>
                        {t.my_role === 'DRIVER' ? 'Driving' : 'Booked'}
                      </Pill>
                      {goingHome && <Pill tone="sky">Going Home</Pill>}
                      {unread > 0 && (
                        <span className="ml-auto inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#9E1B22] px-1.5 text-[10px] font-bold text-white">
                          {unread}
                        </span>
                      )}
                    </div>

                    <div className="truncate font-display text-sm font-bold text-slate-900">
                      {goingHome
                        ? `Mapúa Intramuros → ${t.destination_name}`
                        : `${t.origin_name} → Mapúa Intramuros`}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">{dep.timeLabel}</span>
                      <span>· {dep.dateLabel}</span>
                      {dep.countdownLabel && (
                        <span className="font-medium text-accent">· {dep.countdownLabel}</span>
                      )}
                    </div>

                    <p className="truncate text-xs text-slate-500">
                      {t.last_message
                        ? `${t.last_sender_name ? `${t.last_sender_name}: ` : ''}${t.last_message}`
                        : 'No messages yet — tap to start coordinating'}
                    </p>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
