---
name: apple-hig-design-philosophy
description: >-
  Project-agnostic Apple Human Interface Guidelines (HIG) + Liquid Glass design
  philosophy for web and mobile interfaces. Enforces content-first hierarchy,
  Light Mode ceramic tile depth, OLED Dark Mode parity, No Glass-on-Glass,
  concentric geometry, uniform iconography, role-pure UX, Apple HIG copy, and
  mobile/desktop visual verification.
---

# Apple HIG + Liquid Glass Design Philosophy

Apply this design philosophy whenever designing, auditing, or refining a frontend interface so it feels native, calm, tactile, and cohesive across Light and Dark modes.

## 1. Core Tenets

### Deference & Accent Restraint
- **Content leads; chrome recedes.** Reserve the project's primary brand accent for ≤ 12% of any operational screen—primary CTAs, active navigation indicators, and key focus states.
- Never flood full-page operational backgrounds with heavy brand color; let neutral semantic surfaces carry the layout so every interactive target is unmistakable.

### Content vs. Controls (The No Glass-on-Glass Rule)
- **Content plane (Opaque):** Lists, cards, forms, and dashboards sit on opaque semantic surfaces separated by tonal contrast and subtle hairline borders.
- **Control plane (Liquid Glass):** Reserve translucent Liquid Glass (`backdrop-filter: blur(24px–28px) saturate(180%–210%)`, crisp top specular rim, soft diffused ambient shadow) strictly for floating navigation bars, bottom capsule docks, toolbars, and map/media overlays.
- **Never stack glass on glass.** Placing a translucent panel directly over another translucent panel destroys contrast and optical depth.

### Light & Dark Mode Parity
- **Semantic tokens only:** Never hardcode raw `#FFFFFF`, `#000000`, or arbitrary grays in components. Bind every surface, label, separator, and accent to adaptive CSS variables (`prefers-color-scheme` + explicit light/dark toggle).
- **Distinctive Light Mode (Ceramic Depth):** Avoid flat white-on-gray monotony. Give Light Mode tiles a subtle vertical porcelain sheen (`linear-gradient(180deg, #FFFFFF 0%, #FAF7F5 100%)`), a crisp top specular rim (`inset 0 1px 0 rgba(255, 255, 255, 0.96)`), soft grounded ambient shadow, and subtle top-left corner tint washes + tinted hairline borders matched to each tile's accent hue.
- **OLED Dark Mode:** Pair a true black (`#000000`) canvas with elevated slate (`#1C1C1E` / `#2C2C2E`) surfaces, subtle inner top edge highlights (`inset 0 1px 0 rgba(255, 255, 255, 0.06)`), and slightly brighter, non-halating dark-mode accent tints.

### Concentric Geometry
- Nested rounded elements must share curvature math with their parent container: `R_inner = max(8px, R_outer - padding)`.
- Standard scale: `8px` compact badges, `12px` recessed inputs & small squircles, `16px–18px` cards & tiles, `20px–28px` unified mobile docks & modal sheets, `9999px` pill buttons, segmented controls, and floating docks.

### Uniform Iconography & Tile Cohesion
- Icons inside a shared dock, toolbar, or action grid must have **identical visual weight**: same dimensions, same foreground contrast (e.g., crisp white glyphs on balanced saturated gradients), same top specular rim, and identical neutral grounding shadows—never mix solid glossy squircles with pale outlined placeholders or uneven neon glow halos.
- Avoid double-boxing on mobile (e.g., 4 tiny bordered cards each wrapping a bordered icon). Group compact mobile actions into a single unified elevated dock tile or clean frameless icon row.

### Role-Pure & Mode-Pure UX
- Strictly tailor navigation tabs, hero CTAs, quick actions, and empty states to the user's active role or mode. Never display creation actions to a consumer-only mode or discovery/browse tabs to a creator-only mode, and guard routes when switching modes.

### Typography & Tabular Data
- Use the native San Francisco system stack (`-apple-system, BlinkMacSystemFont, "SF Pro Display"/"SF Pro Text", system-ui, sans-serif`) with optical negative tracking on headings (`-0.015em` to `-0.025em`) and `text-wrap: balance`.
- Apply `font-variant-numeric: tabular-nums` to every price, balance, countdown, ETA, and counter so numbers align vertically and never jitter on live updates.

### Tactile Spring Motion & Accessibility
- **Touch targets:** Minimum `44px × 44px` on all interactive buttons, tabs, and icon controls.
- **Spring physics:** Use spring-decelerated curves (`cubic-bezier(0.22, 1, 0.36, 1)` for layouts/sheets; `cubic-bezier(0.32, 0.72, 0, 1)` for press feedback) with subtle active compression (`scale(0.95–0.97)`).
- **Mandatory fallbacks:** Respect `@media (prefers-reduced-transparency: reduce)` (resolve Liquid Glass to opaque elevated surfaces with crisp 1px borders) and `@media (prefers-reduced-motion: reduce)` (disable transforms and transitions).

### Apple HIG Copy Hygiene
- Keep labels concise, active, and human. Controls name their action; errors state the problem and the recovery.
- Never ship internal or developer jargon (`WIP`, `prototype`, `testing`, `TODO`, platform-specific words like `iPhone` in web copy) in user-facing UI.

## 2. Application Workflow

1. **Tokenize first:** Define or align semantic `--hig-*` CSS variables and Tailwind theme tokens (surfaces, labels, separators, brand accents, ceramic tile surface, Liquid Glass, radii, shadows, spring easing) before editing components.
2. **Audit & simplify:** Remove double-boxing, inconsistent icon treatments, role-leaking buttons, flat Light Mode cards, and non-HIG copy.
3. **Verify before finishing:**
   - Run typecheck (`tsc --noEmit`) and production build (`vite build` or project equivalent).
   - Inspect rendered mobile (`390×844`) and desktop layouts in **both Light and Dark modes**—confirming 0 console errors, 0 horizontal overflow, crisp contrast, and untruncated labels/placeholders.
