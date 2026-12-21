// The load stage the head script's load_abandon beacon reads: a 3D page is shown only once its loader has left the
// screen (loader_exit), not when the hero's resources are ready (experience_ready), so a visitor who leaves in between
// still counts as one who left before the page showed. The analytics boot opens its gate from resources ready on.
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/motion/gpuTier', () => ({ detectGpuTier: () => 'high', gpuReportTags: () => ({}) }));

function stubWindow() {
  const win = {
    __idl: { stage: 'assets', experience: true },
    matchMedia: () => ({ matches: false }),
    dispatchEvent: vi.fn(),
    __idlWebGL: true,
  };
  vi.stubGlobal('window', win);
  return win;
}

describe('load stage around the loader', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  test('experience_ready moves the stage to exit, loader_exit to ready', async () => {
    const win = stubWindow();
    const { reportExperienceReady, reportLoaderExit } = await import('../src/lib/analytics/experience');
    const { resourcesReady } = await import('../src/lib/analytics/stage');
    expect(resourcesReady()).toBe(false);
    reportExperienceReady({ failOpen: false, mountedAt: 0 });
    expect(win.__idl.stage).toBe('exit');
    expect(resourcesReady()).toBe(true);
    reportLoaderExit({ failOpen: false });
    expect(win.__idl.stage).toBe('ready');
  });

  test('a fail-open shows the page at once: ready and exit in the same moment', async () => {
    const win = stubWindow();
    const { reportExperienceReady, reportLoaderExit } = await import('../src/lib/analytics/experience');
    reportExperienceReady({ failOpen: true, mountedAt: 0 });
    reportLoaderExit({ failOpen: true });
    expect(win.__idl.stage).toBe('ready');
  });

  test('stages never move back', async () => {
    const win = stubWindow();
    win.__idl.stage = 'ready';
    const { advanceStage } = await import('../src/lib/analytics/stage');
    advanceStage('exit');
    expect(win.__idl.stage).toBe('ready');
  });
});
