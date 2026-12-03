# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Mapúa University Intramuros Students (`@mymail.mapua.edu.ph`)** commuting to campus who book carpool seats ahead of schedule (`RIDER`) or offer seats (`DRIVER`) once vehicle details are registered.
- **Mapúa University Intramuros Faculty & Staff (`@mapua.edu.ph`)** commuting to campus as drivers or riders, plus admin/faculty cash-dispensing reviewers (`is_admin` or `FACULTY` role) who verify and dispense driver ticket payouts.

## Product Purpose

CardiRide ("Mapúans Moving Mapúans") is a verified institutional carpooling platform serving the single fixed destination of **Mapúa University Intramuros (658 Muralla St, Intramuros, Manila; `14.5902, 120.9787`)**. It coordinates pre-booked rides, along-the-way pickup points, cashless distance-based ticket escrow, live GPS & ETA tracking, driver-rider trip chat, completion PIN verification, mutual ratings, and cash payout dispensing.

## Positioning

Institutional verification (`@mymail.mapua.edu.ph` / `@mapua.edu.ph` email verification), strict ≥ 12-hour advance pre-booking enforced in API and PostgreSQL, single fixed Intramuros campus destination, and a closed-loop color-coded distance ticket economy (`GREEN` 0–5 km / 10 tickets / ₱50, `BLUE` 5–12 km / 20 tickets / ₱100, `GOLD` 12+ km / 35 tickets / ₱175) with atomic escrow and campus cash dispensing.

## Operating Context

- Used on mobile phones (on the road / at pickup points / checking live ETA and completion PINs) and desktop browsers (browsing upcoming carpools, posting routes on an interactive map, reconciling ticket ledgers, and dispensing payouts).
- Both nocturnal/commute lighting (early morning & night drives) and bright outdoor daylight commuting are real usage conditions, so the experience defaults to dark obsidian (`#0A0909`) with an optional high-contrast daylight mode toggle.

## Capabilities and Constraints

- Existing React 18 + TypeScript + Vite + Tailwind CSS + Leaflet (`react-leaflet`) + `socket.io-client` frontend communicating with untouched backend REST (`/api/*`) and Socket.IO (`trip:join`, `location:update`, `location:broadcast`, `eta:update`, `chat:message`) contracts.
- Roles & Tabs: `explore` (Find Rides & Route Map), `activity` (Live Tracker, Upcoming Bookings/Trips & History), `wallet` (Ticket Wallet & Driver Cash-out), `admin` (Admin Cash Dispensing for Faculty/Admin), `profile` (Profile, Vehicle, Theme, and Ratings).
- All 3 distance ticket tiers (`GREEN`, `BLUE`, `GOLD`) must remain unmistakable and legible in both obsidian dark mode and daylight mode.
- Trip booking enforces ≥ 12-hour advance rule; completion uses 4-digit rider PIN or rider arrival confirmation.

## Brand Commitments

- Brand name: **CardiRide** — tagline **"Mapúans Moving Mapúans"**.
- Existing brand assets in `frontend/public/`: `cardiride-icon.png` (faceted geometric red cardinal + road pin mark) and `cardiride-logo.png` (winged cardinal + gold road pin wordmark).
- Visual direction pinned by user brief: moody, cinematic, editorial aesthetic inspired by crimson motion-blur light trails over deep obsidian black (`#0A0909`), subtle analog film grain on hero and auth surfaces, diffused Cardinal Red (`#D62818`) atmospheric glows, and warm bone-white (`#EDE8E0`) tight-tracked grotesque typography with quiet, minimal metadata — balanced with crystal-clear legibility for routes, live ETAs, color-coded distance tickets, and driver-rider chat.
- Dark-first obsidian (`#0A0909`) default with an optional high-contrast daylight mode toggle.

## Evidence on Hand

- Full-stack repository in `C:\Users\brian\OneDrive\Desktop\CardiRide` (`backend/`, `database/`, `frontend/`).
- Demo accounts seeded in `database/seed.sql` (`engr.santos@mapua.edu.ph`, `jdelacruz@mymail.mapua.edu.ph`, `mreyes@mymail.mapua.edu.ph`).
- No fabricated commercial testimonials, pricing tiers outside `ticketTiers.ts`, or unimplemented backend claims.

## Product Principles

1. **Legibility under motion:** Route origins, pickup stops, live ETAs, completion PINs, and ticket colors read at a glance in a moving car or dim street light.
2. **Institutional trust without friction:** Mapúa verification, escrow status, and 12-hour booking rules are stated plainly in the product's vocabulary.
3. **Calm, nocturnal precision:** Atmospheric crimson trails and grain live on the auth/hero threshold; working operational screens stay razor-sharp, high-contrast, and free of clutter.
4. **One shared system across modes:** Every button, input, pill, ticket badge, map marker, and modal speaks the same obsidian-and-bone editorial language in dark mode and crisp warm-stone in daylight mode.
