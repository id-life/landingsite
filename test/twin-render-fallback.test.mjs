import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ErrorBoundary } from 'react-error-boundary';
import { expect, test, vi } from 'vitest';
import { jotaiStore } from '@/atoms/store';
import GLBoundary from '@/components/gl/GLBoundary';
import { isTwinAvatarDrawn, whenTwinAvatarDrawn } from '@/components/twin/twinReady';
import { markTwinAvatarFailed, twinAvatarFailedAtom } from '@/components/twin/twinStage';
import { experienceModeAtom } from '@/hooks/useExperienceMode';
import { reportExperienceError } from '@/lib/analytics/experience';

vi.mock('react-error-boundary', () => ({ ErrorBoundary: vi.fn(() => null) }));
vi.mock('@/lib/analytics/experience', () => ({ reportExperienceError: vi.fn() }));
vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));

test('a failed Twin renderer releases the loader and selects the portrait without losing the main canvas', async () => {
  const wrapper = readFileSync('src/components/twin/TwinThreeWrapper.tsx', 'utf8');
  expect(wrapper).toContain('<GLBoundary canvas="twin" onError={markTwinAvatarFailed}>');
  renderToStaticMarkup(createElement(GLBoundary, { canvas: 'twin', onError: markTwinAvatarFailed }));
  const landing = whenTwinAvatarDrawn(Infinity);
  const jump = whenTwinAvatarDrawn(1100);
  const error = new Error('Error creating WebGL context.');
  ErrorBoundary.mock.calls[0][0].onError(error);

  expect(reportExperienceError).toHaveBeenCalledWith('webgl_render', 'twin', error);
  expect(jotaiStore.get(experienceModeAtom)).toBe('full');
  expect(jotaiStore.get(twinAvatarFailedAtom)).toBe(true);
  expect(isTwinAvatarDrawn()).toBe(false);
  await expect(Promise.all([landing, jump])).resolves.toEqual(['timeout', 'timeout']);
  const parts = readFileSync('src/app/(home)/_components/DesktopParts.tsx', 'utf8');
  expect(parts).toContain('<DeferredSettled group="twin" />');
});
