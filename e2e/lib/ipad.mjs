/**
 * An iPad reports what a real iPad reports (the lead, 2026-11-18). iPadOS Safari asks for desktop sites by default and
 * sends a Mac user agent ("Macintosh; Intel Mac OS X 10_15_7"); a page tells it from a Mac by navigator.maxTouchPoints,
 * which WebKit fixes at 5 on iOS and iPadOS and 0 elsewhere: WebKit, Source/WebCore/page/Navigator.cpp,
 * Navigator::maxTouchPoints(), "#if ENABLE(IOS_TOUCH_EVENTS) && !PLATFORM(MACCATALYST) ... return 5; #else return 0"
 * (https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Navigator.cpp, read 2026-11-18). The site reads it
 * the same way (useSupportsWebm: /Macintosh/ and maxTouchPoints > 1 is iPadOS).
 * Chromium's touch emulation reports 1 (measured 2026-11-18 on the tablet-upright and tablet-side profiles), so the
 * suite's iPad profiles were taken for a Mac and the iPadOS paths (the stills of the Twin and the Presence card clips)
 * were never exercised. Playwright's WebKit (webkit-ipad, webkit-iphone) reports 0 natively (measured the same day: its
 * macOS build has no IOS_TOUCH_EVENTS); its device descriptors send an "iPad; CPU OS" or "iPhone" agent, which the site
 * reads as iOS from the agent alone, so those projects need nothing.
 * The rule: a Mac user agent in a context with touch (Chromium's emulation reports at least 1 point) is an iPad in
 * desktop mode, and reports 5. A desktop profile (no touch, 0 points) is left alone.
 */
export const IPAD_TOUCH_POINTS = () => {
  try {
    if (!/Macintosh/.test(navigator.userAgent) || !(navigator.maxTouchPoints > 0)) return;
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { configurable: true, get: () => 5 });
  } catch { /* left as it is */ }
};
