/**
 * Scrollspy — scroll-linked navigation for a same-document table of contents.
 *
 * Marks exactly one link in the rail with aria-current="location" as the
 * reader scrolls, and slides a visual indicator to it.
 *
 * Design notes worth knowing before you change anything here:
 *
 * 1. The IntersectionObserver is the *driver*, not the decision-maker. Its
 *    callback tells us "something crossed the activation zone, look again";
 *    the actual choice is recomputed from live geometry. A callback-only
 *    implementation (activate whatever entry reports isIntersecting) breaks
 *    in three ways this avoids: two sections in the zone at once, a section
 *    shorter than the zone that never reports intersecting, and stale
 *    entries delivered after a fast scroll.
 *
 * 2. The activation zone is a horizontal band starting just below the sticky
 *    header. Without that offset the "current" section flips while its
 *    heading is still hidden behind the header — the reader sees one
 *    heading and the rail claims another.
 *
 * 3. Header height is measured, never assumed. It changes when a title wraps
 *    at narrow widths, so the observer is rebuilt when it does.
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    // Extra breathing room below the header before a section counts as current.
    activationOffset: 12,
    // How far down the viewport the activation band extends, as a fraction.
    // Only affects how often the observer fires, not which section wins.
    bandFraction: 0.45,
  };

  function toArray(list) {
    return Array.prototype.slice.call(list);
  }

  function prefersReducedMotion() {
    return (
      global.matchMedia &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  /**
   * @param {object}      options
   * @param {Element}     options.nav        the <nav> holding the links
   * @param {string}      options.linkSelector
   * @param {Element}     [options.header]   sticky header to offset by
   * @param {Element}     [options.indicator] element to slide to the active link
   * @returns {{ destroy: function, refresh: function }}
   */
  function init(options) {
    var nav = options.nav;
    if (!nav) return noop();

    var links = toArray(nav.querySelectorAll(options.linkSelector || 'a[href^="#"]'));
    if (links.length === 0) return noop();

    var header = options.header || null;
    var indicator = options.indicator || null;
    var activationOffset =
      options.activationOffset != null ? options.activationOffset : DEFAULTS.activationOffset;
    var bandFraction =
      options.bandFraction != null ? options.bandFraction : DEFAULTS.bandFraction;

    // Pair every link with the element it points at, dropping links whose
    // target is missing rather than throwing later on a null rect.
    var targets = [];
    links.forEach(function (link) {
      var id = decodeURIComponent(link.hash.slice(1));
      var el = id && document.getElementById(id);
      if (el) targets.push({ link: link, el: el, id: id });
    });
    if (targets.length === 0) return noop();

    var activeId = null;
    var observer = null;
    var rafId = 0;
    var parkOffset = 0;

    function headerHeight() {
      return header ? header.getBoundingClientRect().height : 0;
    }

    /**
     * Where a fragment jump actually parks a section top, read from the
     * sections' own scroll-margin-top rather than assumed. Cached: computed
     * styles are expensive, and this only changes when layout does.
     */
    function measureParkOffset() {
      var max = 0;
      targets.forEach(function (t) {
        var v = parseFloat(global.getComputedStyle(t.el).scrollMarginTop);
        if (v > max) max = v;
      });
      parkOffset = max || 0;
    }

    /**
     * The line a section's top must reach to count as current.
     *
     * It has to sit at or below where scroll-margin-top parks a jumped-to
     * section. If the line is even a pixel above that point, clicking a rail
     * link lands the section *below* the line, it fails the test, and the
     * rail highlights the previous entry — the most visible way this
     * component can be wrong. Deriving it from the CSS keeps the two in
     * agreement when either is changed.
     */
    function activationLine() {
      return Math.max(headerHeight() + activationOffset, parkOffset + 2);
    }

    function atPageBottom() {
      // Within a pixel of the end: the last section may be too short to ever
      // reach the activation line, so nothing else can mark it current.
      var scrolled = global.scrollY + global.innerHeight;
      return scrolled >= document.documentElement.scrollHeight - 1;
    }

    /** The section to mark, decided from live geometry. Always returns one. */
    function currentTarget() {
      if (atPageBottom()) return targets[targets.length - 1];

      var line = activationLine();
      var found = null;
      for (var i = 0; i < targets.length; i++) {
        // A tolerance of 1px absorbs sub-pixel layout rounding, which would
        // otherwise leave a section flickering on and off at the boundary.
        if (targets[i].el.getBoundingClientRect().top <= line + 1) {
          found = targets[i];
        } else {
          break; // targets are in document order; the rest are further down
        }
      }
      // Above the first section (page top, or a tall lede) — the first
      // section is the honest answer; leaving nothing current is worse.
      return found || targets[0];
    }

    function moveIndicator(link) {
      if (!indicator) return;
      // offsetTop/offsetHeight are relative to the nearest positioned
      // ancestor, which the stylesheet guarantees is the list.
      indicator.style.height = link.offsetHeight + 'px';
      indicator.style.transform = 'translateY(' + link.offsetTop + 'px)';
      indicator.removeAttribute('hidden');
    }

    function apply(target) {
      if (!target || target.id === activeId) return;
      activeId = target.id;

      targets.forEach(function (t) {
        if (t === target) {
          // aria-current="location" is the value for "this is the spot in a
          // set the user is currently at" — not "true", not "page".
          t.link.setAttribute('aria-current', 'location');
        } else {
          t.link.removeAttribute('aria-current');
        }
      });

      moveIndicator(target.link);
    }

    function update() {
      apply(currentTarget());
    }

    // Coalesce bursts of observer callbacks into one read per frame, so a
    // fast scroll does one layout read instead of one per crossing.
    function scheduleUpdate() {
      if (rafId) return;
      rafId = global.requestAnimationFrame(function () {
        rafId = 0;
        update();
      });
    }

    function buildObserver() {
      if (observer) observer.disconnect();

      measureParkOffset();
      var line = activationLine();
      // Band from just under the header down the viewport. Negative bottom
      // margin shrinks the root upward; clamped so a short viewport (or a
      // header taller than the band) can't invert the zone.
      var bottom = Math.max(
        0,
        global.innerHeight - line - global.innerHeight * bandFraction
      );

      observer = new IntersectionObserver(scheduleUpdate, {
        rootMargin: -line + 'px 0px ' + -bottom + 'px 0px',
        threshold: [0, 1],
      });

      targets.forEach(function (t) {
        observer.observe(t.el);
      });
      update();
    }

    // The end of the document rarely produces a crossing of the activation
    // band, so the bottom-of-page case needs its own trigger.
    var tailObserver = new IntersectionObserver(scheduleUpdate, {
      rootMargin: '0px 0px 0px 0px',
      threshold: [0, 1],
    });
    tailObserver.observe(targets[targets.length - 1].el);

    // A wrapped title changes the header height, which changes the whole
    // activation zone — rebuild rather than drift.
    var lastHeaderHeight = headerHeight();
    var resizeObserver = null;
    if (global.ResizeObserver) {
      resizeObserver = new ResizeObserver(function () {
        var h = headerHeight();
        if (Math.abs(h - lastHeaderHeight) > 0.5) {
          lastHeaderHeight = h;
          buildObserver();
        } else {
          // Width changes reflow the rail; the indicator must follow.
          var t = currentTarget();
          if (t) moveIndicator(t.link);
        }
      });
      if (header) resizeObserver.observe(header);
      resizeObserver.observe(nav);
    }

    function onResize() {
      buildObserver();
    }
    global.addEventListener('resize', onResize);

    // Jumping via a link or the back button lands outside the observer's
    // notion of "changed", so nudge it.
    global.addEventListener('hashchange', scheduleUpdate);

    if (prefersReducedMotion() && indicator) {
      indicator.style.transition = 'none';
    }

    buildObserver();

    return {
      refresh: update,
      destroy: function () {
        if (observer) observer.disconnect();
        tailObserver.disconnect();
        if (resizeObserver) resizeObserver.disconnect();
        if (rafId) global.cancelAnimationFrame(rafId);
        global.removeEventListener('resize', onResize);
        global.removeEventListener('hashchange', scheduleUpdate);
        targets.forEach(function (t) {
          t.link.removeAttribute('aria-current');
        });
      },
    };
  }

  function noop() {
    return { refresh: function () {}, destroy: function () {} };
  }

  global.Scrollspy = { init: init };
})(window);
