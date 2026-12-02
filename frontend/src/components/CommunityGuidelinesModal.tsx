import React, { useEffect } from 'react';
import { Clock, Eye, ShieldCheck, Ticket, Users, X } from 'lucide-react';
import { SheetHandle, btn } from './ui';

interface CommunityGuidelinesModalProps {
  open: boolean;
  onClose: () => void;
}

const PRINCIPLES = [
  {
    Icon: ShieldCheck,
    title: 'Mapúa Community Only',
    body: 'CardiRide is strictly limited to verified Mapúa University students (@mymail.mapua.edu.ph) and faculty/staff (@mapua.edu.ph). Never share your account or boarding PIN with non-Mapúans.',
  },
  {
    Icon: Clock,
    title: '12-Hour Schedule Commitment',
    body: 'All trips are scheduled at least 12 hours ahead so commuters can plan reliably. Riders should be at their designated pick-up landmark 5 minutes before the live ETA.',
  },
  {
    Icon: Ticket,
    title: 'Cashless Tickets — Zero Cash Haggling',
    body: 'Fares are fixed by road distance using color-coded Cardinal Tickets (Green, Blue, Gold) held securely in escrow until arrival at Mapúa Intramuros. Do not demand or offer side cash payments.',
  },
  {
    Icon: Users,
    title: 'Respectful & Safe Carpooling',
    body: 'Seatbelts are mandatory for all passengers. Drivers must maintain valid registration and licenses; harassment, reckless driving, or repeated no-shows result in campus account suspension.',
  },
  {
    Icon: Eye,
    title: 'Location & Identity Privacy',
    body: 'Live GPS pins are shared only with confirmed members of the same active trip and stop broadcasting once the trip ends. Uploaded Campus ID and Driver’s License photos are reviewed strictly by Mapúa administrators.',
  },
];

export const CommunityGuidelinesModal: React.FC<CommunityGuidelinesModalProps> = ({
  open,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guidelines-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 backdrop-blur-md animate-overlay-in sm:items-center sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
        <SheetHandle />

        <div className="flex items-center justify-between gap-3 border-b border-[var(--hig-separator)] px-5 pb-3.5 pt-2 sm:px-6 sm:pt-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hig-accent-tint text-hig-accent">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 id="guidelines-title" className="hig-title-3 text-hig-label">
                Community Guidelines &amp; Privacy
              </h2>
              <p className="text-[12px] text-slate-500">
                Mapúa University Intramuros · CardiRide Policy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guidelines"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4 sm:px-6">
          {PRINCIPLES.map(({ Icon, title, body }) => (
            <div
              key={title}
              className="flex items-start gap-3 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2/70 p-3.5"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hig-elevated text-hig-accent shadow-sm">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-[14px] font-semibold text-hig-label">{title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{body}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-[var(--hig-separator)] bg-hig-elevated px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:pb-4">
          <button type="button" onClick={onClose} className={`${btn('primary')} min-h-[46px] w-full`}>
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
