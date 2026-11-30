import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CalendarClock,
  Car,
  Compass,
  KeyRound,
  MapPin,
  MessageSquare,
  Navigation,
  Radio,
  ShieldCheck,
  Star,
  Ticket,
} from 'lucide-react';
import { TicketTierLegend } from './TicketBadge';
import { BrandMark, CrimsonTrails, btn, cardCls } from './ui';

interface AboutViewProps {
  isAuthenticated: boolean;
  onPrimaryAction: () => void;
}

const PILLARS = [
  {
    Icon: ShieldCheck,
    title: 'Mapúa-verified community',
    body: 'Registration is restricted to @mymail.mapua.edu.ph for students and @mapua.edu.ph for faculty and staff, keeping every carpool inside the campus community.',
  },
  {
    Icon: CalendarClock,
    title: '12-hour advance planning',
    body: 'Drivers publish routes and riders reserve seats at least 12 hours before departure so daily commutes stay predictable with zero last-minute scrambling.',
  },
  {
    Icon: Navigation,
    title: 'Single fixed destination',
    body: 'Every route converges on Mapúa University Intramuros (658 Muralla St, Manila) with custom along-the-way pick-up stops pinned along real Metro Manila corridors.',
  },
] as const;

const RIDE_STEPS = [
  {
    step: 1,
    Icon: MapPin,
    title: 'Drivers pin routes & pick-up stops',
    body: 'A verified Mapúa driver sets their starting landmark, pins ordered along-the-way stops on the interactive road map, sets available seats, and publishes at least 12 hours ahead.',
  },
  {
    step: 2,
    Icon: Ticket,
    title: 'Riders pre-book with ticket escrow',
    body: 'Riders browse open corridors, inspect the route on the map, choose a pick-up stop and seat count (1–4), and hold distance-based Cardinal Tickets safely in escrow.',
  },
  {
    step: 3,
    Icon: Radio,
    title: 'Live pickup tracking & trip chat',
    body: 'Once the driver starts the trip, a live Activity tracker and floating ride popup follow the car in real time with dynamic ETAs to your stop and campus, alongside private trip chat.',
  },
  {
    step: 4,
    Icon: KeyRound,
    title: 'PIN arrival, cash-out & mutual ratings',
    body: 'At Mapúa Intramuros, riders confirm arrival or share their 4-digit Completion PIN to release held tickets to the driver—who can turn in collected tickets for fixed PHP cash payouts and exchange ratings.',
  },
] as const;

const RIDER_CAPABILITIES = [
  { Icon: Ticket, text: 'Start with 100 Cardinal Tickets upon verified sign-up.' },
  { Icon: Compass, text: 'Compare corridors on an interactive route map before booking.' },
  { Icon: Radio, text: 'Track your driver live with ETA countdowns and trip chat.' },
  { Icon: KeyRound, text: 'Confirm arrival or share your 4-digit PIN, then rate your driver.' },
] as const;

const DRIVER_CAPABILITIES = [
  { Icon: Car, text: 'Add vehicle make, model, color, plate, and seats in Profile to unlock Driver mode.' },
  { Icon: MapPin, text: 'Pin custom pick-up stops along your normal drive to Intramuros.' },
  { Icon: MessageSquare, text: 'Coordinate pickups in trip chat and mark riders picked up along the way.' },
  { Icon: Banknote, text: 'Turn in collected Green, Blue, and Gold tickets for fixed PHP cash dispensing.' },
] as const;

export const AboutView: React.FC<AboutViewProps> = ({ isAuthenticated, onPrimaryAction }) => {
  return (
    <div className="space-y-12 pb-6">
      {/* Editorial Hero Stage — adheres to the Grain Boundary Rule */}
      <section className="relative overflow-hidden rounded-[26px] border border-black/10 bg-[#5B1427] text-[#FDFCF9] shadow-lift dark:border-[#EDE8E0]/[0.11] dark:bg-[#0A0909] dark:text-[#EDE8E0]">
        <CrimsonTrails variant="hero" />

        <div className="relative flex flex-col justify-between gap-8 p-7 sm:p-10 lg:flex-row lg:items-end lg:p-12">
          <div className="max-w-2xl">
            <div className="flex items-center gap-3.5">
              <BrandMark size="md" stage />
              <div className="leading-tight">
                <div className="font-display text-lg font-bold tracking-[-0.03em] text-[#FDFCF9] dark:text-[#EDE8E0]">
                  CardiRide
                </div>
                <div className="text-xs text-[#FDFCF9]/80 dark:text-[#A8A097]">
                  Mapúa University Intramuros Carpooling
                </div>
              </div>
            </div>

            <h1 className="mt-6 font-display text-[36px] font-bold leading-[0.98] tracking-[-0.038em] text-[#FDFCF9] dark:text-[#EDE8E0] sm:text-5xl">
              Mapúans moving Mapúans.
            </h1>
            <p className="mt-4 max-w-[65ch] text-[15px] leading-relaxed text-[#FDFCF9]/85 dark:text-[#A8A097]">
              CardiRide coordinates scheduled, cashless campus carpooling exclusively for Mapúa University students, faculty, and staff commuting from across Metro Manila to Intramuros.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onPrimaryAction}
              className={btn('light')}
            >
              {isAuthenticated ? (
                <>
                  Explore rides
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  <ArrowLeft className="h-4 w-4" />
                  Back to sign in
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Core Institutional Commitments — clean hairline-divided editorial strip */}
      <section aria-labelledby="about-pillars-heading" className="space-y-5">
        <div className="max-w-2xl">
          <h2
            id="about-pillars-heading"
            className="font-display text-[26px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[30px]"
          >
            Built around how Mapúa commutes
          </h2>
          <p className="mt-2 max-w-[68ch] text-[14.5px] leading-relaxed text-slate-500">
            Instead of ad-hoc ride-hailing, CardiRide focuses on verified campus trust, scheduled departure windows, and transparent distance fares.
          </p>
        </div>

        <div className={`${cardCls} divide-y divide-slate-200/80 md:grid md:grid-cols-3 md:divide-x md:divide-y-0`}>
          {PILLARS.map(({ Icon, title, body }) => (
            <div key={title} className="space-y-2.5 p-6">
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                <h3 className="font-display text-[17px] font-bold tracking-[-0.02em] text-slate-900">
                  {title}
                </h3>
              </div>
              <p className="text-[14px] leading-relaxed text-slate-500">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Signature Route-Timeline: How a Ride Works */}
      <section aria-labelledby="about-flow-heading" className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5">
          <h2
            id="about-flow-heading"
            className="font-display text-[26px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[30px]"
          >
            How a trip works from post to campus arrival
          </h2>
          <p className="mt-2.5 max-w-[60ch] text-[14.5px] leading-relaxed text-slate-500">
            Every carpool follows one predictable lifecycle—combining pre-booked stop selection, real-time GPS tracking, and PIN-verified ticket release.
          </p>

          <div className="mt-6 rounded-[20px] border border-slate-200/90 bg-surface-2 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <MapPin className="h-4 w-4 text-accent" />
              Campus terminus
            </div>
            <div className="mt-2 font-display text-base font-bold tracking-[-0.02em] text-slate-900">
              Mapúa University — Intramuros
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              658 Muralla St, Intramuros, Manila
            </p>
            <div className="mt-2 font-mono text-[11px] tabular-nums text-slate-500">
              14.5902° N, 120.9787° E
            </div>
          </div>
        </div>

        <ol className="relative space-y-6 lg:col-span-7">
          <span
            aria-hidden
            className="absolute bottom-8 left-[19px] top-5 w-px bg-slate-200"
          />
          {RIDE_STEPS.map(({ step, Icon, title, body }) => (
            <li key={step} className="relative flex items-start gap-4">
              <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface font-mono text-xs font-bold text-slate-900 shadow-card">
                {step}
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                  <h3 className="font-display text-[17px] font-bold tracking-[-0.02em] text-slate-900">
                    {title}
                  </h3>
                </div>
                <p className="mt-1.5 max-w-[65ch] text-[14px] leading-relaxed text-slate-500">
                  {body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Two-Role Comparison: Rider vs Driver */}
      <section aria-labelledby="about-roles-heading" className="space-y-5">
        <div className="max-w-2xl">
          <h2
            id="about-roles-heading"
            className="font-display text-[26px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[30px]"
          >
            One account, both sides of the commute
          </h2>
          <p className="mt-2 max-w-[68ch] text-[14.5px] leading-relaxed text-slate-500">
            Switch seamlessly between Rider and Driver mode anytime from the top bar once your vehicle details are saved in Profile.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className={`${cardCls} space-y-4 p-6`}>
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3.5">
              <h3 className="font-display text-lg font-bold tracking-[-0.02em] text-slate-900">
                As a Rider
              </h3>
              <span className="text-xs font-semibold text-slate-500">Book seats &amp; track live</span>
            </div>
            <ul className="space-y-3">
              {RIDER_CAPABILITIES.map(({ Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-[14px] leading-relaxed text-slate-600">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={2} />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${cardCls} space-y-4 p-6`}>
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3.5">
              <h3 className="font-display text-lg font-bold tracking-[-0.02em] text-slate-900">
                As a Driver
              </h3>
              <span className="text-xs font-semibold text-slate-500">Share empty seats &amp; earn</span>
            </div>
            <ul className="space-y-3">
              {DRIVER_CAPABILITIES.map(({ Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-[14px] leading-relaxed text-slate-600">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" strokeWidth={2} />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Closed-Loop Color-Coded Distance Ticket Economy */}
      <section aria-labelledby="about-tickets-heading" className={`${cardCls} space-y-5 p-6 sm:p-7`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2
              id="about-tickets-heading"
              className="font-display text-[22px] font-bold tracking-[-0.025em] text-slate-900 sm:text-[26px]"
            >
              Color-coded distance tickets
            </h2>
            <p className="mt-1.5 max-w-[68ch] text-[14px] leading-relaxed text-slate-500">
              Fares are calculated automatically from each rider&apos;s selected pick-up stop to Mapúa Intramuros—no haggling, no loose change, and fixed PHP payouts when drivers turn in completed tickets.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            Two-way ratings unlock after every completed ride
          </div>
        </div>

        <TicketTierLegend />
      </section>
    </div>
  );
};
