---
name: CardiRide
description: Mapúans Moving Mapúans — Verified Mapúa University Intramuros Carpooling
colors:
  cardinal-red: "#D62818"
  obsidian-ground: "#0A0909"
  obsidian-surface: "#131111"
  obsidian-inset: "#1A1717"
  warm-bone: "#EDE8E0"
  warm-ash: "#A8A097"
  amber-gold: "#F5B841"
  ticket-green: "#10B981"
  ticket-blue: "#38BDF8"
  daylight-paper: "#F4F1EA"
  daylight-surface: "#FDFCF9"
  daylight-ink: "#121010"
typography:
  display:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.25rem"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.038em"
  headline:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
rounded:
  md: "12px"
  lg: "20px"
  hero: "26px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.cardinal-red}"
    textColor: "{colors.warm-bone}"
    rounded: "{rounded.pill}"
    padding: "10px 20px"
  button-secondary:
    backgroundColor: "{colors.obsidian-inset}"
    textColor: "{colors.warm-bone}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  card-surface:
    backgroundColor: "{colors.obsidian-surface}"
    textColor: "{colors.warm-bone}"
    rounded: "{rounded.lg}"
    padding: "20px"
  input-field:
    backgroundColor: "{colors.obsidian-inset}"
    textColor: "{colors.warm-bone}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
---

# Design System: CardiRide

## Overview

**Creative North Star: "Night-Drive Intramuros Editorial"**

CardiRide pairs the nocturnal pulse of Manila avenue light trails with calm, high-contrast operational clarity for daily campus commuters. Threshold and hero surfaces carry deep obsidian asphalt (`obsidian-ground`), diffused Cardinal Red (`cardinal-red`) atmospheric glows, and subtle 35mm analog film grain; working screens strip away ornament so routes, stop timelines, live ETAs, distance tickets, and driver-rider chat read effortlessly under both night-drive and daylight conditions.

**Key Characteristics:**
- Dark-first obsidian palette with a synchronized warm limestone Daylight toggle for bright outdoor commuting
- Tight-tracked single-family grotesque typography (`Archivo`) paired with `JetBrains Mono` strictly for plates, 4-digit completion PINs, and coordinates
- Luminous, unmistakable distance ticket tiers (`GREEN` 0–5 km, `BLUE` 5–12 km, `GOLD` 12+ km) across cards, map stops, and ledgers
- Hairline-bordered dark charcoal and warm bone surfaces without nested card bloat or gratuitous glow halos

## Colors

The palette anchors on deep obsidian black and warm bone-white ink, punctuated by Cardinal Red for primary actions and traffic-signal clarity for distance tickets and live telemetry.

### Primary
- **Cardinal Red** (`cardinal-red`): Primary CTA buttons, active route lines, selected pick-up stop borders, and diffused atmospheric glows on auth and hero stages.

### Secondary
- **Amber Gold** (`amber-gold`): Ticket balance counters, stop sequence badges, driver rating stars, and ETA-to-Intramuros telemetry readouts.

### Tertiary
- **Ticket Emerald** (`ticket-green`): Short-distance (0–5 km) ticket badges, active GPS indicators, and verified/dispensed payout confirmations.
- **Ticket Sky** (`ticket-blue`): Medium-distance (5–12 km) ticket badges and verified payout status pills.

### Neutral
- **Obsidian Ground** (`obsidian-ground`): Default dark-mode viewport canvas and editorial hero backdrop.
- **Obsidian Surface** (`obsidian-surface`): Elevated card containers, modals, and chat panels.
- **Obsidian Inset** (`obsidian-inset`): Recessed metadata panels, form inputs, and segmented control tracks.
- **Warm Bone** (`warm-bone`): Primary headings, body copy, and high-contrast ink in dark mode.
- **Warm Ash** (`warm-ash`): Quiet secondary metadata, timestamps, and street addresses.
- **Daylight Paper / Surface / Ink** (`daylight-paper`, `daylight-surface`, `daylight-ink`): Warm bone-stone equivalents when Daylight mode is active.

**The Grain Boundary Rule.** Analog film grain and diffused crimson glows belong exclusively to the Auth threshold and Find Rides dispatch hero; working cards, tables, chat threads, and forms stay noise-free for instant scanability.

## Typography

**Display & Body Font:** `Archivo` (with `ui-sans-serif, system-ui, sans-serif` fallback)
**Mono Font:** `JetBrains Mono` (reserved strictly for license plates, 4-digit completion PINs, stop numbers, and campus coordinates)

**Character:** Tight-tracked editorial grotesque authority (`-0.038em` on display headlines) balanced with tabular numerals (`tabular-nums`) across all ticket counts, ETAs, and PHP payout figures.

### Hierarchy
- **Display** (700, 34px–64px, line-height 0.98–1.02): Auth thesis (`Mapúans moving Mapúans.`) and Find Rides hero headline.
- **Headline** (700, 28px–32px, line-height 1.08): Page headings (`Live map`, `Ticket wallet`, `My trips`, `Admin Cash Dispensing`).
- **Title** (700, 19px, line-height 1.25): Trip card origin routes (`SM City North EDSA`, `Alabang Town Center`).
- **Body** (400–500, 14px–15px, line-height 1.5): Supporting instructions, chat bubbles, and stop addresses (65–75ch max prose measure).
- **Label** (600, 11px–13px, line-height 1.3): Form labels, navigation pills, and ticket/status badges.

**The No-Kicker Rule.** Headings carry their own weight without uppercase eyebrow kickers stacked above them.

## Layout

- **Max container width:** `1280px` (`max-w-7xl`) centered with responsive horizontal padding (`16px` mobile, `24px` tablet, `32px` desktop).
- **Navigation shell:** Sticky `56px` glass header on desktop (`md+`) with single-line icon+label pills, ticket balance chip, Rider/Driver segmented switch, theme toggle, and sign-out; docked bottom navigation bar on mobile (`<768px`) with safe-area padding.
- **Work grids:** 2-column ride card grid (`lg:grid-cols-2`), 12-column split Auth stage (`1.05fr / 1fr`) and Live Map + Chat stage (`7 / 5` columns on `lg+`), and single-column `max-w-2xl` Profile settings flow.

## Elevation & Depth

Surfaces separate primarily through tonal stepping (`obsidian-ground` → `obsidian-surface` → `obsidian-inset`) and crisp `1px` warm-bone hairlines (`rgba(237, 232, 224, 0.085)`). Shadows are reserved for floating overlays, popovers, modals, and the hero dispatch card (`shadow-lift`).

**The Instant Theme Snap Rule.** Toggling between Obsidian and Daylight disables element CSS transitions for one frame so buttons, inputs, labels, and surfaces update in lockstep without intermediate contrast lag.

## Shapes

- **Pill controls (`9999px`):** All primary/secondary action buttons, navigation tabs, segmented tracks, search bar, and ticket/status pills.
- **Working cards & panels (`20px`):** Trip cards, telemetry cards, chat panel, and ledger containers.
- **Hero & modal sheets (`26px`):** Editorial dispatch hero and Create Trip modal sheet.
- **Inputs & inset rows (`12px`):** Text fields, selects, PIN chips, and stop rows.

## Components

### Buttons
- **Shape:** Full pill (`9999px`) with `200ms` active scale (`0.98`) feedback.
- **Primary:** Solid Cardinal Red fill (`#D62818`) with warm bone text (`#EDE8E0`) and `#E03626` hover.
- **Secondary / Ghost:** `1px` bordered `obsidian-inset` fill (`secondary`) or transparent hover surface (`ghost`).

### Ticket & Status Pills
- **Style:** Compact rounded pills (`11px` semibold) pairing a `8px` colored dot with tinted translucent fills and `1px` inset rings for `GREEN`, `BLUE`, and `GOLD` distance brackets.

### Cards / Containers
- **Corner Style:** `20px` radius (`rounded-[20px]`), `1px` hairline border, `20px–24px` internal padding, and `1px` divided footer action strip.

### Inputs / Fields
- **Style:** `12px` radius, `1px` border, `obsidian-inset` fill, native `<select>` picker icons suppressed (`appearance: none` + `::picker-icon { display: none }`) in favor of a single Lucide chevron, and `2px` Cardinal Red focus ring.

### Route Timeline (Signature Component)
- Vertical `1px` timeline spine connecting emerald driver origin, interactive radio-selectable numbered gold/crimson pick-up stops with per-stop distance ticket previews, and the Cardinal Red Mapúa Intramuros campus terminus.

## Do's and Don'ts

### Do:
- **Do** keep Obsidian (`#0A0909`) as the default theme and preserve full high-contrast legibility in Daylight (`#F4F1EA`).
- **Do** reserve analog film grain and diffused `#D62818` motion-blur trails for the Auth stage and Find Rides hero.
- **Do** apply `tabular-nums` to all ticket balances, ETAs, seat counts, distances, and PHP payouts.

### Don't:
- **Don't** add eyebrow kickers, gradient text, one-sided border accent bars, or unicode/emoji icons.
- **Don't** place zero-offset colored glow halos around operational cards, tables, or chat bubbles.
- **Don't** let navigation pills wrap onto multiple lines on desktop viewports.
