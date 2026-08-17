# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Existing implementation (incumbent, not re-asked): static HTML/CSS/vanilla JS frontend served by a Node.js/Express backend, JSON-file storage (`db.js`), session-based auth via `express-session`. No frontend framework/build step — pages are hand-authored HTML files under `public/`.

## Users

- **Primary: مزوّد الخدمة (Host)** — an individual or small operator in Syria who owns a furnished apartment, a hotel room/rooms, or a farm property, and wants to register it for future listing on Sham Stay. Registering pre-launch, before the marketplace itself is live. Comfortable with a simple phone/web form; not necessarily tech-savvy.
- **Secondary: الأدمن (Admin)** — internal Sham Stay operations staff who review registration submissions, verify legitimacy, and approve/reject hosts. Trained internal user, needs fast scanning and low-friction bulk review, not persuasion.

## Product Purpose

Sham Stay is a short/medium-term rental marketplace for Syria (furnished apartments, hotel rooms, farms) adapted to local constraints: cash and local bank-transfer payment (no reliable international card gateways due to sanctions), Arabic-first RTL, tolerant of unstable connectivity. This specific surface — the Provider Portal — is the pre-launch host-acquisition and vetting funnel: it lets hosts register their property/service interest, and lets Sham Stay's admin team manually verify and approve them ahead of the marketplace opening.

## Positioning

Sham Stay is not yet live — this page's job is recruiting **founding hosts** ("كن من الأوائل"). The pitch is early-access/first-mover opportunity for property owners, not proof of an established marketplace (no listings, no bookings, no track record exist yet to point to).

## Operating Context

- Registration → pending admin review → approved/rejected, with the host able to log back in anytime to check status.
- Admin reviews submissions in a dashboard (filter/search, per-submission detail view, approve/reject with an optional note that emails the host).
- Email notifications: to admin on new submission, to host on status change, and to host on password-reset request (SMTP-configured, optional in early/local testing).
- Hosts register one of three service types: شقة مفروشة (apartment), غرفة فندقية (hotel room), مزرعة (farm) — each attached to a city, unit count, and free-text description.
- Hosts may attach a proof document (ID or ownership) at registration, or upload/replace it later from their status page — a rejected host told "send a clearer document" has a way to act on that.
- Hosts who lose their password recover it themselves via an emailed single-use link, without contacting support.

## Capabilities and Constraints

- ID/ownership document upload is built (SRS FR-1.6): optional at registration, replaceable later, JPG/PNG/WEBP/PDF up to 5MB, stored outside the web root and served only through an authorization-checked route. Verification itself stays **manual** — the admin looks at the document and decides; there is no automated ID validation.
- No CSV export in this version (explicitly descoped by the user earlier).
- Data storage is a local JSON file and uploaded documents are local files, not a database or object store — acceptable at current scale, documented as an upgrade path. Both live under `data/`, which must be on a persistent disk in production.
- Rate limiting is per-process and in-memory — correct for the single-process deployment documented, not for a multi-process cluster.
- Arabic RTL is mandatory throughout; English is not required in this version.
- No payment, booking, or listing-management functionality belongs on this surface — that is later, separate SRS scope.

## Brand Commitments

- Wordmark and palette are fixed by the user-supplied brand PDF (`shamstaylogosystem.pdf`): Apricot `#CD8E63`, Apricot Deep `#B87549`, Cream `#FBF7EF`, Sage `#7F9073`, Brown Deep `#453626`, Brown Mid `#7A573E`. Wordmark typeface Poppins (Latin), Cairo (Arabic). Mark: a house-in-a-circle icon with a small leaf sprout.
- The mark was recreated as SVG (`public/img/logo-mark.svg`) because the PDF was a spec sheet, not an exported asset; user has not supplied the original vector file. Treat the recreation as provisional and swappable.
- Tagline in brand system: "FIND YOUR STAY" (EN) / "فنادق · شقق · فيلات · مزارع" (AR subline).

## Evidence on Hand

- No real usage numbers exist yet (no cities count, no host count, no commission figure to publish) — confirmed by user. Copy must not invent statistics, testimonials, or claims of an operating marketplace.
- No real property photography available. User confirmed direction: an **original geometric/architectural illustration system** evoking Syrian residential and rural architecture (arches, courtyards, terracotta roof lines, farm/orchard motifs) rather than stock photography — illustrated/abstract, not photographic realism, and not generic/stock-feeling.
- Brand PDF is the only visual asset on hand.

## Product Principles

1. Honesty over polish-by-fabrication: an early, unlaunched platform should read as an confident *opportunity*, not a mature marketplace it isn't yet.
2. Two visitor modes on one codebase: the public/landing surface persuades (Persuade mode — earn the registration), the logged-in and admin surfaces operate (Operate mode — fast, scannable, low-friction task completion). Do not blur the two.
3. Arabic RTL is not a mirrored afterthought — type, iconography, and spacing must be authored for RTL reading order, not flipped from an LTR default.
4. Brand palette and type are fixed inputs, not negotiable; craft is expressed through composition, illustration, motion and hierarchy, not by drifting the palette.
5. Every screen must survive real Syrian usage conditions in spirit (simple forms, low cognitive load, tolerant of a non-technical host filling this out on a phone).

## Accessibility & Inclusion

No formal standard specified by the user. Given a non-tech-savvy primary user filling this out on a phone, default to strong contrast, generous tap targets, and forgiving form validation as a product-level requirement, not just a nicety.
