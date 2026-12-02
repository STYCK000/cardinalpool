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
  isDriverMode?: boolean;
  onPrimaryAction: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
}

const PILLARS = [
  {
    Icon: ShieldCheck,
    title: 'Verified Community',
    body: 'Sign in with your @mymail.mapua.edu.ph or @mapua.edu.ph email so every ride stays within Mapúa.',
  },
  {
    Icon: CalendarClock,
    title: 'Planned Ahead',
    body: 'Trips are posted and booked at least 12 hours before departure for reliable daily commutes.',
  },
  {
    Icon: Navigation,
    title: 'Direct to Intramuros',
    body: 'Every route ends at Mapúa University Intramuros, with clear pick-up stops along the way.',
  },
] as const;

const RIDE_STEPS = [
  {
    step: 1,
    Icon: MapPin,
    title: 'Drivers Post a Route',
    body: 'Set your starting point, add pick-up stops along your drive, choose open seats, and publish at least 12 hours ahead.',
  },
  {
    step: 2,
    Icon: Ticket,
    title: 'Riders Reserve a Seat',
    body: 'Browse open routes on the map, pick your stop and seat count, and hold distance tickets safely until arrival.',
  },
  {
    step: 3,
    Icon: Radio,
    title: 'Track Live & Message',
    body: 'Once your driver starts the trip, follow their live location and arrival time while coordinating in private trip chat.',
  },
  {
    step: 4,
    Icon: KeyRound,
    title: 'Confirm Arrival & Rate',
    body: 'Confirm arrival or share your 4-digit PIN at campus to release tickets to your driver, then leave a rating.',
  },
] as const;

const RIDER_CAPABILITIES = [
  { Icon: Ticket, text: 'Receive 100 starting tickets when you join.' },
  { Icon: Compass, text: 'Preview routes, stops, and drivers before reserving.' },
  { Icon: Radio, text: 'Follow live location, arrival times, and trip messages.' },
  { Icon: KeyRound, text: 'Confirm arrival with a 4-digit PIN and rate your ride.' },
] as const;

const DRIVER_CAPABILITIES = [
  { Icon: Car, text: 'Save your vehicle details in Profile to turn on Driver mode.' },
  { Icon: MapPin, text: 'Add pick-up stops along your usual drive to Intramuros.' },
  { Icon: MessageSquare, text: 'Message riders in trip chat and mark each pick-up.' },
  { Icon: Banknote, text: 'Redeem collected tickets for fixed cash payouts.' },
] as const;

export const AboutView: React.FC<AboutViewProps> = ({
  isAuthenticated,
  isDriverMode = false,
  onPrimaryAction,
  onOpenLegal,
}) => {
  return (
    <div className="space-y-8 pb-6 sm:space-y-10">
      {/* Mapúa Cardinal Gradient Hero Stage */}
      <section className="relative overflow-hidden rounded-[24px] border border-black/10 bg-[#5B1427] p-6 text-[#FDFCF9] shadow-hig-sheet dark:border-white/[0.12] dark:bg-[#0E0B0B] dark:text-[#F5F5F7] sm:rounded-[28px] sm:p-8">
        <CrimsonTrails variant="hero" />
        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="flex items-center gap-3">
              <BrandMark size="md" stage />
              <div className="leading-tight">
                <div className="font-display text-[17px] font-semibold tracking-[-0.01em] text-[#FDFCF9] dark:text-[#F5F5F7]">
                  CardiRide
                </div>
                <div className="text-[13px] text-[#FDFCF9]/80 dark:text-[#AEAEB2]">
                  Mapúa University Intramuros
                </div>
              </div>
            </div>

            <h1 className="hig-large-title mt-5 text-[30px] text-[#FDFCF9] dark:text-[#F5F5F7] sm:text-[40px]">
              Mapúans Moving Mapúans
            </h1>
            <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-[#FDFCF9]/85 dark:text-[#AEAEB2]">
              Scheduled, cashless carpooling for Mapúa University students, faculty, and staff commuting to Intramuros.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button type="button" onClick={onPrimaryAction} className={btn('light')}>
              {isAuthenticated ? (
                <>
                  {isDriverMode ? 'Post a Trip' : 'Explore Rides'}
                  <ArrowRight className="h-4 w-4 text-[#8F161D]" />
                </>
              ) : (
                <>
                  <ArrowLeft className="h-4 w-4 text-[#8F161D]" />
                  Back to Sign In
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Section 1: Built for the Mapúa Commute */}
      <section aria-labelledby="about-pillars-heading" className="space-y-4">
        <div className="max-w-2xl">
          <h2 id="about-pillars-heading" className="hig-title-2 text-hig-label">
            Built for the Mapúa Commute
          </h2>
          <p className="mt-1.5 max-w-[68ch] text-[15px] leading-relaxed text-slate-500">
            Scheduled rides, verified campus members, and clear distance-based fares.
          </p>
        </div>

        <div className={`${cardCls} divide-y divide-[var(--hig-separator)] md:grid md:grid-cols-3 md:divide-x md:divide-y-0`}>
          {PILLARS.map(({ Icon, title, body }) => (
            <div key={title} className="space-y-2 p-5">
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0 text-hig-accent" strokeWidth={2} />
                <h3 className="hig-headline text-hig-label">{title}</h3>
              </div>
              <p className="text-[14px] leading-relaxed text-slate-500">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: How a Trip Works */}
      <section aria-labelledby="about-flow-heading" className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-5">
          <h2 id="about-flow-heading" className="hig-title-2 text-hig-label">
            How a Trip Works
          </h2>
          <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-slate-500">
            From posting a route to arriving on campus, every step is straightforward.
          </p>

          <div className={`${cardCls} mt-5 p-4`}>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-hig-accent">
              <MapPin className="h-4 w-4" />
              Destination
            </div>
            <div className="mt-1.5 font-display text-[17px] font-semibold tracking-[-0.01em] text-hig-label">
              Mapúa University Intramuros
            </div>
            <p className="mt-0.5 text-[13px] text-slate-500">
              658 Muralla St, Intramuros, Manila
            </p>
            <div className="mt-1.5 font-mono text-[12px] tabular-nums text-slate-400">
              14.5902° N, 120.9787° E
            </div>
          </div>
        </div>

        <ol className="relative space-y-5 lg:col-span-7">
          <span
            aria-hidden
            className="absolute bottom-8 left-[19px] top-5 w-px bg-[var(--hig-separator)]"
          />
          {RIDE_STEPS.map(({ step, Icon, title, body }) => (
            <li key={step} className="relative flex items-start gap-4">
              <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--hig-separator)] bg-hig-elevated font-mono text-[13px] font-semibold tabular-nums text-hig-label shadow-hig-card">
                {step}
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-hig-accent" strokeWidth={2} />
                  <h3 className="hig-headline text-hig-label">{title}</h3>
                </div>
                <p className="mt-1 max-w-[65ch] text-[14px] leading-relaxed text-slate-500">
                  {body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Section 3: One Account, Both Roles */}
      <section aria-labelledby="about-roles-heading" className="space-y-4">
        <div className="max-w-2xl">
          <h2 id="about-roles-heading" className="hig-title-2 text-hig-label">
            One Account, Both Roles
          </h2>
          <p className="mt-1.5 max-w-[68ch] text-[15px] leading-relaxed text-slate-500">
            Switch between Rider and Driver anytime once your vehicle details are saved in Profile.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className={`${cardCls} space-y-3.5 p-5`}>
            <div className="flex items-center justify-between border-b border-[var(--hig-separator)] pb-3">
              <h3 className="hig-headline text-hig-label">Rider</h3>
              <span className="text-[13px] font-medium text-slate-500">Reserve seats &amp; track live</span>
            </div>
            <ul className="space-y-2.5">
              {RIDER_CAPABILITIES.map(({ Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-[14px] leading-relaxed text-slate-600">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-hig-accent" strokeWidth={2} />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${cardCls} space-y-3.5 p-5`}>
            <div className="flex items-center justify-between border-b border-[var(--hig-separator)] pb-3">
              <h3 className="hig-headline text-hig-label">Driver</h3>
              <span className="text-[13px] font-medium text-slate-500">Share open seats &amp; earn</span>
            </div>
            <ul className="space-y-2.5">
              {DRIVER_CAPABILITIES.map(({ Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-[14px] leading-relaxed text-slate-600">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-hig-gold" strokeWidth={2} />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Section 4: Distance Tickets */}
      <section aria-labelledby="about-tickets-heading" className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 id="about-tickets-heading" className="hig-title-2 text-hig-label">
              Distance Tickets
            </h2>
            <p className="mt-1.5 max-w-[68ch] text-[14px] leading-relaxed text-slate-500">
              Fares are based automatically on the distance from your pick-up stop to Intramuros—no haggling and no loose change.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            Mutual ratings unlock after every completed ride
          </div>
        </div>

        <TicketTierLegend />

        {onOpenLegal && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hig-separator)] pt-4 text-[13px] text-slate-500">
            <span>Mapúa University Intramuros Campus Pilot · Protected under RA 10173</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="cursor-pointer font-semibold text-hig-accent underline-offset-2 hover:underline"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="cursor-pointer font-semibold text-hig-accent underline-offset-2 hover:underline"
              >
                Privacy Policy
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
