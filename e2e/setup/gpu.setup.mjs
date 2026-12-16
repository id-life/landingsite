// Browser projects depend on this. The site is a WebGL experience, so every browser run first proves what renders it.
//   - Audit Mac (default profile): hardware ANGLE on Metal. A software rasteriser (SwiftShader) would measure a site no
//     visitor sees, so it fails loudly unless the renderer is the GPU.
//   - CI profile (IDLIFE_PROFILE=ci, a runner without a GPU): the smoke check. A WebGL context must exist (SwiftShader
//     through --use-angle=swiftshader), or every experience test would silently run the no-WebGL fallback path.
// No network: it runs on about:blank.
import { test, expect } from '@playwright/test';
import { CI_PROFILE } from '../lib/site.mjs';

const RENDERER = () => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  if (!gl) return { renderer: 'NO WEBGL', vendor: '', version: '' };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    version: gl.getParameter(gl.VERSION),
  };
};

test('WebGL renderer is hardware (ANGLE + Metal)', async ({ page }) => {
  test.skip(CI_PROFILE, 'CI profile: the runner has no GPU; the WebGL smoke check below runs instead');
  await page.goto('about:blank');
  const info = await page.evaluate(RENDERER);
  test.info().annotations.push({ type: 'webgl', description: `${info.vendor} | ${info.renderer}` });
  expect(info.renderer, `WebGL renderer must be hardware; got "${info.renderer}". Run on the Mac mini with channel chrome and --use-angle=metal.`).toMatch(/ANGLE/);
  expect(info.renderer).toMatch(/Metal/);
  expect(info.renderer).not.toMatch(/SwiftShader|llvmpipe|Software/i);
});

test('WebGL context exists (CI smoke check: SwiftShader on a runner without a GPU)', async ({ page }) => {
  test.skip(!CI_PROFILE, 'the audit Mac proves hardware WebGL above');
  await page.goto('about:blank');
  const info = await page.evaluate(RENDERER);
  test.info().annotations.push({ type: 'webgl', description: `${info.vendor} | ${info.renderer} | ${info.version}` });
  expect(info.renderer, 'a WebGL context must exist, or the experience tests would run the no-WebGL path; launch Chromium with --use-angle=swiftshader --enable-unsafe-swiftshader').not.toBe('NO WEBGL');
  expect(info.version).toMatch(/WebGL/);
});
