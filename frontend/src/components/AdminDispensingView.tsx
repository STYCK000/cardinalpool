import React, { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { PayoutRequestItem, PayoutRequestStatus } from '../types';
import { apiRequest } from '../services/api';
import { TicketTierLegend } from './TicketBadge';
import { EmptyState, Skeleton, Spinner, StatusPill, btn, cardCls } from './ui';

interface AdminPayoutResponse {
  payoutRequests: PayoutRequestItem[];
  summary: {
    pendingCount: number;
    pendingCashPhp: number;
    verifiedCount: number;
    verifiedCashPhp: number;
    dispensedCount: number;
    dispensedCashPhp: number;
  };
}

const STATUS_TABS: Array<{ id: 'ALL' | PayoutRequestStatus; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'VERIFIED', label: 'Verified' },
  { id: 'DISPENSED', label: 'Dispensed' },
];

export const AdminDispensingView: React.FC = () => {
  const [data, setData] = useState<AdminPayoutResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PayoutRequestStatus>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadRequests = async () => {
    if (data) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await apiRequest<AdminPayoutResponse>('/admin/payout-requests');
      setData(res);
    } catch (err) {
      setNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAction = async (id: string, action: 'verify' | 'dispense') => {
    setNotice(null);
    setBusyId(`${id}:${action}`);
    try {
      const res = await apiRequest<{ message: string }>(`/admin/payout-requests/${id}/${action}`, {
        method: 'POST',
      });
      setNotice({ type: 'success', text: res.message });
      await loadRequests();
    } catch (err) {
      setNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-9 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  const requests = (data?.payoutRequests ?? []).filter((r) =>
    statusFilter === 'ALL' ? true : r.status === statusFilter
  );
  const summary = data?.summary ?? {
    pendingCount: 0,
    pendingCashPhp: 0,
    verifiedCount: 0,
    verifiedCashPhp: 0,
    dispensedCount: 0,
    dispensedCashPhp: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-[28px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[32px]">
            Admin Cash Dispensing
          </h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">
            Verify drivers&apos; submitted color-coded ticket counts, see the exact cash amount to dispense, and mark payouts as completed to deduct redeemed tickets from their wallets.
          </p>
        </div>
        <button type="button" onClick={loadRequests} disabled={refreshing} className={btn('secondary', 'sm')}>
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className={`${cardCls} p-5`}>
          <div className="text-xs font-medium text-slate-500">Pending Verification ({summary.pendingCount})</div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-amber-700">
            ₱{summary.pendingCashPhp.toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-slate-500">Awaiting ticket count check</p>
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs font-medium text-slate-500">Verified / Ready to Pay ({summary.verifiedCount})</div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-sky-700 dark:text-sky-300">
            ₱{summary.verifiedCashPhp.toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-slate-500">Verified counts ready for cash release</p>
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs font-medium text-slate-500">Dispensed Total ({summary.dispensedCount})</div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-emerald-700">
            ₱{summary.dispensedCashPhp.toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-slate-500">Completed payouts deducted from wallets</p>
        </div>
      </div>

      <section className={`${cardCls} p-5 sm:p-6`}>
        <div className="mb-3 text-xs font-semibold text-slate-500">
          Active Payout Rate Reference
        </div>
        <TicketTierLegend />
      </section>

      <section className={`${cardCls} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <h3 className="flex items-center gap-2 text-base font-bold tracking-[-0.02em] text-slate-900">
            <ShieldCheck className="h-5 w-5 text-accent" />
            Driver Ticket Turn-Ins ({requests.length})
          </h3>
          <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
            {STATUS_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`rounded-full px-3 py-1 transition ${
                  statusFilter === t.id
                    ? 'bg-thumb text-slate-900 shadow-thumb'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {requests.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={<Banknote className="h-6 w-6" />} title="No ticket turn-in requests">
              When drivers submit collected tickets from their Wallet, they will appear here for verification and cash dispensing.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-surface-2 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="px-5 py-3 sm:px-6">Driver</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3 text-center">Green</th>
                  <th className="px-4 py-3 text-center">Blue</th>
                  <th className="px-4 py-3 text-center">Gold</th>
                  <th className="px-4 py-3 text-right">Cash to Dispense</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {requests.map((pr) => (
                  <tr key={pr.id} className="hover:bg-surface-2/60">
                    <td className="px-5 py-3.5 sm:px-6">
                      <div className="font-semibold text-slate-900">{pr.driver_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {pr.driver_university_id}
                        {pr.vehicle_plate_number ? (
                          <span className="ml-1.5 font-mono">· {pr.vehicle_plate_number}</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-slate-500">
                      {new Date(pr.created_at).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex min-w-[2rem] justify-center rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">
                        {pr.green_count}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex min-w-[2rem] justify-center rounded-full bg-sky-500/15 px-2 py-0.5 font-semibold tabular-nums text-sky-800 dark:text-sky-300">
                        {pr.blue_count}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex min-w-[2rem] justify-center rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold tabular-nums text-amber-900 dark:text-amber-300">
                        {pr.gold_count}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                      <div className="text-sm font-bold text-emerald-700">
                        ₱{Number(pr.total_cash_php).toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pr.total_ticket_cards} ticket(s) · {pr.total_tickets} credits
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <StatusPill status={pr.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right sm:px-6">
                      <div className="inline-flex items-center gap-2">
                        {pr.status === 'PENDING' && (
                          <button
                            type="button"
                            disabled={busyId === `${pr.id}:verify`}
                            onClick={() => handleAction(pr.id, 'verify')}
                            className={btn('secondary', 'sm')}
                          >
                            {busyId === `${pr.id}:verify` && <Spinner className="h-3.5 w-3.5" />}
                            Verify
                          </button>
                        )}
                        {(pr.status === 'PENDING' || pr.status === 'VERIFIED') && (
                          <button
                            type="button"
                            disabled={busyId === `${pr.id}:dispense`}
                            onClick={() => handleAction(pr.id, 'dispense')}
                            className={btn('success', 'sm')}
                          >
                            {busyId === `${pr.id}:dispense` ? (
                              <Spinner className="h-3.5 w-3.5" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            Mark Dispensed
                          </button>
                        )}
                        {pr.status === 'DISPENSED' && (
                          <span className="text-[11px] font-medium text-slate-500">
                            Completed{pr.dispensed_by_name ? ` by ${pr.dispensed_by_name}` : ''}
                          </span>
                        )}
                      </div>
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
