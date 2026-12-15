// The playlist's waveform (src/components/audio/waveform.ts): one download and one decode per track and page visit.
// The playlist mounts only while open (PERF-07), so a close used to abort the download and every open started it again.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadWaveform, peaksOf } from '@/components/audio/waveform';

const f32 = (values) => [...Float32Array.from(values)];

/** fetch answering with a body the test releases; AudioContext decoding into a buffer of `channels` x `length`. */
function stubAudio({ channels = 2, length = 16000, seconds = 2, ok = true } = {}) {
  const pending = [];
  const fetch = vi.fn(
    () =>
      new Promise((resolve) => {
        pending.push(() => resolve({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(8) }));
      }),
  );
  const contexts = [];
  class FakeAudioContext {
    constructor(options) {
      this.options = options;
      this.closed = false;
      contexts.push(this);
    }
    async decodeAudioData() {
      const data = Array.from({ length: channels }, (_, c) =>
        Float32Array.from({ length }, (_, i) => (i === length - 1 ? -(c + 1) / 4 : Math.sin(i) / 8)),
      );
      return { numberOfChannels: channels, duration: seconds, getChannelData: (c) => data[c] };
    }
    async close() {
      this.closed = true;
    }
  }
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return { fetch, contexts, release: () => pending.splice(0).forEach((go) => go()) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('peaks', () => {
  test('the loudest sample of each stretch, with its sign (as WaveSurfer exports them)', () => {
    const channel = Float32Array.from([0.1, -0.5, 0.3, 0.2, -0.1, 0.05, 0.9, -0.95]);
    expect([...peaksOf(channel, 4)]).toEqual(f32([-0.5, 0.3, -0.1, -0.95]));
  });
  test('a track shorter than the points gives one point per sample', () => {
    expect([...peaksOf(Float32Array.from([0.2, -0.4, 0.1]), 8)]).toEqual(f32([0.2, -0.4, 0.1]));
  });
  test('stretches that do not divide evenly still cover every sample', () => {
    const channel = Float32Array.from([0, 0, 0, 0, 0, 0, 0.7]);
    expect([...peaksOf(channel, 3)]).toEqual(f32([0, 0, 0.7]));
  });
});

describe('one download and one decode per track', () => {
  test('opening again while the download runs reuses it: one request, one decode, the same waveform', async () => {
    const audio = stubAudio();
    const first = loadWaveform('https://cdn.example/a.mp3');
    // The playlist closes (the row unmounts) and opens again before the download ends.
    const second = loadWaveform('https://cdn.example/a.mp3');
    expect(second).toBe(first);
    audio.release();
    const waveform = await second;
    expect(audio.fetch).toHaveBeenCalledTimes(1);
    expect(audio.contexts).toHaveLength(1);
    expect(await loadWaveform('https://cdn.example/a.mp3')).toBe(waveform);
    expect(audio.fetch).toHaveBeenCalledTimes(1);
  });

  test('the download carries no abort signal: closing the playlist cannot stop it', async () => {
    const audio = stubAudio();
    const pending = loadWaveform('https://cdn.example/b.mp3');
    expect(audio.fetch.mock.calls[0][0]).toBe('https://cdn.example/b.mp3');
    expect(audio.fetch.mock.calls[0][1]?.signal).toBeUndefined();
    audio.release();
    await pending;
  });

  test('decoded at 8 kHz, the context closed; only the peaks and the duration are kept', async () => {
    const audio = stubAudio({ channels: 2, length: 16000, seconds: 2 });
    const pending = loadWaveform('https://cdn.example/c.mp3');
    audio.release();
    const waveform = await pending;
    expect(audio.contexts[0].options).toEqual({ sampleRate: 8000 });
    expect(audio.contexts[0].closed).toBe(true);
    expect(Object.keys(waveform).sort()).toEqual(['duration', 'peaks']);
    expect(waveform.duration).toBe(2);
    expect(waveform.peaks).toHaveLength(2);
    for (const channel of waveform.peaks) {
      expect(channel).toBeInstanceOf(Float32Array);
      expect(channel).toHaveLength(8000);
    }
    // The last stretch holds each channel's loudest sample.
    expect(waveform.peaks[0][7999]).toBe(Math.fround(-0.25));
    expect(waveform.peaks[1][7999]).toBe(Math.fround(-0.5));
  });

  test('a mono track gives one channel; a track with more than two keeps the first two', async () => {
    const mono = stubAudio({ channels: 1 });
    const one = loadWaveform('https://cdn.example/mono.mp3');
    mono.release();
    expect((await one).peaks).toHaveLength(1);
    const many = stubAudio({ channels: 6 });
    const six = loadWaveform('https://cdn.example/surround.mp3');
    many.release();
    expect((await six).peaks).toHaveLength(2);
  });

  test('a failed download is forgotten: the next open tries again', async () => {
    const failing = stubAudio({ ok: false });
    const first = loadWaveform('https://cdn.example/d.mp3');
    failing.release();
    await expect(first).rejects.toThrow(/404/);
    const working = stubAudio();
    const second = loadWaveform('https://cdn.example/d.mp3');
    expect(second).not.toBe(first);
    working.release();
    await expect(second).resolves.toHaveProperty('duration', 2);
    expect(working.fetch).toHaveBeenCalledTimes(1);
  });

  test('each track has its own download', async () => {
    const audio = stubAudio();
    const a = loadWaveform('https://cdn.example/e.mp3');
    const b = loadWaveform('https://cdn.example/f.mp3');
    expect(b).not.toBe(a);
    audio.release();
    await Promise.all([a, b]);
    expect(audio.fetch).toHaveBeenCalledTimes(2);
  });
});
