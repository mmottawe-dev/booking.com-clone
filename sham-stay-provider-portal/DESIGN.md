# Design

<!-- impeccable:design-doc — written from the built world (Dar Dimashqi / courtyard threshold) -->

## World

**Dar Dimashqi — the courtyard threshold.** The Damascene courtyard house: a
plain street facade with a single arched doorway (iwan) opening onto a
warm interior court. Registration is staged as crossing that threshold, not
filling a form. Chosen with the user over the assigned "terraced orchard"
alternative from the direction round (seed `fd963960`).

Mode split: `index.html` runs Persuade (earns the registration, full
illustrated hero). `register.html`, `login.html`, `dashboard.html`,
`forgot-password.html`, `reset-password.html`, `admin-login.html`,
`admin-dashboard.html` run Operate (task-focused, same
vocabulary at low volume — an arch-capped "niche" header instead of the
full illustration, no decorative motion).

The two recovery pages carry their own niche-cap glyphs in the same drawn
line-art family: a key for "request a link", a padlock under an arch for
"set a new password". Recovery is staged as being let back through the same
door, not as an error screen.

## Palette (fixed brand commitment — do not alter)

| Role | Token | Hex | Source |
|---|---|---|---|
| Page ground / plaster wall | `--wall` | `#FBF7EF` | Cream |
| Section banding | `--wall-shade` | `#F3EBDA` | derived |
| Card / raised surface | `--court` | `#FFFFFF` | — |
| Headings, doorframe, ink | `--ink` | `#453626` | Brown Deep |
| Body text, mid-wood | `--ink-mid` | `#7A573E` | Brown Mid |
| Muted text | `--ink-soft` | `#6E655D` | derived |
| Primary accent (brand) | `--brand-apricot-deep` | `#B87549` | Apricot Deep |
| Button/CTA solid fill | inline `#A3673F` / hover `#8F5834` | — | darkened from Apricot Deep specifically so white button text clears 4.5:1 (raw `#B87549` only reaches 3.46:1) |
| Secondary/garden accent | `--sage` | `#7F9073` | Sage — also `approved` status color |
| Link text (body-size) | `--ink-mid` | `#7A573E` | terracotta reserved for buttons/badges/large accents, not body links (3.46:1 vs 6.03:1) |

Color strategy: **Committed** on the Persuade landing (cream ground, one
saturated terracotta action color carrying the primary CTA), **Restrained**
on Operate screens (mostly ink-on-cream/white, terracotta only for the
primary action button).

## Type

- Wordmark: Poppins Medium/600, `letter-spacing: -0.035em`, "sham" in
  `--ink`, "stay" in `--ink-mid`. Fixed brand commitment.
- Everything else: Cairo (400–800). Fixed brand commitment.
- Display heading: `clamp(2.1rem, 1.35rem + 3.2vw, 3.8rem)`, weight 800.
- Body measure capped at `--measure: 68ch`.
- No kicker/eyebrow labels anywhere (craft-floor ban) — the brand's own
  Arabic subline ("فنادق · شقق · فيلات · مزارع") lives only in the closing
  footer brand signature, never floated above a page heading.

## Motif vocabulary

- **Iwan arch** — the recurring structural shape: the hero doorway, every
  `.niche`/`.niche-cap` card header, the status niche on the provider
  dashboard, the CTA button itself (door-leaf shaped).
- **Arcade divider** (`/img/arcade.svg`) — a repeating colonnade row marking
  section changes on the landing page, in place of a plain `<hr>`.
- **Mashrabiya lattice** (`/img/lattice.svg`) — authored geometric pattern,
  reserved for very low-opacity background texture, never a focal element.
- **Apricot branch** (`/img/apricot-branch.svg`) — line-art citrus motif for
  empty states (echoes the hero courtyard tree and the brand's own
  "Apricot" palette name).
- All icons are authored SVG line art (stroke `currentColor` where they
  need to recolor inside a status niche) — no emoji, no glyph icons.

## Motion

One signature moment: on the hero, `#courtyard-scene` performs a single
"door-open" reveal (`scaleY` from a visible sliver to full, transform-origin
bottom, `cubic-bezier(0.16,1,0.3,1)` ease-out-expo, ~1.3s) — not repeated
elsewhere. Scroll sections use `.reveal`/`.reveal-stagger` (IntersectionObserver,
`public/js/reveal.js`) with a **2.5s safety-net timeout** that force-reveals
any section the observer missed — content is never permanently hidden if JS
is slow, blocked, or the page is entered via anchor/back-forward navigation.
`prefers-reduced-motion` disables all of it via a blanket rule in
`style.css`.

## Components

- `.niche` / `.niche-cap` — arch-plate header fused to a card body (login,
  register, admin-login, provider status).
- `.path-list` — the "من الباب إلى الفناء" timeline: a dotted vertical
  line with alternating-weight medallions (first step larger/terracotta —
  the primary action — remaining steps quieter). Deliberately not a
  same-size icon+heading+text card grid (craft-floor default) for the whole
  page; the one place three genuinely equal, parallel items appear (the
  three service types) does use matched niche tiles, which is a legitimate
  parallel-triad use, not the page's structural default.
- `.data-table` / `.filters` — Operate-mode admin table: dense, scannable,
  tabular numerals, no decorative motion.
- `.file-drop` — the proof-document field. The native `input[type=file]`
  cannot be styled and its button text does not localize consistently, so it
  is made transparent and stretched over an authored plate; the real input
  keeps its place in the accessibility tree (never `display:none`) and the
  focus ring is drawn on the plate via `:focus-within`. Selecting a file
  swaps the plate's title for the filename and its hint for the file size.
- `.modal.modal-wide` — the admin detail view. Its header is the same `--ink`
  arch plate as `.niche-cap`, so opening a record reads as stepping into
  another niche rather than as a generic dialog. Body scrolls inside
  `.modal-scroll`; the decision buttons sit in a fixed `.modal-footer` so
  they stay reachable in a long record. The confirm dialog stacks above it
  (later in DOM, same z-index) and Escape closes only the topmost.
- `.doc-card` — one row for an attached document: icon, filename (truncated
  with ellipsis, never wrapping), size and upload date, and the open action.
  Used identically on the provider dashboard and inside the admin detail
  view, so a document looks the same to whoever is looking at it.
- `.status-niche` — arch plate colored by state (pending = terracotta,
  approved = sage, rejected = danger), drawn checkmark/clock/cross icon,
  never emoji.

## Accessibility

- All body/placeholder text verified ≥4.5:1 against its background
  (computed via WCAG relative-luminance, not eyeballed); large/bold button
  text ≥4.5:1 as well (button fill deliberately darkened past the raw brand
  token for this reason — see Palette table).
- Custom `:focus-visible` ring (terracotta, 2.5px, offset) — never relies on
  the browser default blue outline.
- Themed selection color, scrollbar, and form-field states (hover, focus,
  error, disabled, loading) are all authored, not left as browser defaults.

## Known gaps / next steps

- Logo mark (`/img/logo-mark.svg`) is a recreation from the brand PDF spec
  sheet, not an exported original asset — swap when the real file exists.
- The admin detail view previews images inline but not PDFs — a PDF is
  opened in a new tab instead, deliberately, since same-origin PDF rendering
  is the one document type that can carry script.
- The admin table now carries nine columns; on a narrow screen it relies on
  `.table-wrap`'s horizontal scroll. Admin review is assumed to happen on a
  desktop; if that assumption breaks, this table wants a card layout at
  small widths rather than a scrollbar.
- Build is code-led: no image-generation tool was available in this
  environment, so the direction round shipped as a text/structural
  decision with the user rather than a rendered comp; there is no approved
  comp to hold the build against pixel-for-pixel.
