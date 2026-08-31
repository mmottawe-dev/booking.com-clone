# Scrollspy

A scroll-linked "On this page" rail: same-document fragment links kept beside
the article with `position: sticky`, and an `IntersectionObserver` that keeps
**exactly one** link marked with `aria-current="location"` as the reader
scrolls.

```
src/index.html      demo article (replace with your content)
src/scrollspy.css   rail + layout styles
src/scrollspy.js    the component — no dependencies, no build step
build.js            inlines src/ into dist/index.html (single self-contained file)
dist/index.html     generated; do not edit
test/scrollspy.test.js  browser test suite (Playwright)
```

## Using it on your own article

1. Give every section you want tracked an `id` and the `.section` class
   (or set `scroll-margin-top` on it yourself — see *Offsets* below).
2. Build the rail as a labelled `<nav>` of fragment links.
3. Call `Scrollspy.init`.

```html
<nav id="toc" aria-labelledby="toc-heading">
  <h2 id="toc-heading">On this page</h2>
  <div class="toc-list-wrap">
    <span class="toc-indicator" id="toc-indicator" aria-hidden="true" hidden></span>
    <ol class="toc-list">
      <li><a class="toc-link" href="#intro">Introduction</a></li>
    </ol>
  </div>
</nav>

<script src="./scrollspy.js"></script>
<script>
  Scrollspy.init({
    nav: document.getElementById('toc'),
    linkSelector: '.toc-link',
    header: document.querySelector('.site-header'),
    indicator: document.getElementById('toc-indicator'),
  });
</script>
```

### Options

| Option | Default | Meaning |
|---|---|---|
| `nav` | — | The element containing the links. Required. |
| `linkSelector` | `a[href^="#"]` | Which links to track. |
| `header` | `null` | Sticky header to offset the activation zone by. Measured live. |
| `indicator` | `null` | Element slid to the active link. Omit for no moving bar. |
| `activationOffset` | `12` | Extra px below the header before a section counts. |
| `bandFraction` | `0.45` | Depth of the activation band. Affects callback frequency only. |

Returns `{ refresh(), destroy() }`. Call `refresh()` if you change the content
height yourself; `destroy()` removes every listener and all `aria-current`
attributes.

## Offsets — the part that goes wrong

Two numbers have to agree, or clicking a rail link highlights the **previous**
entry:

- where a fragment jump parks a section (`scroll-margin-top`), and
- the line a section's top must cross to count as current.

The script reads the sections' computed `scroll-margin-top` and keeps its
activation line at or below it, so changing the CSS cannot desync them.

Two related traps, both hit while building this:

- **Do not also set `scroll-padding-top` on `html`.** It does not act as a
  fallback for `scroll-margin-top` — the two *compound*, parking sections at
  twice the intended offset.
- **Do not leave `scroll-behavior: smooth` on `html` unconditionally.** A page
  loaded with a fragment in the URL will animate the reader from the top all
  the way down. Add the behaviour after `load` (`.js-smooth-scroll` here) so
  the landing jump is instant and only in-page clicks glide.

## Accessibility

- The `<nav>` is named via `aria-labelledby`, so it is distinguishable from
  other navigation landmarks.
- Exactly one link carries `aria-current="location"` — the value meaning
  "the item in this set representing the user's current position". Never
  `true`, never `page`, never two at once, never zero.
- The current entry is signalled three ways — bar position, weight, colour —
  so it survives greyscale and colour vision deficiency.
- Sections carry `tabindex="-1"` so fragment navigation moves focus into them.
- A skip link bypasses the rail.
- `prefers-reduced-motion` drops the indicator transition and smooth scrolling.
- Without JavaScript the rail is still a working table of contents; it simply
  stops tracking, and no link claims to be current.

## Behaviour at the edges

| Situation | Behaviour |
|---|---|
| Above the first section | First link is current (never zero). |
| Two sections in the activation zone | Last one whose top is above the line wins. |
| Short final section | Page-bottom check marks it; it need not reach the line. |
| Fast scrolling | Decision recomputed from live geometry, so stale entries can't win. |
| Resize / header rewrap | Observer rebuilt; indicator repositioned. |
| Deep link on load | Instant jump, correct link marked before first paint settles. |
| Link pointing at a missing `id` | Skipped when pairing, rather than throwing. |

## Verification

40 checks in Chromium (`test/scrollspy.test.js`), covering: exactly-one-current across
every scroll position on the page; the rail naming the section actually under
the header; clicking each of the 9 links marking that link; page top and page
bottom; the indicator's alignment with its link; deep links; resize; mobile;
reduced motion; and the no-JavaScript floor.

## Rebuilding `dist/`

```bash
node build.js
```

`src/` is the source of truth. `dist/index.html` is the same page with the CSS
and JS inlined, for dropping into hosts that disallow external requests.

## Running the tests

The suite drives a real browser, so it needs Playwright and a static server:

```bash
npm install playwright          # once
npx playwright install chromium # once
python3 -m http.server 4201 --directory src &
node test/scrollspy.test.js   # CHROMIUM_PATH=... if using a preinstalled browser
```

The test scrolls instantly (`behavior: 'instant'`) and waits for sustained
stillness before sampling. Both matter: with smooth scrolling on, sampling
mid-animation reads positions the reader never stopped at, and two equal
samples are not enough to call a scroll finished — an ease-out decelerates
enough near the end to look stationary between polls.
