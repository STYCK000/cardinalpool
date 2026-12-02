import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  FileText,
  HelpCircle,
  Mail,
  MapPin,
  Phone,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { SupportReportCategory, SupportReportItem } from '../types';
import { apiRequest } from '../services/api';
import { Pill, Spinner, StatusPill, btn, cardCls, inputCls } from './ui';

interface HelpSupportViewProps {
  onOpenGuidelines: () => void;
  onOpenAbout: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
}

type FaqCategory = 'ALL' | 'BOOKING' | 'TICKETS' | 'SAFETY' | 'DRIVERS';

const FAQ_ITEMS: Array<{
  id: string;
  category: Exclude<FaqCategory, 'ALL'>;
  question: string;
  answer: string;
}> = [
  {
    id: 'faq-12h',
    category: 'BOOKING',
    question: 'Why must rides be posted and booked at least 12 hours ahead?',
    answer:
      'CardiRide is designed for predictable campus commuting rather than on-demand hailing. The 12-hour advance window guarantees drivers know their exact pick-up list the evening before and riders can rely on their morning seat.',
  },
  {
    id: 'faq-cancel',
    category: 'BOOKING',
    question: 'What happens if I cancel a reserved seat?',
    answer:
      'Cancellations made well ahead of departure refund your held tickets automatically. Late cancellations close to departure may transfer partial compensation to your driver, while driver-initiated schedule changes or stop removals always grant a 100% free refund.',
  },
  {
    id: 'faq-tiers',
    category: 'TICKETS',
    question: 'How are Green, Blue, and Gold Cardinal Tickets priced?',
    answer:
      'Ticket tiers are automatically calculated from your pick-up stop’s actual driving distance to Mapúa University Intramuros (658 Muralla St): Green covers short nearby corridors, Blue covers mid-metro routes, and Gold covers longer North/South Metro corridors.',
  },
  {
    id: 'faq-escrow',
    category: 'TICKETS',
    question: 'When are my tickets transferred to the driver?',
    answer:
      'When you book a seat, tickets are held safely in CardiRide escrow—not paid upfront. They are released to the driver only after arrival at Mapúa Intramuros is verified via your 4-digit PIN or your one-tap Confirm Arrival button.',
  },
  {
    id: 'faq-pin',
    category: 'SAFETY',
    question: 'How does the 4-digit Arrival PIN work?',
    answer:
      'Every confirmed booking generates a unique 4-digit PIN visible on your Home card, Live Activity pill, and Activity tracker. Upon arriving at Intramuros, either tap Confirm Arrival in your app or read your PIN to the driver to finalize the trip.',
  },
  {
    id: 'faq-share',
    category: 'SAFETY',
    question: 'Can I share my live ride details with my family or friends?',
    answer:
      'Yes. While a trip is active, tap Share Trip in the Live Activity pill or Live Tracker to copy or send your driver’s name, plate number, pick-up stop, route to Mapúa Intramuros, and current ETA in one tap.',
  },
  {
    id: 'faq-verify',
    category: 'DRIVERS',
    question: 'How do I get verified as a Mapúa Driver?',
    answer:
      'Open Profile & Vehicle, add your car make, model, color, plate number, and passenger seat capacity, then submit a clear photo of your valid Driver’s License and Mapúa Campus ID. Once an administrator approves it, your verified badge appears on every ride.',
  },
  {
    id: 'faq-cashout',
    category: 'DRIVERS',
    question: 'How do drivers cash out earned Cardinal Tickets?',
    answer:
      'Head to the Wallet tab once your trips complete and tap Request Campus Cash-Out. Your earned Green, Blue, and Gold tickets are tallied into a cash-out voucher dispensed by the Mapúa CardiRide Admin Desk.',
  },
];

const ISSUE_TOPICS: Array<{ label: string; category: SupportReportCategory }> = [
  { label: 'Lost item left in car', category: 'LOST_ITEM' },
  { label: 'Driver or rider no-show', category: 'DRIVER_CONCERN' },
  { label: 'Ticket escrow / refund issue', category: 'TICKET_ISSUE' },
  { label: 'Safety or conduct concern', category: 'SAFETY' },
  { label: 'Account or ID verification help', category: 'OTHER' },
];

const CAMPUS_ADDRESS = 'Mapúa University Intramuros, 658 Muralla St, Intramuros, Manila 1002';
const SUPPORT_EMAIL =
  (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() ||
  'brcdelacruz@mymail.mapua.edu.ph';

export const HelpSupportView: React.FC<HelpSupportViewProps> = ({
  onOpenGuidelines,
  onOpenAbout,
  onOpenLegal,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FaqCategory>('ALL');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);
  const [copiedAddress, setCopiedAddress] = useState(false);

  const [issueTopic, setIssueTopic] = useState<string>(ISSUE_TOPICS[0].label);
  const [issueDetails, setIssueDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportNotice, setReportNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [myReports, setMyReports] = useState<SupportReportItem[]>([]);

  useEffect(() => {
    apiRequest<{ reports?: SupportReportItem[] }>('/support/reports/me')
      .then((res) => setMyReports(Array.isArray(res?.reports) ? res.reports : []))
      .catch(() => {});
  }, []);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(CAMPUS_ADDRESS);
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 2200);
    } catch {
      setCopiedAddress(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = issueDetails.trim();
    if (trimmed.length < 10) {
      setReportNotice({
        type: 'error',
        text: 'Please provide at least 10 characters describing what happened.',
      });
      return;
    }
    setSubmittingReport(true);
    setReportNotice(null);
    const topicMeta = ISSUE_TOPICS.find((t) => t.label === issueTopic) ?? ISSUE_TOPICS[0];
    try {
      const res = await apiRequest<{
        message: string;
        referenceCode?: string;
        report?: SupportReportItem;
      }>('/support/reports', {
        method: 'POST',
        body: JSON.stringify({
          category: topicMeta.category,
          details: `[${topicMeta.label}] ${trimmed}`,
        }),
      });
      setReportNotice({ type: 'success', text: res.message });
      setIssueDetails('');
      if (res.report) {
        setMyReports((prev) => [res.report!, ...prev]);
      }
    } catch (err) {
      setReportNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmittingReport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="hig-title-1 text-hig-label">Help &amp; Safety Center</h1>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-500">
            Quick answers for Mapúa riders and drivers, Intramuros campus safety contacts, and direct issue reporting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenGuidelines} className={btn('secondary', 'sm')}>
            <FileText className="h-3.5 w-3.5 text-hig-accent" />
            Community Guidelines
          </button>
          {onOpenLegal && (
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className={btn('secondary', 'sm')}
            >
              Terms &amp; Privacy
            </button>
          )}
          <button type="button" onClick={onOpenAbout} className={btn('ghost', 'sm')}>
            About CardiRide
          </button>
        </div>
      </div>

      {/* Campus Safety Desk Card */}
      <section className={`${cardCls} overflow-hidden border-[#8F161D]/25 p-5 sm:p-6`}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-hig-accent-tint text-hig-accent">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="hig-headline text-hig-label">Mapúa Intramuros Safety Desk</h2>
                <Pill tone="green">Verified Campus Hub</Pill>
              </div>
              <p className="text-[13.5px] leading-relaxed text-slate-500">
                For urgent on-campus assistance or immediate ride safety concerns, contact Mapúa Campus Security at the South Building Gate or call national emergency services (911).
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[13px] font-medium text-hig-label">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-hig-accent" />
                  658 Muralla St, Intramuros, Manila
                </span>
                <a
                  href="tel:+63282475000"
                  className="inline-flex items-center gap-1.5 text-hig-accent hover:underline"
                >
                  <Phone className="h-3.5 w-3.5" />
                  (02) 8247-5000
                </a>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="inline-flex items-center gap-1.5 text-hig-accent hover:underline"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {SUPPORT_EMAIL}
                </a>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyAddress}
            className={`${btn('secondary', 'sm')} shrink-0 self-start`}
          >
            {copiedAddress ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-[#30D158]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Campus Address
              </>
            )}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Searchable FAQ */}
        <section aria-labelledby="help-faq-heading" className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 id="help-faq-heading" className="hig-headline flex items-center gap-2 text-hig-label">
              <HelpCircle className="h-[18px] w-[18px] text-hig-accent" />
              Frequently Asked Questions
            </h2>
            <span className="text-[12px] font-medium tabular-nums text-slate-500">
              {filteredFaqs.length} topics
            </span>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 12-hour rule, tickets, PIN, refunds…"
                aria-label="Search help topics"
                className={`${inputCls} rounded-full pl-10`}
              />
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'BOOKING', label: 'Booking & 12h' },
                  { id: 'TICKETS', label: 'Tickets & Escrow' },
                  { id: 'SAFETY', label: 'Safety & PIN' },
                  { id: 'DRIVERS', label: 'Drivers' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`min-h-[34px] shrink-0 cursor-pointer rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${
                    category === tab.id
                      ? 'border-hig-accent/45 bg-hig-accent-tint text-hig-accent'
                      : 'border-[var(--hig-separator)] bg-surface-2 text-slate-500 hover:text-hig-label'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {filteredFaqs.length === 0 ? (
              <div className={`${cardCls} p-5 text-center text-[13.5px] text-slate-500`}>
                No matching FAQ topics found. Send us a note using the Report form.
              </div>
            ) : (
              filteredFaqs.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`${cardCls} overflow-hidden transition-colors`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-surface-2/60"
                    >
                      <span className="text-[14px] font-semibold leading-snug text-hig-label">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-hig-accent' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-[var(--hig-separator)] bg-surface-2/40 px-4 py-3.5 text-[13.5px] leading-relaxed text-slate-500">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Issue & Lost Item Report Form */}
        <section
          aria-labelledby="help-report-heading"
          className={`${cardCls} space-y-4 p-5 lg:col-span-5`}
        >
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-hig-accent">
              <ShieldCheck className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 id="help-report-heading" className="hig-headline text-hig-label">
                Report an Issue or Lost Item
              </h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Logged directly to the Mapúa CardiRide Support Desk with a tracked reference code.
              </p>
            </div>
          </div>

          {reportNotice && (
            <div
              role={reportNotice.type === 'error' ? 'alert' : 'status'}
              className={`rounded-[12px] border px-3.5 py-2.5 text-[12.5px] font-medium ${
                reportNotice.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-[#30D158]'
                  : 'border-rose-500/35 bg-rose-50 text-rose-800'
              }`}
            >
              {reportNotice.text}
            </div>
          )}

          <form onSubmit={handleSubmitReport} className="space-y-3.5">
            <div className="space-y-1.5">
              <span className="block text-[12.5px] font-semibold text-slate-500">Topic</span>
              <div className="flex flex-wrap gap-1.5">
                {ISSUE_TOPICS.map(({ label }) => {
                  const selected = issueTopic === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setIssueTopic(label)}
                      className={`min-h-[38px] cursor-pointer rounded-full border px-3 py-1.5 text-[12px] font-medium transition ${
                        selected
                          ? 'border-hig-accent bg-hig-accent-tint text-hig-accent'
                          : 'border-[var(--hig-separator)] bg-surface-2 text-slate-500 hover:text-hig-label'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="help-issue-details"
                className="block text-[12.5px] font-semibold text-slate-500"
              >
                Trip &amp; issue details
              </label>
              <textarea
                id="help-issue-details"
                rows={4}
                required
                minLength={10}
                maxLength={1500}
                value={issueDetails}
                onChange={(e) => setIssueDetails(e.target.value)}
                placeholder="Include the date, route or driver name, and what happened…"
                className={`${inputCls} resize-none sm:text-[13.5px]`}
              />
            </div>

            <button
              type="submit"
              disabled={submittingReport || issueDetails.trim().length < 10}
              className={`${btn('primary')} min-h-[46px] w-full`}
            >
              {submittingReport ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
              Submit Support Report
            </button>
          </form>

          {myReports.length > 0 && (
            <div className="space-y-2 border-t border-[var(--hig-separator)] pt-4">
              <div className="text-[12.5px] font-semibold text-slate-500">
                Your Recent Reports ({myReports.length})
              </div>
              <div className="space-y-2">
                {myReports.slice(0, 4).map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-[12px] border border-[var(--hig-separator)] bg-surface-2 px-3.5 py-2.5 text-[12.5px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-500">
                        CR-{rep.id.slice(0, 8).toUpperCase()}
                      </span>
                      <StatusPill status={rep.status} />
                    </div>
                    <p className="mt-1 line-clamp-2 text-hig-label">{rep.details}</p>
                    {rep.admin_notes && (
                      <p className="mt-1 text-[11.5px] text-emerald-700">
                        Response: {rep.admin_notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
