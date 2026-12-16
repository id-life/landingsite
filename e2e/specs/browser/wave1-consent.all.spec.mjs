// The consent panel (DATA-01) must not sit on anything the visitor needs while it waits for an answer (analytics build,
// opt-in region forced with the non-production override cookie idl_region=DE). Four viewports: phone 390x844, tablet
// 820x1180 and 1180x820, laptop 1440x900; four sections: /, /portfolio, /insights, /connect.
// A guard: the defect shipped once (w1-data 4e0653b, measured 2026-11-15: the Reject button sat on the phone's START
// pill) and 3be6cc3 fixed it; this keeps it fixed. Accept and Reject must also read as equals (same size and style,
// no nudge towards Accept) and be at least 44 px tall.
import { everyVisitorOnly, regionalOnly } from '../../lib/analytics-mode.mjs';
import { test, expect } from '../../lib/fixtures.mjs';
import { finding, measured, plan } from '../../lib/annotate.mjs';
import { ACCEPT, CONSENT_COVER_PROBE, REJECT } from '../../lib/consent.mjs';
import { waitExperienceReady, waitVisuallySettled } from '../../lib/experience.mjs';
import { ANALYTICS_BUILD, ANALYTICS_SKIP, SITE } from '../../lib/site.mjs';

const VIEWPORTS = [
  { w: 390, h: 844, project: 'phone' },
  { w: 820, h: 1180, project: 'tablet-upright' },
  { w: 1180, h: 820, project: 'tablet-side' },
  { w: 1440, h: 900, project: 'laptop' },
];

test.describe('consent panel covers nothing interactive (analytics build)', () => {
  for (const vp of VIEWPORTS) {
    for (const path of ['/', '/portfolio', '/insights', '/connect']) {
      test(`[DATA] at ${vp.w}x${vp.h} on ${path} the open consent panel covers no control, and Accept and Reject are equal and at least 44 px tall`, { tag: '@guard', annotation: [...finding('DATA-01: the consent bar covered the phone START pill on w1-data 4e0653b'), ...plan('DATA-01')] }, async ({ page, context, request }, info) => {
        test.skip(!ANALYTICS_BUILD, ANALYTICS_SKIP);
        await regionalOnly(request);
        test.skip(info.project.name !== vp.project, `${vp.project} project`);
        if (page.viewportSize().width !== vp.w) await page.setViewportSize({ width: vp.w, height: vp.h });
        await context.addCookies([{ name: 'idl_region', value: 'DE', url: SITE }]);
        await page.goto(`${SITE}${path}`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: REJECT }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 30_000 });
        await waitExperienceReady(page);
        // Judge the settled screen (no finite animation running, positions stable), not a moment mid-transition.
        await waitVisuallySettled(page, { stableMs: 800, maxMs: 12_000 });
        const r = await page.evaluate(CONSENT_COVER_PROBE, { accept: ACCEPT.source, reject: REJECT.source });
        const checked = Object.fromEntries(Object.entries(r.controls).map(([g, l]) => [g, l.length]));
        const covered = Object.entries(r.controls).flatMap(([g, l]) => l.filter((c) => c.onPanel).map((c) => `${g}:${c.label} -> ${c.hit}`));
        const [a, b] = r.buttons;
        const style = (x) => x && { w: x.w, h: x.h, font: x.font, border: x.border, bg: x.bg, color: x.color, radius: x.radius };
        const equal = Boolean(a && b) && JSON.stringify(style(a)) === JSON.stringify(style(b));
        const tall = r.buttons.length >= 2 && r.buttons.every((x) => x.h >= 44);
        const found = (checked.header ?? 0) + (checked.player ?? 0) > 0;
        const ok = Boolean(r.panel) && found && covered.length === 0 && equal && tall;
        expect(ok, measured(`panel ${JSON.stringify(r.panel)}; controls checked ${JSON.stringify(checked)}; under the panel: ${covered.join('; ') || 'none'}; buttons ${r.buttons.map((x) => `${x.label} ${x.w}x${x.h} ${x.bg} ${x.border}`).join(' | ')}`, 'a panel; no control under it; Accept and Reject identical in size and style, each >= 44 px tall')).toBe(true);
      });
    }
  }
});
