const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://localhost:4201/index.html';
const SHOTS = path.join(__dirname, 'shots');

let pass = 0, fail = 0;
function check(label, cond, detail = '') {
  if (cond) { console.log(`  PASS  ${label}`); pass++; }
  else { console.log(`  FAIL  ${label}${detail ? `\n        ${detail}` : ''}`); fail++; }
}

// The single most important invariant: never two, never zero.
async function currentIds(page) {
  return page.$$eval('.toc-link[aria-current="location"]', (els) =>
    els.map((e) => e.getAttribute('href'))
  );
}

// The page sets scroll-behavior: smooth, so window.scrollTo animates.
// Sampling mid-flight reads a position the reader never stopped at, so every
// scroll in this suite jumps instantly and then waits for it to settle.
async function scrollTo(page, y) {
  await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y);
  await waitForScrollEnd(page);
}

async function scrollSectionUnderHeader(page, id) {
  await page.evaluate((sid) => {
    const el = document.getElementById(sid);
    const header = document.querySelector('.site-header').getBoundingClientRect().height;
    window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - header - 4,
                      behavior: 'instant' });
  }, id);
  await waitForScrollEnd(page);
}

// Waits for scrolling to genuinely stop, then lets the rAF-coalesced observer
// update run. Two equal samples are not enough: an ease-out smooth scroll
// decelerates enough near the end to look stationary between polls, which is
// exactly the window that produced false failures here. Require sustained
// stillness instead.
async function waitForScrollEnd(page) {
  await page.waitForFunction(() => {
    const y = window.scrollY;
    if (window.__lastY === y) {
      window.__stillCount = (window.__stillCount || 0) + 1;
    } else {
      window.__stillCount = 0;
      window.__lastY = y;
    }
    return window.__stillCount >= 3; // ~150ms of no movement
  }, null, { timeout: 8000, polling: 50 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => { window.__lastY = undefined; window.__stillCount = 0; });
}

async function settle(page) {
  await waitForScrollEnd(page);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  // CHROMIUM_PATH lets a preinstalled browser be used when the bundled
  // Playwright build is not the one available on the machine.
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
  );

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(BASE, { waitUntil: 'load' });
  await settle(page);

  console.log('== 1. structure and semantics ==');
  check('nav has accessible name', await page.$eval('#toc', (n) => {
    const id = n.getAttribute('aria-labelledby');
    return Boolean(id && document.getElementById(id) && document.getElementById(id).textContent.trim());
  }));
  check('rail is a nav landmark', await page.$eval('#toc', (n) => n.tagName === 'NAV'));
  check('links are same-document fragments', await page.$$eval('.toc-link', (ls) =>
    ls.length > 0 && ls.every((l) => l.getAttribute('href').startsWith('#'))));
  check('every link resolves to a real target', await page.$$eval('.toc-link', (ls) =>
    ls.every((l) => document.getElementById(decodeURIComponent(l.hash.slice(1))))));
  check('indicator is not inside the list', await page.$eval('#toc-indicator', (el) =>
    el.closest('ol') === null));
  check('indicator hidden from a11y tree', await page.$eval('#toc-indicator', (el) =>
    el.getAttribute('aria-hidden') === 'true'));
  const linkCount = await page.$$eval('.toc-link', (l) => l.length);

  console.log('== 2. exactly one aria-current at page top ==');
  let cur = await currentIds(page);
  check('exactly one current on load', cur.length === 1, `got ${JSON.stringify(cur)}`);
  check('first section current at top', cur[0] === '#why', `got ${cur[0]}`);
  check('uses location, not true/page', await page.$eval(
    '.toc-link[aria-current]', (e) => e.getAttribute('aria-current')) === 'location');

  await page.screenshot({ path: path.join(SHOTS, '01-top.png') });

  console.log('== 3. the rail actually sticks ==');
  const headerH = await page.$eval('.site-header', (h) => h.getBoundingClientRect().height);
  const tocTopBefore = await page.$eval('#toc', (n) => n.getBoundingClientRect().top);
  await scrollTo(page, 1500);
  const tocTopAfter = await page.$eval('#toc', (n) => n.getBoundingClientRect().top);
  check('rail stays in view while scrolling',
    tocTopAfter >= headerH - 1 && tocTopAfter < 200,
    `before=${tocTopBefore.toFixed(0)} after=${tocTopAfter.toFixed(0)} headerH=${headerH.toFixed(0)}`);
  check('rail does not slide under the header', tocTopAfter >= headerH - 1,
    `toc top ${tocTopAfter.toFixed(1)} vs header ${headerH.toFixed(1)}`);

  console.log('== 4. exactly one current at every scroll depth ==');
  const maxScroll = await page.evaluate(() =>
    document.documentElement.scrollHeight - window.innerHeight);
  let violations = [];
  for (let y = 0; y <= maxScroll; y += 90) {
    await scrollTo(page, y);
    const ids = await currentIds(page);
    if (ids.length !== 1) violations.push(`y=${y} -> ${ids.length} current`);
  }
  check(`exactly one current across ${Math.ceil(maxScroll / 90) + 1} scroll positions`,
    violations.length === 0, violations.slice(0, 5).join('; '));

  console.log('== 5. the current link matches the heading on screen ==');
  // For each section, scroll so its heading sits just under the header and
  // assert the rail names that section.
  const sectionIds = await page.$$eval('.section', (s) => s.map((e) => e.id));
  let mismatches = [];
  for (const id of sectionIds) {
    await scrollSectionUnderHeader(page, id);
    const ids = await currentIds(page);
    if (ids.length !== 1 || ids[0] !== '#' + id) {
      mismatches.push(`${id} -> ${JSON.stringify(ids)}`);
    }
  }
  check(`rail names the section under the header (${sectionIds.length} sections)`,
    mismatches.length === 0, mismatches.join('; '));

  console.log('== 6. bottom of page resolves the last section ==');
  await scrollTo(page, await page.evaluate(() => document.documentElement.scrollHeight));
  cur = await currentIds(page);
  check('exactly one current at bottom', cur.length === 1, `got ${JSON.stringify(cur)}`);
  check('last section current at bottom', cur[0] === '#edge-cases', `got ${cur[0]}`);
  await page.screenshot({ path: path.join(SHOTS, '02-bottom.png') });

  console.log('== 7. scrolling back up tracks in reverse ==');
  await scrollTo(page, 0);
  cur = await currentIds(page);
  check('returns to first section at top', cur[0] === '#why' && cur.length === 1, `got ${JSON.stringify(cur)}`);

  console.log('== 8. the moving indicator ==');
  const atTop = await page.$eval('#toc-indicator', (el) => ({
    hidden: el.hasAttribute('hidden'),
    transform: getComputedStyle(el).transform,
    height: el.getBoundingClientRect().height,
  }));
  check('indicator visible after first measurement', !atTop.hidden);
  check('indicator has height', atTop.height > 4, `height=${atTop.height}`);

  // Move to a later section and confirm the bar translated to that link.
  await page.click('.toc-link[href="#indicator"]');
  await waitForScrollEnd(page);
  await page.waitForTimeout(350); // indicator transition
  const moved = await page.evaluate(() => {
    const bar = document.getElementById('toc-indicator');
    const link = document.querySelector('.toc-link[href="#indicator"]');
    const b = bar.getBoundingClientRect();
    const l = link.getBoundingClientRect();
    return { delta: Math.abs(b.top - l.top), barH: b.height, linkH: l.height,
             transform: getComputedStyle(bar).transform };
  });
  check('indicator aligns with the active link', moved.delta <= 2,
    `offset by ${moved.delta.toFixed(1)}px`);
  check('indicator height matches the link', Math.abs(moved.barH - moved.linkH) <= 2,
    `bar=${moved.barH.toFixed(1)} link=${moved.linkH.toFixed(1)}`);
  check('indicator animates via transform', /matrix|translate/.test(moved.transform),
    moved.transform);

  console.log('== 9. clicking a link does not hide the heading ==');
  const headingPos = await page.evaluate(() => {
    const h = document.querySelector('#indicator > h2').getBoundingClientRect();
    const header = document.querySelector('.site-header').getBoundingClientRect();
    return { headingTop: h.top, headerBottom: header.bottom };
  });
  check('heading clears the sticky header after fragment nav',
    headingPos.headingTop >= headingPos.headerBottom - 1,
    `heading top ${headingPos.headingTop.toFixed(1)} vs header bottom ${headingPos.headerBottom.toFixed(1)}`);
  check('clicked section becomes current',
    (await currentIds(page))[0] === '#indicator');
  await page.screenshot({ path: path.join(SHOTS, '03-after-click.png') });

  console.log('== 9b. activation line agrees with scroll-margin-top ==');
  // Regression guard: if the activation line sits above where a fragment jump
  // parks a section, every rail click highlights the previous entry.
  const geom = await page.evaluate(() => {
    const sec = document.getElementById('indicator');
    const header = document.querySelector('.site-header').getBoundingClientRect().height;
    return {
      parkedTop: sec.getBoundingClientRect().top,
      scrollMarginTop: parseFloat(getComputedStyle(sec).scrollMarginTop),
      header,
    };
  });
  check('jumped section parks at its scroll-margin-top',
    Math.abs(geom.parkedTop - geom.scrollMarginTop) <= 2,
    `parked at ${geom.parkedTop.toFixed(1)}, scroll-margin-top ${geom.scrollMarginTop}`);
  // Every section, clicked from the rail, must mark itself.
  const allIds = await page.$$eval('.toc-link', (ls) => ls.map((l) => l.getAttribute('href')));
  const clickMiss = [];
  for (const href of allIds) {
    await page.click(`.toc-link[href="${href}"]`);
    await waitForScrollEnd(page);
    const ids = await currentIds(page);
    if (ids.length !== 1 || ids[0] !== href) clickMiss.push(`${href} -> ${JSON.stringify(ids)}`);
  }
  check(`clicking each of ${allIds.length} rail links marks that link`,
    clickMiss.length === 0, clickMiss.join('; '));

  console.log('== 10. keyboard and focus ==');
  await page.click('.toc-link[href="#indicator"]');
  await waitForScrollEnd(page);
  check('sections are focusable targets', await page.$$eval('.section', (s) =>
    s.every((e) => e.getAttribute('tabindex') === '-1')));
  const focusedId = await page.evaluate(() => document.activeElement && document.activeElement.id);
  check('focus moved into the clicked section', focusedId === 'indicator', `activeElement=#${focusedId}`);
  check('skip link present and targets main', await page.$eval('.skip-link', (a) =>
    a.getAttribute('href') === '#main' && Boolean(document.getElementById('main'))));

  // Focus ring must be visible on rail links.
  await scrollTo(page, 0);
  // Keyboard focus, not page.focus(): :focus-visible only matches when the
  // browser decides focus should be shown, which programmatic focus doesn't.
  await page.evaluate(() => document.querySelector('.toc-link[href="#why"]').focus());
  await page.keyboard.press('Tab');
  const ring = await page.$eval('.toc-link[href="#markup"]:focus', (el) => {
    const s = getComputedStyle(el);
    return { w: s.outlineWidth, style: s.outlineStyle };
  });
  check('rail links show a focus ring', parseFloat(ring.w) >= 2 && ring.style !== 'none',
    JSON.stringify(ring));

  console.log('== 11. deep link on load ==');
  const deep = await ctx.newPage();
  await deep.goto(BASE + '#keyboard', { waitUntil: 'load' });
  await waitForScrollEnd(deep);
  const deepCur = await deep.$$eval('.toc-link[aria-current="location"]', (e) =>
    e.map((x) => x.getAttribute('href')));
  check('deep link marks its section on load', deepCur.length === 1 && deepCur[0] === '#keyboard',
    `got ${JSON.stringify(deepCur)}`);
  const deepHeading = await deep.evaluate(() => {
    const h = document.querySelector('#keyboard > h2').getBoundingClientRect();
    return h.top - document.querySelector('.site-header').getBoundingClientRect().bottom;
  });
  check('deep-linked heading clears the header', deepHeading >= -1, `gap ${deepHeading.toFixed(1)}px`);

  // Landing on a fragment must be an instant jump, not a long animated
  // journey from the top of the document.
  const jump = await ctx.newPage();
  await jump.goto(BASE + '#edge-cases', { waitUntil: 'domcontentloaded' });
  const early = await jump.evaluate(() => window.scrollY);
  check('deep link lands instantly, not by animating', early > 1000, `scrollY right after load = ${early}`);
  await jump.close();
  await deep.close();

  console.log('== 12. resize rebuilds the activation zone ==');
  await page.setViewportSize({ width: 700, height: 700 });
  await page.waitForTimeout(300);
  await scrollTo(page, 0);
  const narrowSections = await page.$$eval('.section', (s) => s.map((e) => e.id));
  let narrowMismatch = [];
  for (const id of narrowSections.slice(0, 5)) {
    await scrollSectionUnderHeader(page, id);
    const ids = await currentIds(page);
    if (ids.length !== 1 || ids[0] !== '#' + id) narrowMismatch.push(`${id} -> ${JSON.stringify(ids)}`);
  }
  check('still correct after viewport resize', narrowMismatch.length === 0, narrowMismatch.join('; '));
  await page.screenshot({ path: path.join(SHOTS, '04-narrow.png'), fullPage: false });

  console.log('== 13. mobile layout ==');
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = await mob.newPage();
  await m.goto(BASE, { waitUntil: 'load' });
  await m.waitForTimeout(300);
  const overflow = await m.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no horizontal page scroll on mobile', overflow <= 1, `overflow=${overflow}px`);
  const mobCur = await m.$$eval('.toc-link[aria-current="location"]', (e) => e.length);
  check('exactly one current on mobile', mobCur === 1, `got ${mobCur}`);
  await m.screenshot({ path: path.join(SHOTS, '05-mobile.png'), fullPage: false });
  await mob.close();

  console.log('== 14. reduced motion ==');
  const rm = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  const r = await rm.newPage();
  await r.goto(BASE, { waitUntil: 'load' });
  await r.waitForTimeout(250);
  const rmState = await r.evaluate(() => {
    const bar = document.getElementById('toc-indicator');
    return { inline: bar.style.transition, computed: getComputedStyle(bar).transitionDuration };
  });
  check('indicator transition disabled under reduced motion',
    rmState.inline === 'none' || parseFloat(rmState.computed) <= 0.001,
    JSON.stringify(rmState));
  const rmScroll = await r.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  check('smooth scrolling disabled under reduced motion', rmScroll === 'auto', rmScroll);
  await rm.close();

  console.log('== 15. works without JavaScript (links still navigate) ==');
  const nojs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 860 } });
  const n = await nojs.newPage();
  await n.goto(BASE + '#exactly-one', { waitUntil: 'load' });
  await n.waitForTimeout(200);
  const nojsScrolled = await n.evaluate(() => window.scrollY);
  check('fragment navigation works with JS off', nojsScrolled > 100, `scrollY=${nojsScrolled}`);
  const nojsCurrent = await n.$$eval('.toc-link[aria-current]', (e) => e.length);
  check('no false current state with JS off', nojsCurrent === 0, `got ${nojsCurrent}`);
  await nojs.close();

  console.log('== 16. no JavaScript exceptions ==');
  check('no uncaught exceptions', errors.length === 0, errors.join('\n        '));

  await browser.close();
  console.log(`\nlinks in rail: ${linkCount}`);
  console.log(`PASS: ${pass}   FAIL: ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nrunner error:', e.message);
  process.exit(1);
});
