import React, { useState } from 'react';
import { HelpCircle, Ticket } from 'lucide-react';
import { TICKET_TIERS, TicketColor, getTicketTierByColor } from '../config/ticketTiers';

export const TicketBadge: React.FC<{
  color?: TicketColor | null;
  showPayout?: boolean;
  showDistance?: boolean;
  size?: 'xs' | 'sm';
  className?: string;
}> = ({ color = 'GREEN', showPayout = false, showDistance = false, size = 'xs', className = '' }) => {
  const tier = getTicketTierByColor(color);
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';

  return (
    <span
      title={`${tier.name} — ${tier.label} (${tier.distanceBracket}) • ${tier.ticketCost} tickets • ₱${tier.payoutPhp} driver payout`}
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${pad} ${tier.badgeClass} ${className}`}
    >
      <span className={`h-2 w-2 rounded-full ${tier.dotClass}`} aria-hidden />
      <span>{tier.name}</span>
      {showDistance && <span className="opacity-75">({tier.distanceBracket})</span>}
      {showPayout && <span className="tabular-nums opacity-85">• ₱{tier.payoutPhp}</span>}
    </span>
  );
};

export const TicketTierLegend: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [open, setOpen] = useState(false);

  if (compact) {
    return (
      <div className="relative inline-block">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full bg-slate-900/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-900/[0.1] hover:text-slate-900"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Ticket rates
        </button>

        {open && (
          <div className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-slate-200 bg-surface p-3.5 shadow-lift">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-900">
              <span className="inline-flex items-center gap-1.5">
                <Ticket className="h-3.5 w-3.5 text-accent" />
                Color-Coded Ticket Tiers
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[11px] text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>
            <ul className="space-y-2">
              {TICKET_TIERS.map((tier) => (
                <li
                  key={tier.color}
                  className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-xs ${tier.borderClass} ${tier.surfaceClass}`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <span className={`h-2 w-2 rounded-full ${tier.dotClass}`} />
                      {tier.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {tier.label} ({tier.distanceBracket})
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-slate-900">{tier.ticketCost} tickets</div>
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      ₱{tier.payoutPhp} payout
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {TICKET_TIERS.map((tier) => (
        <div
          key={tier.color}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${tier.borderClass} ${tier.surfaceClass}`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tier.dotClass}`} />
              {tier.name}
            </div>
            <div className="mt-0.5 text-xs text-slate-600">
              {tier.label} • {tier.distanceBracket}
            </div>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <div className="text-sm font-semibold text-slate-900">{tier.ticketCost} tickets</div>
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              ₱{tier.payoutPhp} cash payout
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
