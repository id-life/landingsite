import { describe, expect, test } from 'vitest';
import { fitHeroScale, fitPhoneHeroScale, HERO_CAMERA, PHONE_LOGO } from '@/components/gl/model/vision/heroFit';
import { phoneLayoutUnitPx } from '@/styles/device-classes';

const ink = { width: 277, height: 58 };

describe('Mission on a phone layout', () => {
  test.each([
    [674, 505],
    [768, 480],
    [640, 479],
    [640, 360],
    [844, 390],
    [430, 530],
    [1024, 1024],
  ])('%d x %d leaves both taglines, the carousel and START separate', (width, height) => {
    const scale = fitPhoneHeroScale(width, height, ink);
    const unit = phoneLayoutUnitPx(width, height);
    const short = height < 480;
    // Project the lower edge of the taller lockup at z=0 and the SVG poster with its own viewBox fit.
    const frustum = 2 * HERO_CAMERA.z * Math.tan((HERO_CAMERA.fov * Math.PI) / 360);
    const scene = height / 2 + (height * scale * (2.6 + 35 * 0.01 * 0.5)) / frustum;
    const poster = height / 2 + (1288.5 + 22.9 - 1082) * Math.min(width / 1000, height / 2164);
    const carouselBottom = short
      ? height * 0.838 - unit / 4
      : Math.min(height * 0.6 + 120 * (unit / 16), height - 104 * (unit / 16)) + 20 * (unit / 16);
    const startTop = height - ((short ? 2 : 28) + 40) * (unit / 16);
    expect(scale).toBeGreaterThan(0);
    expect(Math.max(scene, poster)).toBeLessThanOrEqual(carouselBottom - 2.5 * unit - 12);
    expect(carouselBottom).toBeLessThanOrEqual(startTop - 12);
  });

  test.each([
    [390, 844],
    [360, 740],
    [768, 1024],
    [820, 1180],
  ])('%d x %d keeps the original width fit when it clears the controls', (width, height) => {
    expect(fitPhoneHeroScale(width, height, ink)).toBe(
      fitHeroScale(width / height, ink.width * PHONE_LOGO.scale, ink.height * PHONE_LOGO.scale),
    );
  });
});
