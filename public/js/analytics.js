// Click events for Google Analytics 4 and SeriouslySimpleAnalytics, under the same name in both, plus
// scroll-depth and dwell-time events for GA4. (SeriouslySimpleAnalytics measures those two itself.)
// GA4 events go through the Google tag (GTM-PRM59MXZ → G-BFQPRFB23X) via gtag(), defined in the head.
//
//   scroll_depth   { percent_scrolled: 10, 20, … 100 }
//   time_on_page   { seconds_on_page: 1, 2, … 60, then 65, 70, … 3660 }
//   click_<name>   { element_name, link_text, link_url, link_id, element_type, page_section }
//
// Each scroll and time milestone is sent at most once per page view, so the count of an event for a
// given value is the number of page views that got that far down the page, or stayed that long.
// Every click on a clickable element is sent, as an event named after the element (click_tier_annual,
// click_nav_your_box, …), so GA's Events report lists each element on its own row with no setup.
(function () {
  if (typeof window.gtag !== 'function') return;

  // ---- Clicks on clickable elements ----------------------------------------
  // link_text, link_url and link_id reuse the parameter names behind GA4's built-in "Link text",
  // "Link URL" and "Link ID" dimensions. Typed form values are never sent.
  const CLICKABLE = [
    'a[href]', 'area[href]', 'button', 'summary', 'select',
    'input[type="submit"]', 'input[type="button"]', 'input[type="reset"]', 'input[type="image"]',
    'input[type="checkbox"]', 'input[type="radio"]', 'input[type="file"]', 'input[type="range"]', 'input[type="color"]',
    '[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]', '[role="option"]',
    '[role="checkbox"]', '[role="radio"]', '[role="switch"]', '[onclick]',
  ].join(',');
  const clean = (s, max = 100) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

  function clickedElement(target) {
    const el = target.closest(CLICKABLE);
    if (el) return el;
    // A label hands its click on to its checkbox or file input, which is logged instead.
    const label = target.closest('label');
    if (label && label.control) return null;
    // Anything else with a pointer cursor. The cursor is inherited, so take the outermost element
    // of the pointer run that starts at the clicked element.
    let found = null;
    for (let n = target; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).cursor !== 'pointer') break;
      found = n;
    }
    return found;
  }

  function elementType(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'a' || tag === 'area') return 'link';
    if (tag === 'input') return ['submit', 'button', 'reset', 'image'].includes(el.type) ? 'button' : el.type;
    return el.getAttribute('role') || tag;
  }

  function elementText(el) {
    let text = el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText);
    if (!text && el.tagName === 'INPUT') text = ['submit', 'button', 'reset'].includes(el.type) ? el.value : el.alt || el.name;
    if (!text && el.tagName !== 'SELECT') text = el.innerText;
    if (!text) {
      const img = el.querySelector('img[alt]');
      text = img ? img.alt : el.title || el.name;
    }
    return clean(text);
  }

  // Nearest enclosing element with an id (a page section, form or popup), else header/footer/nav.
  function pageSection(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (n.id) return n.id;
      if (/^(HEADER|FOOTER|NAV)$/.test(n.tagName)) return n.tagName.toLowerCase();
    }
    return '';
  }

  const slug = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  // The element's data-track name (set in the page templates), else its page section plus its text,
  // e.g. "sub_a_friend_send_private_invitation".
  function elementName(el, text) {
    const tracked = slug(el.dataset && el.dataset.track);
    if (tracked) return tracked;
    return [slug(pageSection(el)), slug(text) || slug(elementType(el))].filter(Boolean).join('_');
  }

  // GA4 event names are at most 40 characters: letters, digits and underscores.
  function sendClick(name, params) {
    const eventName = ('click_' + name).slice(0, 40).replace(/_+$/, '');
    const details = { element_name: clean(name), ...params };
    window.gtag('event', eventName, details);
    ssaQueue.push([eventName, details]);
    sendQueuedToSsa();
  }

  // SeriouslySimpleAnalytics' script may still be loading, so clicks wait here until it is ready.
  // flush() sends them at once: a checkout click is about to leave the page.
  const ssaQueue = [];
  function sendQueuedToSsa() {
    const ssa = window.__webAnalytics;
    if (!ssa || !ssaQueue.length) return;
    try {
      while (ssaQueue.length) ssa.track(...ssaQueue.shift());
      ssa.flush();
    } catch (_) {
      // Analytics must never break the page.
    }
  }
  window.addEventListener('load', sendQueuedToSsa);

  // Capture phase, so handlers that stop the click from bubbling don't hide it.
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    // A popup's dark backdrop closes the popup when clicked directly.
    if (target.classList.contains('modal-backdrop')) {
      sendClick(slug(target.dataset.track) || 'popup_backdrop', {
        link_text: 'Popup background (closes popup)', link_url: '', link_id: target.id,
        element_type: 'backdrop', page_section: target.id,
      });
      return;
    }
    const el = clickedElement(target);
    if (!el) return;
    const text = elementText(el);
    sendClick(elementName(el, text), {
      link_text: text,
      link_url: clean(el.href && typeof el.href === 'string' ? el.href : ''),
      link_id: clean(el.id),
      element_type: elementType(el),
      page_section: clean(pageSection(el)),
    });
  }, true);

  // ---- Scroll depth --------------------------------------------------------
  // Depth is how far down the page the bottom of the screen has reached, the same measure GA4's
  // built-in 90% "scroll" event uses. A tall screen already shows the first 10% or so on arrival.
  const SCROLL_MARKS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  let scrollSent = 0; // SCROLL_MARKS[scrollSent] is the next mark to send
  let scrollQueued = false;

  function checkScroll() {
    scrollQueued = false;
    const doc = document.documentElement;
    // A page that fits on screen has been seen in full.
    const percent = doc.scrollHeight <= window.innerHeight
      ? 100
      : ((window.scrollY + window.innerHeight) / doc.scrollHeight) * 100;
    // 1% slack so rounding at the very bottom still counts as 100.
    while (scrollSent < SCROLL_MARKS.length && percent >= Math.min(SCROLL_MARKS[scrollSent], 99)) {
      window.gtag('event', 'scroll_depth', { percent_scrolled: SCROLL_MARKS[scrollSent] });
      scrollSent++;
    }
    if (scrollSent === SCROLL_MARKS.length) {
      window.removeEventListener('scroll', queueScroll);
      window.removeEventListener('resize', queueScroll);
    }
  }

  // Throttled with a timer rather than requestAnimationFrame: some embedded/in-app browsers stop
  // painting frames while still reporting the page as visible, which would stall a rAF throttle.
  function queueScroll() {
    if (!scrollQueued) {
      scrollQueued = true;
      setTimeout(checkScroll, 150);
    }
  }

  window.addEventListener('scroll', queueScroll, { passive: true });
  window.addEventListener('resize', queueScroll, { passive: true });
  // Covers pages restored mid-scroll and short pages that never scroll.
  window.addEventListener('load', checkScroll);

  // ---- Dwell time (focused time only) --------------------------------------
  // Every second for the first minute, then every 5 seconds for the next hour.
  const TIME_MARKS = [];
  for (let s = 1; s <= 60; s += 1) TIME_MARKS.push(s);
  for (let s = 65; s <= 60 + 3600; s += 5) TIME_MARKS.push(s);

  // Time only counts while the tab is showing and the window has focus. Switching tabs, switching
  // to another app, or opening a file picker pauses it.
  //
  // While counting, a check runs at least every 5 seconds (at each mark), so a longer gap between
  // checks means the page was frozen, e.g. the computer slept with the page open; time past this
  // cap is not counted.
  const MAX_STRETCH_MS = 10000;
  const STATE_EVENTS = [
    [window, 'focus'],
    [window, 'blur'],
    [window, 'pageshow'],
    [window, 'pagehide'],
    [document, 'visibilitychange'],
  ];

  function hasFocusNow(eventType) {
    if (document.visibilityState !== 'visible') return false;
    if (eventType === 'blur' || eventType === 'pagehide') return false;
    if (eventType === 'focus') return true;
    return document.hasFocus();
  }

  let countedMs = 0;
  let nextMark = 0; // TIME_MARKS[nextMark] is the next mark to send
  let timer = null;
  // Starts at 0, the moment the visitor navigated here, so the wait while the page loads counts too.
  let lastCheck = 0;
  let counting = hasFocusNow();

  function checkTime(event) {
    const now = performance.now();
    if (counting) countedMs += Math.min(now - lastCheck, MAX_STRETCH_MS);
    lastCheck = now;

    while (nextMark < TIME_MARKS.length && countedMs >= TIME_MARKS[nextMark] * 1000) {
      window.gtag('event', 'time_on_page', { seconds_on_page: TIME_MARKS[nextMark] });
      nextMark++;
    }

    clearTimeout(timer);
    if (nextMark === TIME_MARKS.length) {
      counting = false;
      for (const [target, type] of STATE_EVENTS) target.removeEventListener(type, checkTime);
      return;
    }
    counting = hasFocusNow(event && event.type);
    if (counting) timer = setTimeout(checkTime, TIME_MARKS[nextMark] * 1000 - countedMs);
  }

  for (const [target, type] of STATE_EVENTS) target.addEventListener(type, checkTime);
  checkTime();
})();
