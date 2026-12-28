import { afterEach, expect, test, vi } from 'vitest';
import { useLoader } from '@react-three/fiber';
import { heroTimedOutAtom } from '@/atoms/loading';
import { jotaiStore } from '@/atoms/store';
import { HERO_CN_SVG_URLS, HERO_SVG_URLS } from '@/components/gl/heroAssetUrls';
import { heroLoadingManager, preloadHeroAssets, usePhoneSvg } from '@/components/gl/heroAssets';
import { shouldSkipIntro } from '@/components/gl/model/vision/intro';
import { experienceModeAtom, heroSceneFailedAtom, setContextLost } from '@/hooks/useExperienceMode';
import { reportAssetFailed } from '@/lib/analytics/experience';

vi.mock('@react-three/fiber', () => ({ useLoader: Object.assign(vi.fn(), { preload: vi.fn() }) }));
vi.mock('@/lib/analytics/experience', () => ({ reportAssetFailed: vi.fn() }));
vi.mock('@/motion/preference', () => ({ isReducedMotion: () => false }));

afterEach(() => {
  jotaiStore.set(heroTimedOutAtom, false);
  jotaiStore.set(heroSceneFailedAtom, false);
  setContextLost('vision', false);
  vi.clearAllMocks();
});

test('a late hero can finish loading behind its still and resume at rest', () => {
  expect(shouldSkipIntro()).toBe(false);
  jotaiStore.set(heroTimedOutAtom, true);
  expect(jotaiStore.get(experienceModeAtom)).toBe('poster');
  // HeroAssetsGate polls until the model arrives unless the scene failed for good.
  expect(jotaiStore.get(heroSceneFailedAtom)).toBe(false);
  expect(shouldSkipIntro()).toBe(true);
  jotaiStore.set(heroTimedOutAtom, false);
  expect(jotaiStore.get(experienceModeAtom)).toBe('full');
  expect(shouldSkipIntro()).toBe(false);
});

test('a late first frame cannot dismiss a lost-context poster', () => {
  jotaiStore.set(heroTimedOutAtom, true);
  setContextLost('vision', true);
  jotaiStore.set(heroTimedOutAtom, false);
  expect(jotaiStore.get(experienceModeAtom)).toBe('poster');
  setContextLost('vision', false);
  expect(jotaiStore.get(experienceModeAtom)).toBe('full');
});

test.each(HERO_SVG_URLS)('a phone preload error for %s is handled even before the loader mounts', (url) => {
  preloadHeroAssets('phone');
  const [Loader] = useLoader.preload.mock.calls.find(([, file]) => file === url);
  usePhoneSvg(url);
  expect(useLoader).toHaveBeenCalledWith(Loader, url);
  const loader = new Loader();
  expect(loader.manager).toBe(heroLoadingManager);
  jotaiStore.set(heroTimedOutAtom, true);
  loader.manager.itemError(url);
  expect(reportAssetFailed).toHaveBeenCalledWith(url, null);
  expect(jotaiStore.get(heroTimedOutAtom)).toBe(false);
  expect(jotaiStore.get(heroSceneFailedAtom)).toBe(true);
  expect(jotaiStore.get(experienceModeAtom)).toBe('poster');
});

test.each(HERO_CN_SVG_URLS)('an optional language swap for %s stays off the hero manager', (url) => {
  usePhoneSvg(url);
  const [Loader] = useLoader.mock.calls[0];
  expect(new Loader().manager).not.toBe(heroLoadingManager);
});
