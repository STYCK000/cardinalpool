import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Compass,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { TripDirection, TripStatus } from '../types';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { getTrackingSocket } from '../services/socket';
import { formatDepartureCountdown } from '../config/tripPolicies';
import { TripChatPanel } from './TripChatPanel';
import { EmptyState, Pill, Skeleton, StatusPill, btn, cardCls } from './ui';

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

interface MessagesViewProps {
  selectedTripId: string | null;
  unreadByTrip: Record<string, number>;
  refreshSignal?: number;
  canDrive: boolean;
  onSelectTrip: (tripId: string | null) => void;
  onMarkTripRead: (tripId: string) => void;
  onOpenTripWorkspace: (tripId: string) => void;
  onGoExplore: () => void;
  onPostTrip: () => void;
}

function formatRelativeStamp(iso?: string | null): string {
  if (!iso) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  selectedTripId,
  unreadByTrip,
  refreshSignal = 0,
  canDrive,
  onSelectTrip,
  onMarkTripRead,
  onOpenTripWorkspace,
  onGoExplore,
  onPostTrip,
}) => {
  const { user } = useAuth();
  const isDriverMode = user?.active_mode === 'DRIVER';
  const [threads, setThreads] = useState<ChatThreadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'DRIVER' | 'RIDER'>('ALL');
  // Track explicit mobile drill-down state so mobile starts on thread list unless a tripId was passed directly
  const [mobileShowChat, setMobileShowChat] = useState(Boolean(selectedTripId));

  const loadThreads = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest<{ threads: ChatThreadItem[] }>('/chat/threads');
      setThreads(res.threads);
    } catch {
      // Keep existing threads on transient failure
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads(false);
  }, [loadThreads]);

  useEffect(() => {
    if (refreshSignal > 0) {
      void loadThreads(true);
    }
  }, [refreshSignal, loadThreads]);

  // Keep thread list previews fresh in real time when messages arrive
  useEffect(() => {
    const socket = getTrackingSocket();
    const onIncoming = () => {
      void loadThreads(true);
    };
    socket.on('chat:message', onIncoming);
    return () => {
      socket.off('chat:message', onIncoming);
    };
  }, [loadThreads]);

  // If parent passes a specific tripId (e.g. from a card's Chat button), open it on mobile too
  useEffect(() => {
    if (selectedTripId) {
      setMobileShowChat(true);
      onMarkTripRead(selectedTripId);
    }
  }, [selectedTripId, onMarkTripRead]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (roleFilter !== 'ALL' && t.my_role !== roleFilter) return false;
      if (!q) return true;
      const haystack = `${t.origin_name} ${t.destination_name} ${t.driver_name} ${t.last_message || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [threads, searchQuery, roleFilter]);

  // On desktop, auto-select the first thread if none is selected
  const activeThread = useMemo(() => {
    if (selectedTripId) {
      return threads.find((t) => t.trip_id === selectedTripId) ?? null;
    }
    return filteredThreads[0] ?? threads[0] ?? null;
  }, [selectedTripId, threads, filteredThreads]);

  const activeTripId = selectedTripId ?? activeThread?.trip_id ?? null;

  const handleChooseThread = (tripId: string) => {
    onSelectTrip(tripId);
    onMarkTripRead(tripId);
    setMobileShowChat(true);
  };

  const totalUnread = Object.values(unreadByTrip).reduce((sum, n) => sum + n, 0);

  return (
    <div className="space-y-5">
      {/* Header (collapses on mobile while viewing an active thread so composer stays clear of bottom dock) */}
      <div
        className={`${
          mobileShowChat ? 'hidden lg:flex' : 'flex'
        } flex-wrap items-end justify-between gap-4`}
      >
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[32px]">
              Messages
            </h1>
            {totalUnread > 0 && <Pill tone="cardinal">{totalUnread} unread</Pill>}
          </div>
          <p className="mt-1 text-[14px] text-slate-500">
            Coordinate pick-up landmarks, campus gates, and ETAs directly with your driver or riders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
            {(
              [
                { id: 'ALL', label: `All (${threads.length})` },
                { id: 'RIDER', label: 'Booked' },
                { id: 'DRIVER', label: 'Driving' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`rounded-full px-3.5 py-1 tabular-nums transition ${
                  roleFilter === tab.id
                    ? 'bg-thumb text-slate-900 shadow-thumb'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <Skeleton className="h-11 rounded-full" />
            <Skeleton className="h-28 rounded-[20px]" />
            <Skeleton className="h-28 rounded-[20px]" />
          </div>
          <div className="hidden lg:col-span-7 lg:block">
            <Skeleton className="h-[540px] rounded-[24px]" />
          </div>
        </div>
      ) : threads.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" />}
          title="No trip conversations yet"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {isDriverMode ? (
                <button type="button" onClick={onPostTrip} className={btn('primary', 'sm')}>
                  <Plus className="h-4 w-4" />
                  Post a Trip
                </button>
              ) : (
                <button type="button" onClick={onGoExplore} className={btn('primary', 'sm')}>
                  <Compass className="h-4 w-4" />
                  Explore Rides
                </button>
              )}
            </div>
          }
        >
          {isDriverMode
            ? 'Post a carpool trip and your private group chat with confirmed Mapúa riders will appear here automatically.'
            : 'Reserve a seat on an upcoming carpool and your private chat with the driver and fellow riders will appear here automatically.'}
        </EmptyState>
      ) : (
        <div
          className={`${cardCls} grid grid-cols-1 overflow-hidden lg:h-[min(680px,calc(100dvh-14.5rem))] lg:min-h-[520px] lg:grid-cols-12`}
        >
          {/* Left Pane: Thread List */}
          <aside
            aria-label="Trip conversations"
            className={`flex flex-col border-slate-200/80 lg:col-span-5 lg:border-r ${
              mobileShowChat ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="border-b border-slate-200/80 p-3.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search routes, stops, or driver..."
                  aria-label="Search trip conversations"
                  className="w-full rounded-full border border-slate-200 bg-surface-2 py-2 pl-10 pr-4 text-[16px] text-slate-900 placeholder:text-slate-400 transition focus:border-[#9E1B22] focus:outline-none focus:ring-2 focus:ring-[#9E1B22]/20 sm:text-sm"
                />
              </div>
            </div>

            <div className="flex-1 divide-y divide-slate-200/70 overflow-y-auto">
              {filteredThreads.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-slate-500">
                  No conversations match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                filteredThreads.map((t) => {
                  const isSelected = activeTripId === t.trip_id;
                  const unread = unreadByTrip[t.trip_id] || 0;
                  const goingHome = t.trip_direction === 'FROM_CAMPUS';
                  const dep = formatDepartureCountdown(t.departure_time, t.trip_status);
                  const stamp = formatRelativeStamp(t.last_message_at);

                  return (
                    <button
                      key={t.trip_id}
                      type="button"
                      onClick={() => handleChooseThread(t.trip_id)}
                      className={`group flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition ${
                        isSelected
                          ? 'bg-cardinal-50 dark:bg-white/[0.06]'
                          : 'hover:bg-surface-2/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill status={t.trip_status} />
                          <Pill tone={t.my_role === 'DRIVER' ? 'amber' : 'cardinal'}>
                            {t.my_role === 'DRIVER' ? 'Driving' : 'Booked'}
                          </Pill>
                          {goingHome && <Pill tone="sky">Going Home</Pill>}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {stamp && (
                            <span className="text-[11px] tabular-nums text-slate-400">{stamp}</span>
                          )}
                          {unread > 0 && (
                            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#9E1B22] px-1.5 text-[10px] font-bold tabular-nums text-white">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="truncate font-display text-[15px] font-bold tracking-[-0.02em] text-slate-900">
                        {goingHome
                          ? `Mapúa Intramuros → ${t.destination_name}`
                          : `${t.origin_name} → Mapúa Intramuros`}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-semibold tabular-nums text-slate-700">
                          {dep.timeLabel}
                        </span>
                        <span>· {dep.dateLabel}</span>
                        {dep.countdownLabel && (
                          <span className="font-semibold text-accent">· {dep.countdownLabel}</span>
                        )}
                      </div>

                      <p
                        className={`truncate text-xs ${
                          unread > 0 ? 'font-semibold text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {t.last_message
                          ? `${t.last_sender_name ? `${t.last_sender_name}: ` : ''}${t.last_message}`
                          : 'No messages yet — tap to start coordinating'}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Pane: Full Conversation Workspace */}
          <section
            aria-label="Active conversation"
            className={`h-[calc(100dvh-10.5rem)] min-h-[380px] flex-col lg:col-span-7 lg:h-auto lg:min-h-0 ${
              mobileShowChat ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {activeTripId ? (
              <>
                {/* Active Thread Context Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-surface px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMobileShowChat(false)}
                      aria-label="Back to conversations"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface-2 text-slate-700 transition hover:bg-surface-3 lg:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate font-display text-base font-bold tracking-[-0.02em] text-slate-900">
                          {activeThread
                            ? activeThread.trip_direction === 'FROM_CAMPUS'
                              ? `Mapúa Intramuros → ${activeThread.destination_name}`
                              : `${activeThread.origin_name} → Mapúa Intramuros`
                            : 'Trip Chat'}
                        </h2>
                        <Pill tone="green" live>
                          Live
                        </Pill>
                      </div>

                      {activeThread && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            {activeThread.my_role === 'DRIVER'
                              ? `You are driving · ${activeThread.rider_count} rider${activeThread.rider_count === 1 ? '' : 's'}`
                              : `Driver ${activeThread.driver_name}`}
                          </span>
                          {(() => {
                            const dep = formatDepartureCountdown(
                              activeThread.departure_time,
                              activeThread.trip_status
                            );
                            return (
                              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                                <CalendarClock className="h-3.5 w-3.5 text-accent" />
                                {dep.timeLabel} · {dep.dateLabel}
                                {dep.countdownLabel ? ` (${dep.countdownLabel})` : ''}
                              </span>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenTripWorkspace(activeTripId)}
                    className={`${btn('secondary', 'sm')} shrink-0`}
                  >
                    <MapPin className="h-3.5 w-3.5 text-accent" />
                    Live route
                  </button>
                </div>

                {/* Embedded Live Chat Feed & Composer */}
                <TripChatPanel
                  key={activeTripId}
                  tripId={activeTripId}
                  isDriver={activeThread?.my_role === 'DRIVER'}
                  embedded
                />
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-slate-500">
                <MessageSquare className="h-7 w-7 text-slate-400" />
                <p className="font-semibold text-slate-900">Select a conversation</p>
                <p className="max-w-xs text-xs">
                  Choose any scheduled or active carpool from the list to message your driver or riders.
                </p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
