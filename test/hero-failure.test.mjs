import { afterEach, describe, expect, test, vi } from 'vitest';
import { HERO_MODEL_URL, HERO_SVG_URLS } from '@/components/gl/heroAssetUrls';
import { classifyAssetFailure } from '@/lib/analytics/asset-failure';
import { ASSET_FAILURE_CLASSES } from '@/lib/analytics/events';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/track', () => ({ track }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  track.mockClear();
});

async function capture(entries, url = HERO_MODEL_URL, note) {
  const { reportAssetFailed } = await import('@/lib/analytics/experience');
  vi.stubGlobal('performance', { getEntriesByType: () => entries });
  reportAssetFailed(url, note);
  reportAssetFailed(url, note);
  expect(track).toHaveBeenCalledTimes(1);
  return track.mock.calls[0][1];
}

test('an empty hero response retains the actual HTTP status and zero bytes', async () => {
  const name = 'https://www.id.life' + HERO_MODEL_URL;
  const result = await capture(
    [
      { name, responseStatus: 200, decodedBodySize: 0, transferSize: 300 },
      { name: HERO_SVG_URLS[0], decodedBodySize: 800 },
      { name: HERO_SVG_URLS[1], decodedBodySize: 0 },
    ],
    HERO_MODEL_URL,
    { stage: 'parse', name: 'RangeError', received: 0 },
  );
  expect(result).toEqual({
    kind: 'asset_failed',
    detail: HERO_MODEL_URL.split('/').pop(),
    model_timing_count: 1,
    model_http_status: 200,
    model_decoded_bytes: 0,
    model_transfer_bytes: 300,
    hero_svg_loaded: 1,
    failure_class: 'empty_body',
    loader_stage: 'parse',
    error_name: 'RangeError',
    model_received_bytes: 0,
  });
});

test('missing timing is distinct from a zero-byte response, and nothing is guessed from it', async () => {
  const result = await capture([]);
  expect(result.model_timing_count).toBe(0);
  expect(result.model_http_status).toBeUndefined();
  expect(result.model_decoded_bytes).toBeUndefined();
  expect(result.failure_class).toBe('unknown');
});

test('the status comes from the loader when the browser recorded no timing', async () => {
  const result = await capture([], HERO_MODEL_URL, { stage: 'fetch', name: 'Error', status: 503 });
  expect(result).toMatchObject({
    failure_class: 'http_error',
    loader_stage: 'fetch',
    loader_http_status: 503,
    model_timing_count: 0,
  });
});

test("no text of the error is reported: a message can quote an address or the answer's body", async () => {
  // What three.js and the browser throw for an error status, and for a block page sent in the model's place.
  for (const [name, message] of [
    ['Error', `fetch for "https://www.id.life${HERO_MODEL_URL}?token=abc" responded with 503: Service Unavailable`],
    ['SyntaxError', 'Unexpected token \'<\', "<!doctype html><title>Sign in, Jane"... is not valid JSON'],
  ]) {
    vi.resetModules();
    track.mockClear();
    // Even a caller that passes the message along: nothing of it may leave.
    const result = await capture([], HERO_MODEL_URL, { stage: 'parse', name, message, received: 59 });
    expect(result.error_name).toBe(name);
    expect(JSON.stringify(result)).not.toMatch(/token|Jane|doctype|responded|https?:/);
    expect(Object.keys(result)).not.toContain('error_message');
  }
  // A name that is not a plain class name is left out too.
  vi.resetModules();
  track.mockClear();
  expect((await capture([], HERO_MODEL_URL, { stage: 'fetch', name: 'Error: https://x/?a=1' })).error_name).toBeUndefined();
  const catalog = (await import('@/lib/analytics/events')).EVENTS.experience_error.params;
  expect(Object.keys(catalog)).not.toContain('error_message');
});

test('other asset errors keep their previous fields', async () => {
  expect(await capture([], '/svgs/logo-en.svg')).toEqual({ kind: 'asset_failed', detail: 'logo-en.svg' });
});

describe('hero fetch evidence', () => {
  async function fail({ online = true, csp, status = 0 } = {}) {
    const { reportAssetFailed } = await import('@/lib/analytics/experience');
    vi.useFakeTimers();
    const runtime = { heroCsp: csp };
    const page = Object.assign(new EventTarget(), { __idl: runtime });
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('window', page);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', { onLine: online });
    const timing = (initiatorType, duration, responseStatus) => ({
      name: HERO_MODEL_URL,
      initiatorType,
      duration,
      responseStatus,
    });
    vi.stubGlobal('performance', {
      getEntriesByType: () => [timing('link', 4), timing('fetch', 0, status)],
    });
    const note = { stage: 'fetch', name: 'TypeError' };
    reportAssetFailed(HERO_MODEL_URL, note);
    reportAssetFailed(HERO_MODEL_URL, note);
    return { runtime, page, doc };
  }

  test('an asynchronous enforcement signal is included once, with network state at failure time', async () => {
    const { runtime } = await fail();
    expect(track).not.toHaveBeenCalled();
    navigator.onLine = false;
    runtime.heroCsp = true;
    vi.advanceTimersByTime(50);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track.mock.calls[0][1]).toMatchObject({ failure_class: 'csp_blocked', browser_online: 1 });
  });

  test.each([false, true])('online=%s and zero-duration timing alone cannot identify a block', async (online) => {
    await fail({ online });
    vi.advanceTimersByTime(50);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track.mock.calls[0][1]).toMatchObject({
      browser_online: Number(online),
      failure_class: 'network_error',
      model_duration_ms: 0,
      model_initiator: 'fetch',
      model_timing_count: 2,
    });
  });

  test.each(['pagehide', 'visibilitychange'])('flushes once on %s even before the grace period ends', async (type) => {
    const { page, doc } = await fail();
    (type === 'pagehide' ? page : doc).dispatchEvent(new Event(type));
    expect(track).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(track).toHaveBeenCalledTimes(1);
  });

  test('a confirmed HTTP response takes priority over an earlier blocked preload', async () => {
    await fail({ csp: true, status: 503 });
    expect(track.mock.calls[0][1].failure_class).toBe('http_error');
  });
});

describe('why the hero model failed', () => {
  test.each([
    ['no content', { stage: 'fetch', name: 'Error', status: 204 }, undefined, 'empty_body'],
    ['reset content', { stage: 'fetch', name: 'Error', status: 205 }, undefined, 'empty_body'],
    ['partial content', { stage: 'fetch', name: 'Error' }, 206, 'partial_response'],
    ['an error status the loader saw', { stage: 'fetch', name: 'Error', status: 503 }, undefined, 'http_error'],
    [
      'an error status only the browser recorded',
      { stage: 'fetch', name: 'TypeError', message: 'Failed to fetch' },
      404,
      'http_error',
    ],
    [
      'a request that brought nothing',
      { stage: 'fetch', name: 'TypeError', message: 'Failed to fetch' },
      undefined,
      'network_error',
    ],
    [
      'a transfer that broke off, though the status was 200',
      { stage: 'fetch', name: 'TypeError', message: 'network error' },
      200,
      'network_error',
    ],
    ['a body without bytes', { stage: 'parse', name: 'RangeError', received: 0 }, 200, 'empty_body'],
    [
      'a body shorter than its header declares',
      { stage: 'parse', name: 'RangeError', received: 24013, declared: 47928 },
      200,
      'incomplete',
    ],
    [
      'a whole file that would not parse',
      { stage: 'parse', name: 'SyntaxError', received: 47928, declared: 47928 },
      200,
      'parse_error',
    ],
    ['bytes that are no binary glTF', { stage: 'parse', name: 'SyntaxError', received: 300 }, 200, 'parse_error'],
    ['a failure nobody described', { stage: 'fetch' }, undefined, 'unknown'],
    ['no note at all', null, 200, 'unknown'],
    ['no note, but an error status in the timing', null, 500, 'http_error'],
  ])('%s', (_, note, timingStatus, expected) => {
    expect(classifyAssetFailure(note, timingStatus)).toBe(expected);
    expect(ASSET_FAILURE_CLASSES).toContain(expected);
  });

  test('a short size alone never decides it', () => {
    // The same 24,013 bytes: a transfer that broke (the loader got an error) and a short file the server sent whole.
    expect(classifyAssetFailure({ stage: 'fetch', name: 'TypeError' }, 200)).toBe('network_error');
    expect(classifyAssetFailure({ stage: 'parse', received: 24013, declared: 47928 }, 200)).toBe('incomplete');
  });
});
