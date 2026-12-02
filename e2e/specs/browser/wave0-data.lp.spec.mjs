// DATA-02 on its own terms: Microsoft Clarity is retired, so a cold visit contacts no Microsoft host and leaves no
// Microsoft cookie (laptop and phone, analytics build). The general "nothing before a consent choice" targets are
// DATA-01's (region-scoped Consent Mode, wave 1): GA4 and Sentry still load before a choice until then.
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP } from '../../lib/site.mjs';

const MICROSOFT_HOSTS = /(^|\.)clarity\.ms$|(^|\.)bing\.com$/;
// The cookies Clarity and Bing set (the plan's DATA-02 acceptance list).
const MICROSOFT_COOKIES = new Set(['CLID', 'MUID', 'SRM_B', 'MR', 'SM', 'ANONCHK', '_clck', '_clsk']);
const host = (u) => { try { return new URL(u).host; } catch { return ''; } };

test.describe('wave 0: Clarity is retired', () => {
  for (const path of ['/', '/portfolio', '/podcast']) {
    test(`[DATA] a cold visit to ${path} contacts no Microsoft host and sets no Microsoft cookie`, { tag: '@target', annotation: [...finding('DATA-02: Clarity asserted consent to Microsoft and set CLID/MUID/_clck cookies with no consent step'), ...plan('DATA-02')] }, async ({ visit }) => {
      test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
      const v = await visit(path);
      const hosts = [...new Set(v.requests.map((r) => host(r.url)).filter((h) => MICROSOFT_HOSTS.test(h)))];
      const cookies = v.cookies.filter((c) => MICROSOFT_COOKIES.has(c.name)).map((c) => `${c.name}@${c.domain}`);
      expect({ hosts, cookies }, measured(`Microsoft hosts: ${hosts.join(', ') || 'none'}; Microsoft cookies: ${cookies.join(', ') || 'none'}`, 'none and none')).toEqual({ hosts: [], cookies: [] });
    });
  }
});
