import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock,
  Lock,
  Receipt,
  RefreshCw,
  Route,
  Ticket,
} from 'lucide-react';
import { TicketColor, WalletData } from '../types';
import { TICKET_TIERS } from '../config/ticketTiers';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { TicketBadge, TicketTierLegend } from './TicketBadge';
import { Pill, Skeleton, Spinner, StatusPill, btn, cardCls } from './ui';

const TX_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'CREDITS', label: 'Incoming' },
  { id: 'DEBITS', label: 'Outgoing' },
] as const;

const COLOR_FILTERS: Array<{ id: 'ALL' | TicketColor; label: string }> = [
  { id: 'ALL', label: 'All colors' },
  { id: 'GREEN', label: 'Green' },
  { id: 'BLUE', label: 'Blue' },
  { id: 'GOLD', label: 'Gold' },
];

const TX_LABELS: Record<string, string> = {
  WELCOME_BONUS: 'Welcome bonus',
  BOOKING_ESCROW: 'Held for ride',
  TRIP_PAYOUT: 'Trip payout',
  BOOKING_REFUND: 'Released / Refund',
  ADMIN_ADJUSTMENT: 'Adjustment',
  PAYOUT_DISPENSED: 'Cash dispensed',
};

export const WalletDashboard: React.FC<{ refreshSignal?: number }> = ({ refreshSignal = 0 }) => {
  const { user, refreshUser } = useAuth();
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [confirmingPayout, setConfirmingPayout] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [historyTab, setHistoryTab] = useState<'ledger' | 'trips' | 'cashout'>('ledger');
  const [filter, setFilter] = useState<'ALL' | 'CREDITS' | 'DEBITS'>('ALL');
  const [colorFilter, setColorFilter] = useState<'ALL' | TicketColor>('ALL');

  const loadWallet = async () => {
    if (wallet) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const data = await apiRequest<WalletData>('/wallet');
      setWallet(data);
    } catch (err) {
      setLoadError((err as Error).message || 'Could not load ticket wallet.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadWallet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const handleRequestPayout = async () => {
    setNotice(null);
    setSubmittingPayout(true);
    try {
      const res = await apiRequest<{ message: string }>('/wallet/payout-requests', {
        method: 'POST',
      });
      setNotice({ type: 'success', text: res.message });
      await Promise.all([loadWallet(), refreshUser()]);
    } catch (err) {
      setNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmittingPayout(false);
    }
  };

  if (loadError && !wallet) {
    return (
      <div
        role="alert"
        className={`${cardCls} flex flex-wrap items-center justify-between gap-3 border-rose-500/30 bg-rose-50 p-5 text-sm text-rose-900`}
      >
        <span>{loadError}</span>
        <button type="button" onClick={loadWallet} className={btn('secondary', 'sm')}>
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  if (loading || !wallet) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Skeleton className="h-40 rounded-3xl" />
          <Skeleton className="h-40 rounded-3xl" />
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  const filteredTx = wallet.transactions.filter((tx) => {
    if (filter === 'CREDITS' && tx.amount <= 0) return false;
    if (filter === 'DEBITS' && tx.amount >= 0) return false;
    if (colorFilter !== 'ALL' && tx.ticket_color !== colorFilter) return false;
    return true;
  });

  const filteredTrips = wallet.tripHistory.filter((item) => {
    if (colorFilter !== 'ALL' && item.ticket_color !== colorFilter) return false;
    if (filter === 'CREDITS' && item.my_role !== 'DRIVER') return false;
    if (filter === 'DEBITS' && item.my_role !== 'RIDER') return false;
    return true;
  });

  const filterIndex = TX_FILTERS.findIndex((f) => f.id === filter);
  const payout = wallet.driverPayoutSummary;
  const showDriverSection = Boolean(
    user?.can_drive || payout.readyToTurnInCards > 0 || wallet.payoutRequests.length > 0
  );

  const stats = [
    {
      label: 'Held tickets',
      value: wallet.heldTickets,
      note: 'Held in escrow until ride arrival',
      Icon: Lock,
      iconCls: 'text-gold-400',
      valueCls: 'text-slate-900',
    },
    {
      label: 'Incoming tickets',
      value: `+${wallet.totalEarned}`,
      note: 'Bonuses, trip payouts and releases',
      Icon: ArrowDownLeft,
      iconCls: 'text-emerald-500',
      valueCls: 'text-emerald-700',
    },
    {
      label: 'Outgoing tickets',
      value: `-${wallet.totalSpent}`,
      note: 'Bookings and cash redemptions',
      Icon: ArrowUpRight,
      iconCls: 'text-rose-500',
      valueCls: 'text-rose-700',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="hig-large-title text-[28px] text-hig-label sm:text-[34px]">
            Ticket Wallet
          </h1>
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-500">
            View your balance, held tickets, and trip history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TicketTierLegend compact />
          <button type="button" onClick={loadWallet} disabled={refreshing} className={btn('secondary', 'sm')}>
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-50 text-emerald-900'
              : 'border-rose-500/30 bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={`${cardCls} flex flex-col justify-between border-[#9E1B22]/35 bg-gradient-to-br from-surface via-surface to-[#9E1B22]/[0.07] p-6 dark:to-[#9E1B22]/20`}>
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            Available balance
            <Ticket className="h-5 w-5 text-amber-600 dark:text-[#F5B841]" />
          </div>
          <div className="mt-6">
            <div className="font-display text-5xl font-bold tabular-nums tracking-[-0.04em] text-amber-700 dark:text-[#F5B841]">
              {wallet.ticketBalance}
            </div>
            <div className="mt-1 text-sm text-slate-500">Cardinal tickets</div>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Need more tickets? New Mapúa accounts start with 100 tickets — visit the Intramuros CardiRide Admin Desk for pilot top-ups.
            </p>
          </div>
        </div>

        <dl className={`${cardCls} grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0`}>
          {stats.map(({ label, value, note, Icon, iconCls, valueCls }) => (
            <div key={label} className="flex flex-col justify-between gap-4 p-5">
              <dt className="flex items-center justify-between text-xs font-medium text-slate-500">
                {label}
                <Icon className={`h-4 w-4 ${iconCls}`} />
              </dt>
              <div>
                <dd className={`font-display text-3xl font-bold tabular-nums tracking-tight ${valueCls}`}>
                  {value}
                </dd>
                <p className="mt-1 text-xs leading-snug text-slate-500">{note}</p>
              </div>
            </div>
          ))}
        </dl>
      </div>

      <section className={`${cardCls} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryTab('ledger')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                historyTab === 'ledger'
                  ? 'bg-[#9E1B22] text-[#EDE8E0]'
                  : 'bg-surface-2 text-slate-600 hover:text-slate-900'
              }`}
            >
              Ticket ledger ({filteredTx.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('trips')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                historyTab === 'trips'
                  ? 'bg-[#9E1B22] text-[#EDE8E0]'
                  : 'bg-surface-2 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Route className="h-3.5 w-3.5" />
              Trip history ({filteredTrips.length})
            </button>
            {showDriverSection && (
              <button
                type="button"
                onClick={() => setHistoryTab('cashout')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  historyTab === 'cashout'
                    ? 'bg-[#9E1B22] text-[#EDE8E0]'
                    : 'bg-surface-2 text-slate-600 hover:text-slate-900'
                }`}
              >
                <Banknote className="h-3.5 w-3.5" />
                Driver cash-out
                {payout.readyToTurnInCards > 0 && (
                  <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    ₱{payout.readyToDispenseCashPhp.toLocaleString()}
                  </span>
                )}
              </button>
            )}
          </div>

          {historyTab !== 'cashout' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-surface-2 p-1 text-xs">
                {COLOR_FILTERS.map((cf) => (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => setColorFilter(cf.id)}
                    className={`rounded-full px-2.5 py-1 font-medium transition ${
                      colorFilter === cf.id
                        ? 'bg-thumb text-slate-900 shadow-thumb'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {cf.label}
                  </button>
                ))}
              </div>

              <div
                role="group"
                aria-label="Filter transactions"
                className="relative grid grid-cols-3 rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold"
              >
                <span
                  aria-hidden
                  className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-thumb shadow-thumb transition-transform duration-300 ease-apple"
                  style={{ transform: `translateX(${filterIndex * 100}%)` }}
                />
                {TX_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`relative z-10 rounded-full px-3 py-1 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                      filter === f.id ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {historyTab === 'cashout' && showDriverSection ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold tracking-[-0.02em] text-slate-900">
                  <Banknote className="h-5 w-5 text-emerald-500" />
                  Driver collected tickets &amp; cash payout
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Completed trip tickets ready to turn in for cash dispensing.
                </p>
              </div>
              {confirmingPayout ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-600">
                    Submit ₱{payout.readyToDispenseCashPhp.toLocaleString()} turn-in?
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleRequestPayout();
                      setConfirmingPayout(false);
                    }}
                    disabled={submittingPayout}
                    className={btn('success', 'sm')}
                  >
                    {submittingPayout ? <Spinner className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    Confirm Turn-In
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingPayout(false)}
                    disabled={submittingPayout}
                    className={btn('secondary', 'sm')}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingPayout(true)}
                  disabled={submittingPayout || payout.readyToTurnInCards === 0}
                  className={btn('success', 'sm')}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  Request Payout
                </button>
              )}
            </div>

            <div className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {payout.breakdown.map((row) => {
                  const tierMeta = TICKET_TIERS.find((t) => t.color === row.color) ?? TICKET_TIERS[0];
                  return (
                    <div
                      key={row.color}
                      className={`rounded-2xl border p-4 ${tierMeta.borderClass} ${tierMeta.surfaceClass}`}
                    >
                      <TicketBadge color={row.color} />
                      <div className="mt-3 flex items-baseline justify-between">
                        <span className="font-display text-3xl font-bold tabular-nums text-slate-900">
                          {row.count}
                        </span>
                        <span className="text-xs font-medium tabular-nums text-slate-500">
                          × ₱{row.unitPayoutPhp}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs">
                        <span className="text-slate-500">{row.distanceBracket}</span>
                        <span className="font-semibold tabular-nums text-emerald-700">
                          ₱{row.cashPhp.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-emerald-50 p-5">
                <div>
                  <div className="text-xs font-semibold text-emerald-800">
                    Total cash ready to dispense
                  </div>
                  <div className="mt-2 font-display text-4xl font-bold tabular-nums tracking-tight text-slate-900">
                    ₱{payout.readyToDispenseCashPhp.toLocaleString()}
                  </div>
                </div>
                <div className="mt-4 space-y-1 border-t border-emerald-500/20 pt-3 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Driver</span>
                    <span className="font-semibold text-slate-900">{payout.driverName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Collected tickets to turn in</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {payout.readyToTurnInCards} ticket(s) ({payout.readyToTurnInCredits} credits)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {wallet.payoutRequests.length > 0 && (
              <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                <h4 className="mb-3 text-xs font-semibold text-slate-500">
                  Payout Turn-In Requests
                </h4>
                <div className="space-y-2.5">
                  {wallet.payoutRequests.map((pr) => (
                    <div
                      key={pr.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-surface-2 px-4 py-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill status={pr.status} />
                          <span className="font-semibold text-slate-900">{pr.driver_name || payout.driverName}</span>
                          <span className="text-slate-500">
                            {new Date(pr.created_at).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 text-[11px] tabular-nums text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-emerald-400" />
                            {pr.green_count} Green
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-sky-400" />
                            {pr.blue_count} Blue
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-amber-400" />
                            {pr.gold_count} Gold
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="hidden items-center gap-1.5 text-[11px] sm:flex">
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Pending
                          </span>
                          <span className="text-slate-400">→</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              pr.status === 'VERIFIED' || pr.status === 'DISPENSED'
                                ? 'text-emerald-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {pr.status === 'VERIFIED' || pr.status === 'DISPENSED' ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <Clock className="h-3.5 w-3.5" />
                            )}
                            Verified
                          </span>
                          <span className="text-slate-400">→</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              pr.status === 'DISPENSED' ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {pr.status === 'DISPENSED' ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <Clock className="h-3.5 w-3.5" />
                            )}
                            Dispensed
                          </span>
                        </div>

                        <div className="text-right tabular-nums">
                          <div className="text-sm font-bold text-emerald-700">
                            ₱{Number(pr.total_cash_php).toLocaleString()}
                          </div>
                          <div className="text-[11px] text-slate-500">{pr.total_ticket_cards} ticket(s)</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : historyTab === 'ledger' ? (
          filteredTx.length === 0 ? (
            <EmptyStateInline />
          ) : (
            <ul className="divide-y divide-slate-200">
              {filteredTx.map((tx) => {
                const credit = tx.amount > 0;
                return (
                  <li key={tx.id} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-surface-2/60 sm:px-6">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                        credit
                          ? 'border-emerald-500/30 bg-emerald-50 text-emerald-700'
                          : 'border-rose-500/30 bg-rose-50 text-rose-700'
                      }`}
                    >
                      {credit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{tx.description}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <Pill tone={credit ? 'green' : tx.tx_type === 'BOOKING_ESCROW' ? 'amber' : 'neutral'}>
                          {TX_LABELS[tx.tx_type] ?? tx.tx_type.replace(/_/g, ' ').toLowerCase()}
                        </Pill>
                        {tx.ticket_color && <TicketBadge color={tx.ticket_color} />}
                        {tx.distance_km != null && tx.distance_km > 0 && (
                          <span className="tabular-nums">{Number(tx.distance_km).toFixed(1)} km</span>
                        )}
                        {tx.payout_status && <StatusPill status={tx.payout_status} />}
                        <span>
                          {new Date(tx.created_at).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`text-sm font-bold tabular-nums ${credit ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {credit ? `+${tx.amount}` : tx.amount} tickets
                      </div>
                      <div className="mt-0.5 text-xs tabular-nums text-slate-500">
                        Balance {tx.balance_after}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : filteredTrips.length === 0 ? (
          <EmptyStateInline />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-surface-2 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="px-5 py-3 sm:px-6">Date &amp; Role</th>
                  <th className="px-4 py-3">Route (Pick-up → Drop-off)</th>
                  <th className="px-4 py-3">Distance &amp; Ticket</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right sm:px-6">Tickets / Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredTrips.map((item) => (
                  <tr key={item.booking_id} className="hover:bg-surface-2/60">
                    <td className="whitespace-nowrap px-5 py-3.5 sm:px-6">
                      <div className="font-semibold text-slate-900">
                        {new Date(item.departure_time).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Pill tone={item.my_role === 'DRIVER' ? 'green' : 'cardinal'}>
                          {item.my_role === 'DRIVER' ? 'Driver' : 'Rider'}
                        </Pill>
                        <span>{item.counterparty_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">
                        {item.trip_direction === 'FROM_CAMPUS'
                          ? `Mapúa Intramuros → ${item.destination_name || item.pickup_label}`
                          : `${item.pickup_label} → Mapúa Intramuros`}
                      </div>
                      <div className="max-w-xs truncate text-[11px] text-slate-500">{item.pickup_address}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <TicketBadge color={item.ticket_color} />
                        <span className="tabular-nums text-slate-500">
                          {Number(item.distance_km || 0).toFixed(1)} km
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill status={item.booking_status} />
                        {item.my_role === 'DRIVER' && item.payout_status && (
                          <StatusPill status={item.payout_status} />
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right tabular-nums sm:px-6">
                      <div
                        className={`font-semibold ${
                          item.my_role === 'DRIVER' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {item.my_role === 'DRIVER' ? `+${item.tickets_escrowed}` : `-${item.tickets_escrowed}`} tickets
                      </div>
                      {item.my_role === 'DRIVER' && (
                        <div className="text-[11px] text-emerald-700">₱{Number(item.payout_php || 0).toLocaleString()}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

const EmptyStateInline: React.FC = () => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-surface-2 text-slate-500">
      <Receipt className="h-5 w-5" />
    </div>
    <p className="mt-3 text-sm font-semibold text-slate-900">No ticket records found</p>
    <p className="mt-1 text-sm text-slate-500">Ticket and trip activity will appear as you book and drive.</p>
  </div>
);
