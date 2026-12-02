import React, { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Coins, FileCheck2, FlaskConical, RefreshCw, Search, ShieldCheck, XCircle } from 'lucide-react';
import {
  AdminUserSummary,
  PayoutRequestItem,
  PayoutRequestStatus,
  VerificationRequestItem,
} from '../types';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useDemoMode } from '../context/DemoModeContext';
import { TicketTierLegend } from './TicketBadge';
import { EmptyState, Pill, SelectMenu, Skeleton, Spinner, StatusPill, btn, cardCls, inputCls } from './ui';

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

export const AdminDispensingView: React.FC<{ refreshSignal?: number }> = ({
  refreshSignal = 0,
}) => {
  const { user: currentUser, canToggleDemo, toggleDemoMode, refreshUser } = useAuth();
  const { demoEnabled } = useDemoMode();
  const [data, setData] = useState<AdminPayoutResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PayoutRequestStatus>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDispenseId, setConfirmDispenseId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Admin console section tab & verifications state
  const [adminSection, setAdminSection] = useState<'payouts' | 'verifications'>('payouts');
  const [verificationReqs, setVerificationReqs] = useState<VerificationRequestItem[]>([]);
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // Admin ticket grant state
  const [userQuery, setUserQuery] = useState('');
  const [usersList, setUsersList] = useState<AdminUserSummary[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [grantAmount, setGrantAmount] = useState<number>(50);
  const [grantReason, setGrantReason] = useState('');
  const [granting, setGranting] = useState(false);

  const loadRequests = async () => {
    if (data) setRefreshing(true);
    else setLoading(true);
    try {
      const [res, usersRes, verifRes] = await Promise.all([
        apiRequest<AdminPayoutResponse>('/admin/payout-requests'),
        apiRequest<{ users: AdminUserSummary[] }>('/admin/users'),
        apiRequest<{
          requests: VerificationRequestItem[];
          summary: { pendingCount: number; verifiedCount: number; rejectedCount: number };
        }>('/admin/verifications'),
      ]);
      const safeUsers = Array.isArray(usersRes?.users) ? usersRes.users : [];
      const safeVerifs = Array.isArray(verifRes?.requests) ? verifRes.requests : [];
      setData({
        payoutRequests: Array.isArray(res?.payoutRequests) ? res.payoutRequests : [],
        summary: res?.summary ?? {
          pendingCount: 0,
          pendingCashPhp: 0,
          verifiedCount: 0,
          verifiedCashPhp: 0,
          dispensedCount: 0,
          dispensedCashPhp: 0,
        },
      });
      setUsersList(safeUsers);
      setVerificationReqs(safeVerifs);
      setPendingVerifications(verifRes?.summary?.pendingCount ?? 0);
      setSelectedUserId((prev) =>
        prev && safeUsers.some((u) => u.id === prev) ? prev : safeUsers[0]?.id || ''
      );
    } catch (err) {
      setNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleVerificationAction = async (id: string, action: 'approve' | 'reject') => {
    setNotice(null);
    setBusyId(`verif:${id}:${action}`);
    try {
      const res = await apiRequest<{ message: string }>(`/admin/verifications/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(action === 'reject' ? { reason: 'Document could not be verified.' } : {}),
      });
      setNotice({ type: 'success', text: res.message });
      await loadRequests();
    } catch (err) {
      setNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantTickets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !grantAmount) return;
    setNotice(null);
    setGranting(true);
    try {
      const res = await apiRequest<{ message: string; userId: string }>('/admin/grant-tickets', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUserId,
          amount: Number(grantAmount),
          reason: grantReason.trim() || undefined,
        }),
      });
      setNotice({ type: 'success', text: res.message });
      setGrantReason('');
      await loadRequests();
      if (res.userId === currentUser?.id) {
        await refreshUser();
      }
    } catch (err) {
      setNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setGranting(false);
    }
  };

  useEffect(() => {
    loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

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
          <h1 className="text-[28px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[32px]">
            Admin Console
          </h1>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">
            Verify driver ticket turn-ins, adjust user ticket balances, and review Mapúa ID &amp; driver license submissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canToggleDemo && (
            <button
              type="button"
              role="switch"
              aria-checked={demoEnabled}
              onClick={() => toggleDemoMode(!demoEnabled)}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition active:scale-[0.97] ${
                demoEnabled
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-[#FFD60A]'
                  : 'border-[var(--hig-separator)] bg-surface-2 text-hig-label hover:bg-surface-3'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Demo Version</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  demoEnabled
                    ? 'bg-amber-500 text-black dark:bg-[#FFD60A]'
                    : 'bg-surface-3 text-slate-500'
                }`}
              >
                {demoEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          )}
          <button type="button" onClick={loadRequests} disabled={refreshing} className={btn('secondary', 'sm')}>
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Top-level Admin Section Switcher */}
      <div className="inline-flex rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setAdminSection('payouts')}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition ${
            adminSection === 'payouts'
              ? 'bg-thumb text-slate-900 shadow-thumb'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <Banknote className="h-3.5 w-3.5" />
          Cash Dispensing &amp; Tickets
        </button>
        <button
          type="button"
          onClick={() => setAdminSection('verifications')}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition ${
            adminSection === 'verifications'
              ? 'bg-thumb text-slate-900 shadow-thumb'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5" />
          ID &amp; Driver Verifications
          {pendingVerifications > 0 && <Pill tone="amber">{pendingVerifications}</Pill>}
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

      {adminSection === 'verifications' ? (
        <section className={`${cardCls} overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
            <h2 className="flex items-center gap-2 text-base font-bold tracking-[-0.02em] text-slate-900">
              <ShieldCheck className="h-5 w-5 text-accent" />
              Identity &amp; Driver Verification Queue ({verificationReqs.length})
            </h2>
          </div>

          {verificationReqs.length === 0 ? (
            <div className="p-6">
              <EmptyState icon={<FileCheck2 className="h-6 w-6" />} title="No verification requests yet">
                When students or drivers submit their Mapúa ID or Driver&apos;s License from Profile, they will appear here.
              </EmptyState>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {verificationReqs.map((vr) => (
                <div key={vr.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{vr.user_name}</span>
                      <Pill tone={vr.verification_type === 'DRIVER_LICENSE' ? 'sky' : 'cardinal'}>
                        {vr.verification_type === 'DRIVER_LICENSE' ? "Driver's License" : 'Mapúa ID'}
                      </Pill>
                      <StatusPill status={vr.status} />
                    </div>
                    <div className="text-xs text-slate-500">
                      {vr.user_email} · Doc #: <span className="font-mono font-semibold text-slate-800">{vr.document_number}</span>
                      {vr.vehicle_plate_number ? (
                        <span className="ml-1.5 font-mono">· Plate {vr.vehicle_plate_number}</span>
                      ) : null}
                    </div>
                    {vr.document_image && (
                      <button
                        type="button"
                        onClick={() => setPreviewImg(vr.document_image || null)}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                      >
                        View attached photo
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {vr.status === 'PENDING' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === `verif:${vr.id}:approve`}
                          onClick={() => handleVerificationAction(vr.id, 'approve')}
                          className={btn('success', 'sm')}
                        >
                          {busyId === `verif:${vr.id}:approve` ? (
                            <Spinner className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `verif:${vr.id}:reject`}
                          onClick={() => handleVerificationAction(vr.id, 'reject')}
                          className={btn('danger', 'sm')}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {vr.status === 'VERIFIED' ? 'Approved' : 'Rejected'}
                        {vr.reviewed_by_name ? ` by ${vr.reviewed_by_name}` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {previewImg && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
              onMouseDown={() => setPreviewImg(null)}
            >
              <div className="max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-surface p-3 shadow-lift">
                <img src={previewImg} alt="Submitted document" className="max-h-[75vh] w-full rounded-xl object-contain" />
              </div>
            </div>
          )}
        </section>
      ) : (
        <>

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

      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-hig-label">
              <Coins className="h-5 w-5 text-hig-gold" />
              Grant or Adjust Tickets
            </h3>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Credit or adjust a member&apos;s ticket balance. Changes appear in their ledger.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Filter Mapúa accounts..."
              className="w-full rounded-full border border-slate-200 bg-surface-2 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#9E1B22] focus:outline-none"
            />
          </div>
        </div>

        <form onSubmit={handleGrantTickets} className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <label htmlFor="admin-user-select" className="mb-1 block text-xs font-medium text-slate-600">
              Mapúa account
            </label>
            <SelectMenu
              id="admin-user-select"
              variant="field"
              ariaLabel="Select Mapúa account"
              value={selectedUserId}
              onChange={setSelectedUserId}
              placeholder="Select a Mapúa account"
              options={usersList
                .filter((u) => {
                  const q = userQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    u.full_name.toLowerCase().includes(q) ||
                    u.email.toLowerCase().includes(q) ||
                    u.university_id_number.toLowerCase().includes(q)
                  );
                })
                .map((u) => ({
                  value: u.id,
                  label: `${u.full_name} — ${u.ticket_balance} tickets`,
                  description: `${u.email} · ID ${u.university_id_number}`,
                }))}
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="admin-grant-amount" className="mb-1 block text-xs font-medium text-slate-600">
              Tickets (+/-)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="admin-grant-amount"
                type="number"
                min={-500}
                max={1000}
                required
                value={grantAmount}
                onChange={(e) => setGrantAmount(Number(e.target.value))}
                className={`${inputCls} py-2 text-xs sm:text-xs`}
              />
              {[25, 50, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGrantAmount(preset)}
                  className="shrink-0 rounded-full border border-slate-200 bg-surface-2 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-[#9E1B22]/40"
                >
                  +{preset}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="admin-grant-reason" className="mb-1 block text-xs font-medium text-slate-600">
              Note (optional)
            </label>
            <input
              id="admin-grant-reason"
              type="text"
              maxLength={240}
              value={grantReason}
              onChange={(e) => setGrantReason(e.target.value)}
              placeholder="Reason (optional)"
              className={`${inputCls} py-2 text-xs sm:text-xs`}
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={granting || !selectedUserId || !grantAmount}
              className={`${btn('primary', 'sm')} w-full py-2.5`}
            >
              {granting && <Spinner className="h-3.5 w-3.5" />}
              Apply
            </button>
          </div>
        </form>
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
                        {(pr.status === 'PENDING' || pr.status === 'VERIFIED') &&
                          (confirmDispenseId === pr.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === `${pr.id}:dispense`}
                                onClick={async () => {
                                  await handleAction(pr.id, 'dispense');
                                  setConfirmDispenseId(null);
                                }}
                                className={btn('success', 'sm')}
                              >
                                {busyId === `${pr.id}:dispense` ? (
                                  <Spinner className="h-3.5 w-3.5" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Confirm ₱{Number(pr.total_cash_php).toLocaleString()}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === `${pr.id}:dispense`}
                                onClick={() => setConfirmDispenseId(null)}
                                className={btn('secondary', 'sm')}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === `${pr.id}:dispense`}
                              onClick={() => setConfirmDispenseId(pr.id)}
                              className={btn('success', 'sm')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Dispensed
                            </button>
                          ))}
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
        </>
      )}
    </div>
  );
};
