import React, { useEffect, useRef, useState } from 'react';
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
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]';

  return (
    <span
      title={`${tier.name} — ${tier.label} (${tier.distanceBracket}) • ${tier.ticketCost} tickets • ₱${tier.payoutPhp} driver payout`}
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold tracking-[-0.01em] ${pad} ${tier.badgeClass} ${className}`}
    >
      <span className={`h-2 w-2 rounded-full ${tier.dotClass}`} aria-hidden />
      <span>{tier.name}</span>
      {showDistance && <span className="opacity-80">({tier.distanceBracket})</span>}
      {showPayout && <span className="tabular-nums opacity-90">• ₱{tier.payoutPhp}</span>}
    </span>
  );
};

export const TicketTierLegend: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [open, setOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setAlignLeft(rect.right < 300 && window.innerWidth - rect.left >= 260);
    }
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

  if (compact) {
    return (
      <div ref={containerRef} className="relative inline-block">
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3 py-1 text-[12px] font-medium text-slate-600 transition hover:bg-surface-3 hover:text-hig-label"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Ticket Rates
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Distance Ticket Tiers"
            className={`absolute z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-[16px] border border-[var(--hig-separator)] bg-hig-elevated p-3.5 shadow-hig-sheet animate-fade-in ${
              alignLeft ? 'left-0' : 'right-0'
            }`}
          >
            <div className="mb-2.5 flex items-center justify-between text-[13px] font-semibold text-hig-label">
              <span className="inline-flex items-center gap-1.5">
                <Ticket className="h-3.5 w-3.5 text-hig-accent" />
                Distance Ticket Tiers
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer text-[12px] font-semibold text-hig-accent hover:underline"
              >
                Done
              </button>
            </div>
            <ul className="space-y-2">
              {TICKET_TIERS.map((tier) => (
                <li
                  key={tier.color}
                  className={`flex items-center justify-between rounded-[12px] border px-3 py-2 text-xs ${tier.borderClass} ${tier.surfaceClass}`}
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
                    <div className="text-[11px] font-medium text-emerald-700">
                      ₱{tier.payoutPhp} Payout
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
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${tier.borderClass} ${tier.surfaceClass}`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tier.dotClass}`} />
              {tier.name}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {tier.label} • {tier.distanceBracket}
            </div>
          </div>
          <div className="shrink-0 text-right tabular-nums">
            <div className="text-sm font-semibold text-slate-900">{tier.ticketCost} tickets</div>
            <div className="text-xs font-semibold text-emerald-700">
              ₱{tier.payoutPhp} cash payout
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
