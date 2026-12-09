# Marginalia design system

## Direction: "night desk" (v2)

v1 was a light-first "analyst's dossier"; the user judged it too basic. v2 is dark-first and built around one idea: **you can see the evidence trail**. A near-black desk, warm paper source documents, an electric-violet signal colour, and six signature pieces (below). Light theme remains available.

## Signature pieces

| Piece | What it does | Where |
|---|---|---|
| Entrance | First visit only: the top conflict, then straight to its board. Add `?nointro` to skip | `components/Entrance.tsx` |
| Evidence board | Source excerpts pinned as paper scraps, threads to the finding, "Walk me through it" lights each source in turn; shows up to 4 sources | `pages/Board.tsx` |
| Evidence scale | Conflicting figures drawn to one scale, gap hatched, lowest in red; each bar opens its citation | `components/viz.tsx` `EvidenceScale` |
| Trail line | Glowing dashed curve from the selected citation chip to the passage; hidden below 1100px or when either end is out of view | `TrailLine` |
| Briefing | Data-driven headline, three counts and the top finding, labelled "Not yet reviewed" | `pages/Overview.tsx` |
| Case constellation | Requested amount (log) against open findings; shape and fill encode risk band | `Constellation` |

## References inspected (in Chrome, 5 Dec 2026)

| Reference | What was observed | What we take | What we avoid |
|---|---|---|---|
| Pinterest: "fintech risk intelligence dashboard" | Results split between dense light terminals with one large figure and decorative dark "AI control" concepts | One dominant figure with a time series beside it | Dark node-graph spectacle |
| Pinterest: "document review workspace UI evidence panel" | Offer-letter editor with a left outline, a paper page and highlighted passage; right-hand detail drawer with a process history | Outline + paper + highlight; drawer with audit history | Folder-tile file managers |
| Pinterest: "editorial financial data visualization light ui serif" | Serif headline over a pale dashboard; collision-risk screen with a 48.2% figure, hairline plots and one saturated blue | Serif/sans pairing; hairline charts; single strong accent | Mock-up gloss, soft green gradients |
| linear.app | Very quiet chrome, small sidebar type, muted inactive items | Compact sidebar, quiet active state, keyboard-first | Copying its near-black brand look |
| ramp.com | Invoice drawn as paper with "matched" and "flagged for review" annotation cards | Evidence as annotated documents | Acid-yellow brand colour |
| mercury.com | Calm type and restraint | Restraint in tone | Scenic hero imagery |
| docs.stripe.com/stripe-apps/design | Deliberately limited custom colour to keep contrast and consistency | A closed token set, no ad-hoc colours | |
| Pinterest: "dark fintech intelligence" (v2, brief look) | Dark surfaces with one luminous accent | Basis for the dark direction | Decorative glow with no data |
| middesk.com (6 Dec 2026) | Business-verification and risk product: deep green hero, serif headline, lime button | Confirmed the serif-on-dark direction | Green and lime: this is their territory, so we moved off mint |
| kyriba.com, ramp.com (6 Dec 2026) | Dark teal with lime-yellow; white with lime | Same finding: green and lime dominate fintech | Lime accents |
| moodys.com, creditsafe.com (6 Dec 2026) | Navy with orange and violet imagery; red on dark | Red is owned by the risk brand: keep red only for conflicts | Red as brand colour |
| stripe.com, mercury.com (6 Dec 2026) | Indigo and violet buttons on light or scenic pages | Violet reads as trust in finance | Gradient ribbons, scenic photography |
| Pinterest: "collapsible sidebar navigation", "dashboard sidebar" (6 Dec 2026) | Sidebars with a switcher on top, a search field with a key hint, small-caps section labels, a tinted pill for the active item, and icon-rail variants with a label flyout | Section labels, search with hint, tinted active item, icon rail with tooltips | Copying any single pin's layout |
| 21st.dev sidebar components (6 Dec 2026) | Collapsible and expandable sidebars with toggle buttons | Toggle that keeps the same items in rail form | No 21st code was copied |
| Google Images: "collapsible sidebar navigation dashboard ui design" (6 Dec 2026) | Expanded and icon-rail versions shown side by side (Dribbble, Behance, Figma results); count badges on items; a person card at the foot of the sidebar; hover-to-expand variants | Count badge on the review queue; a "Reviewing as" card that shrinks to an avatar | Hover-to-expand (moves content unpredictably); decorative illustrations in the sidebar |
| Google Images: "dark risk analytics dashboard ui design evidence review" (6 Dec 2026) | Many dark dashboards with neon blue and green charts, heat maps and glow; one light risk dashboard with an annotation callout | Confirmed callouts on a chart work; our restrained single accent is already less busy than most | Neon multi-colour charts, glow with no data behind it |
| 21st.dev table components | Plain hairline tables with small status pills and a column filter row | Hairline rows, filter bar above | Marketing blocks, shaders; no 21st code was copied |

## Type

| Role | Face | Size / line |
|---|---|---|
| Display | Newsreader 500 | 40 / 44 |
| Page title | Newsreader 500 | 28 / 34 |
| Section heading | Instrument Sans 600 | 15 / 20 |
| Body | Instrument Sans 400 | 14 / 21 |
| Metadata | Instrument Sans 500 | 12 / 16 |
| Figures | IBM Plex Mono, tabular | contextual |
| Document text | Newsreader 400 | 15 / 25 |

Minimum text size is 12px.

## Space, shape, depth

- Spacing scale: 4, 8, 12, 16, 24, 32, 48.
- Radius: 4 (badges), pill segmented controls, 16 (panels), 22 (briefing).
- Depth: soft panel shadow with a top edge highlight; glow is reserved for selection, the primary action and the evidence trail.
- Source documents and the briefing keep their own fixed tones in both themes (paper stays paper, the briefing stays dark).

## Colour decision (v3)

The earlier mint accent sat in the crowded green and lime space seen on the sites above. The accent is now **electric violet** (`#9b8cff` dark, `#4a3fd0` light). **Green is reserved for "a person confirmed this"**, red for conflicts, amber for warnings, cyan for unresolved. The paper highlight stays yellow because that is how marked-up documents look.

Measured contrast (WCAG ratio): every text and accent colour is at least 5.1:1 in light and 6.0:1 in dark on its surface; button text on the accent is 7.1:1 or better.

## Colour tokens

The values live at the end of `frontend/src/styles.css`, which overrides the earlier v1 block. Key ones: dark paper `#070914`, surface `#0e1120`, accent `#9b8cff`, critical `#ff7a68`, warn `#ffc261`, verified `#6fe0a0`; light paper `#efeff6`, accent `#4a3fd0`.

## Meaning without colour

Every status has an icon, a word and a shape.

**Severity:** Critical = filled octagon; High = triangle; Medium = diamond; Low = circle.

**Provenance** (how a statement was produced):

| Kind | Mark | Line style |
|---|---|---|
| Source fact | quote icon | solid left rule |
| Calculated | calculator icon | double left rule |
| Model interpretation | sparkle icon, "Model, unverified" | dashed left rule |
| Unresolved | question icon | dotted left rule |

**Review:** Pending = hollow circle; Confirmed = check; Dismissed = slash; Needs information = clock. Nothing is called "verified" until a person records a decision.

## Components

- Buttons: primary (ink-accent fill), secondary (hairline), tertiary (text), destructive (critical outline, fill on confirm), icon-only (with tooltip and aria-label). Height 32, 28 compact.
- Sidebar: 232px with three labelled groups (Work, Judgement, System), a search field with ⌘K hint, and a close button in the header. Closing it (button, `[`, or ⌘/Ctrl+B) leaves a 68px icon rail with tooltips; the choice is remembered in localStorage (`ct-side`). Under 1100px it is always a rail; under 720px a bottom bar. Active item: tinted wash and a 3px accent bar.
- Tables: 40px rows, sticky head, sortable headers with arrow and aria-sort, hover tint, Enter opens the row, visible pagination.
- Dialogs for consequential decisions; drawers for detail; toasts say what happened and what to do next.
- Loading: skeletons matching final layout. Empty: what is empty, why, one action. Error: cause and retry.
- Icons: lucide for interface actions; custom marks for the logo and the four provenance kinds (`components/icons.tsx`). Primary buttons have a light sweep on hover and a pressed state.

## Motion

120ms hover, 180ms panels and dialogs, ease-out. Scale bars grow in once, panels nudge up on entry (transform only, so content is never invisible), and the trail line's dashes flow. Citation jump scrolls the passage into view and pulses its mark once. `prefers-reduced-motion` removes transforms and smooth scrolling.

## Interaction principles

1. A selected finding is the single source of truth: viewer, outline and trail follow it, and it lives in the URL.
2. Every figure can be traced to a passage or a stated calculation.
3. Keyboard: Cmd/Ctrl+K command palette, J/K to move between findings, Esc closes overlays, visible 2px accent focus ring.
4. Synthetic data is labelled on every screen.

## Implementation map

| Rule | Where |
|---|---|
| Tokens, type, layout, motion, print | `frontend/src/styles.css` |
| Status, severity, provenance badges, dialogs, toasts, states | `frontend/src/components/ui.tsx` |
| Paper sheet and cited spans | `frontend/src/components/Sheet.tsx`, `frontend/src/lib/highlight.ts` |
| Decision confirmation | `frontend/src/components/DecisionDialog.tsx` |
| Selection in the URL | `frontend/src/pages/Workspace.tsx` |

Differences from the first intent: below 1100px the workspace becomes three tabs (not a drawer), and selects are native (not searchable) because every list is short. The command menu covers search across cases. Charts are hand-built SVG.

## Name and mark

**Marginalia**: the notes a careful reader writes in the margin of a document. That is what the product produces: a note beside every passage, saying what it is and where it conflicts.

**Logo system (final, 6 Dec 2026).** One idea at two scales: a page held between two margin columns, with a gold note on its first line.

| Piece | File | Use |
|---|---|---|
| Lockup (page icon and name) | `frontend/public/logo-citation.svg`, `logo-citation-dark.svg`; component `Lockup` | 120px wide and up: landing nav and footer, sign-in, open sidebar, README, documents |
| Page icon alone | `frontend/public/logo-citation-icon.svg`, `logo-citation-icon-dark.svg`; component `PageIcon` | 64px wide and up: sign-in art, first-visit screen, loading screen |
| Small icon | `frontend/public/logo-mark.svg`, `favicon.svg`; component `Mark` | Under 100px: favicon, collapsed and tablet sidebar, app icon, avatars, loading screen |

The small icon is a simplified redraw of the lockup's icon (three lines instead of seven, heavier strokes) on the violet badge, because the full icon turns to stripes at 32px. Both carry the gold note. Regenerate the small icon with `scripts/build_brand.py` (run from `frontend/`).

**Retired:** the serif-M mark (v2) and its lockups. It tested well at small sizes, but the page lockup was chosen as the brand, so the small icon follows it.

**Lockup source.** The lockup was supplied as a vector trace of an externally produced image. The traced file had an opaque grey background and letter counters filled with that grey; here the background is removed, the counters are real holes (an SVG mask), and colours are brand colours (ink `#11122a`, violet `#6a5cf0` on light and `#9b8cff` on dark, gold `#ffc861`). The `Lockup` component switches between the two files with the theme. **Open questions before launch:** the image's origin and licence were not established, and no trademark or similarity search has been done on the mark or the name.

Naming history (6 Dec 2026): first called CreditTrail (not usable); then Threadline. Clew (a UK risk-software vendor) and Cairn (a citation-based compliance research tool) were rejected as too close after a web search. Marginalia was chosen by the user from a shortlist. **No trademark or domain search has been done for Marginalia**; the name is also used by other products outside this field, so check before launch.

## Accounts, roles and the front door

**Where things live.** Signed-out visitors see the landing page at `/` (also `/welcome` for anyone) and the sign-in page at `/login`. Everything else redirects to sign-in and returns you to where you were. Signed in, `/` is the Overview.

**Roles (enforced by the API, `backend/app/main.py` `WRITE_ROLES`; the UI reads the same table from `/api/auth/me`):**

| Role | Can | Cannot |
|---|---|---|
| Analyst | Read everything, start applications, upload, re-run checks | Record review decisions, change thresholds |
| Reviewer | Confirm or dismiss findings, close a case | Change thresholds, manage people |
| Administrator | All of the above, thresholds, people and roles | |

**Two ways in.** Public demo: choose one of three fictional personas, no password exists. Private install: `CT_AUTH=1`, `CT_USER_PASSWORD` (the password for the seeded accounts, hashed with scrypt, never stored in the repository) and optionally `CT_SESSION_SECRET`. Sessions are an HMAC-signed HttpOnly cookie that lasts 12 hours; five failed sign-ins lock that email and address for ten minutes. With none of these set the app stays open and single-user, as before.

**Attribution.** The server records the signed-in person as the reviewer; a name typed into a request is ignored. Sign-in, sign-out and role changes are written to the audit trail.

**Not built:** invitations, password reset, MFA, single sign-on, per-case permissions, or a rule that a reviewer cannot decide on a case they prepared. The in-memory sign-in throttle resets on restart and is per process.

References viewed for the landing and sign-in pages (Google Images, 6 Dec 2026, in the built-in browser; screenshots looked at, no pages opened):

| Search | What was observed | What we took | What we avoided |
|---|---|---|---|
| "premium saas landing page hero design dark fintech" | Dark pages with a large headline on the left and a dashboard or device mock-up on the right; glow in orange or violet; many with stock photography | Headline-left, evidence-visual-right; a single glow behind the visual | Stock photos, device mock-ups, "growth" claims and invented figures |
| "split screen login page ui design role selection dashboard" | Split-screen sign-ins with brand art on one half; "Select role" screens that show roles as large cards | Split layout; roles as cards. Here each card is a person with a stated permission line | Stock photos of people, social-login rows (there is no social login) |

The landing illustration is built from a real synthetic finding in the demo data ("Turnover conflicts by 28.0%": £2,600,000 on the application form against £1,872,500 on the tax return) and is captioned as an illustration.
