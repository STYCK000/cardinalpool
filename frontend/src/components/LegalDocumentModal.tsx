import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, ShieldCheck, X } from 'lucide-react';
import { Pill, SheetHandle, btn } from './ui';

export type LegalTab = 'terms' | 'privacy';

interface LegalDocumentModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalDocumentModal: React.FC<LegalDocumentModalProps> = ({
  open,
  initialTab = 'terms',
  onClose,
}) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/65 backdrop-blur-md animate-overlay-in sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
        <SheetHandle />

        <div className="flex items-start justify-between gap-3 border-b border-[var(--hig-separator)] px-5 pb-3.5 pt-2 sm:px-6 sm:pt-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-hig-accent-tint text-hig-accent">
              {tab === 'terms' ? <FileText className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="legal-modal-title" className="font-display text-[18px] font-bold tracking-[-0.02em] text-hig-label">
                  {tab === 'terms' ? 'Terms of Service' : 'Data Privacy Policy (RA 10173)'}
                </h2>
                <Pill tone="amber">Campus Pilot Draft</Pill>
              </div>
              <p className="text-[12.5px] text-slate-500">
                CardiRide · Mapúa University Intramuros Community Carpool
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal document"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Segmented Document Switcher */}
        <div className="border-b border-[var(--hig-separator)] bg-surface-2/50 px-5 py-2.5 sm:px-6">
          <div
            role="tablist"
            aria-label="Legal documents"
            className="grid grid-cols-2 rounded-full border border-[var(--hig-separator)] bg-surface-2 p-1 text-[13px] font-semibold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'terms'}
              onClick={() => setTab('terms')}
              className={`min-h-[38px] cursor-pointer rounded-full px-3 py-1.5 transition ${
                tab === 'terms'
                  ? 'bg-hig-elevated text-hig-label shadow-thumb'
                  : 'text-slate-500 hover:text-hig-label'
              }`}
            >
              Terms of Service
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'privacy'}
              onClick={() => setTab('privacy')}
              className={`min-h-[38px] cursor-pointer rounded-full px-3 py-1.5 transition ${
                tab === 'privacy'
                  ? 'bg-hig-elevated text-hig-label shadow-thumb'
                  : 'text-slate-500 hover:text-hig-label'
              }`}
            >
              Privacy Policy (RA 10173)
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5 text-[13.5px] leading-relaxed text-slate-600 sm:px-6">
          <div className="rounded-[14px] border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2.5 text-[12.5px] text-amber-900 dark:text-[#FFD60A]">
            <strong>Campus Pilot Notice:</strong> This policy draft governs the Mapúa University Intramuros pilot rollout and is subject to review and formal adoption by Mapúa University administration and its Data Protection Officer.
          </div>

          {tab === 'terms' ? (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">1. Verified Mapúa Community Eligibility</h3>
                <p>
                  CardiRide is a closed, peer-to-peer carpooling platform exclusively for active Mapúa University students (<code>@mymail.mapua.edu.ph</code>) and faculty or staff (<code>@mapua.edu.ph</code>). Accounts may not be shared, transferred, or used to transport non-Mapúa passengers.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">2. Non-Commercial Cost-Sharing Only</h3>
                <p>
                  CardiRide facilitates shared campus commutes and is not a public transport franchise or commercial ride-hailing (TNVS) service. Drivers must only post trips they are already making to or from Mapúa Intramuros. Cardinal Tickets represent community cost-sharing for fuel and toll expenses and are held in escrow until arrival is confirmed via the 4-digit PIN or in-app confirmation.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">3. Driver Verification &amp; Road Safety</h3>
                <p>
                  Before posting live trips, drivers must provide accurate vehicle information and complete admin verification of their valid LTO Driver&apos;s License. Drivers remain solely responsible for maintaining valid vehicle registration (OR/CR), insurance, roadworthiness, and compliance with all Philippine traffic laws. Changing a registered plate number requires re-verification.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">4. Advance Scheduling, Cancellations &amp; No-Shows</h3>
                <p>
                  Trips are posted and reserved at least 12 hours ahead of departure. Riders receive a 100% ticket refund when cancelling more than 6 hours before departure (or anytime a driver edits the schedule or cancels), 50% between 1 and 6 hours, and 0% under 1 hour. Drivers may start a trip up to 15 minutes before scheduled departure; unstarted trips more than 90 minutes past departure are cancelled automatically with full rider refunds.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">5. Community Conduct &amp; Enforcement</h3>
                <p>
                  Harassment, reckless driving, repeated no-shows, falsified IDs, or off-platform coercion will result in immediate account suspension and referral to Mapúa University Office of Student Affairs or HR as applicable.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">1. Commitment under the Data Privacy Act (RA 10173)</h3>
                <p>
                  CardiRide processes personal and sensitive personal information in accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173) and its Implementing Rules and Regulations, applying the principles of transparency, legitimate purpose, and proportionality.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">2. Information We Collect</h3>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    <strong>Identity &amp; Campus Affiliation:</strong> Full name, Mapúa institutional email, university role (student/faculty), student or employee ID number, and school/department.
                  </li>
                  <li>
                    <strong>Verification Documents:</strong> Uploaded images and document numbers for your Mapúa Campus ID and (for drivers) LTO Driver&apos;s License, plus vehicle make, model, color, plate number, and seat capacity.
                  </li>
                  <li>
                    <strong>Trip &amp; Optional Live Location Data:</strong> Scheduled routes, pick-up stops, booking and ticket ledger records, in-trip chat messages, ratings, and GPS coordinates strictly while you actively enable live GPS sharing during an in-progress trip.
                  </li>
                  <li>
                    <strong>Safety &amp; Support Reports:</strong> Details submitted through the Safety Shield or Help &amp; Support Center.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">3. How Your Data Is Used &amp; Protected</h3>
                <p>
                  Your information is used strictly to verify Mapúa affiliation, coordinate carpool pick-ups, calculate distance ticket escrow, and respond to campus safety incidents. Verification ID and license photos are stored securely and are visible only to designated CardiRide pilot administrators during manual review—never to other riders or drivers. Live GPS updates are broadcast only to verified participants of that specific active trip.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-[14.5px] font-bold text-hig-label">4. Retention &amp; Your Data Subject Rights</h3>
                <p>
                  Under RA 10173, you have the right to be informed, access your personal records, request correction of inaccurate fields, object to processing, and request account deactivation or erasure. You may submit an erasure or deactivation request directly from <strong>Profile → Account &amp; Privacy</strong>. Verification document images are retained only as long as needed for pilot verification and campus safety auditing.
                </p>
              </section>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--hig-separator)] bg-surface-2/60 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:pb-3.5">
          <button type="button" onClick={onClose} className={btn('primary', 'sm')}>
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : null;
};
