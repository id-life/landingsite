// The Presence map cards' files fetched ahead of the visitor (src/hooks/engagement/mapMedia.ts) and the queue that
// fetches them (src/lib/prefetch-queue.ts): every picture a card can show is in the plan, what a card shows as it opens
// comes before the photos further down its strip, the clips come last, and the queue runs two at a time, in order,
// with the card being opened moved to the front.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { MAP_BOOK_DOTS, MAP_SPONSOR_DOTS, WORLD_MAP_DOTS } from '@/constants/engagement';
import { cardOrder, cardPrefetchItems, FIRST_VIEW_PHOTOS, mapPrefetchStages } from '@/hooks/engagement/mapMedia';

// The stages joined in the order they are released.
const mapPrefetchPlan = (deck, { clip, firstViewOnly = false }) => {
  const s = mapPrefetchStages(deck, clip);
  return firstViewOnly ? s.first : [...s.first, ...s.rest, ...s.clips];
};
import {
  enqueuePrefetch,
  holdQueue,
  isPrefetched,
  openQueue,
  promotePrefetch,
  resetPrefetchQueue,
  setQueueForeground,
} from '@/lib/prefetch-queue';

const clip = (url) => url.replace('.webm', '.vp9a.webm');

function everyPicture() {
  const urls = [];
  for (const dot of WORLD_MAP_DOTS) {
    for (const img of [...(dot.imgs ?? []), ...(dot.secondImgs ?? [])]) urls.push(img.src);
    for (const s of dot.extraSponsor ?? []) urls.push(s.coverUrl);
  }
  for (const dot of MAP_BOOK_DOTS) if (dot.coverUrl) urls.push(dot.coverUrl);
  for (const dot of MAP_SPONSOR_DOTS) for (const d of dot.data) urls.push(d.coverUrl);
  return [...new Set(urls)];
}

function everyClip() {
  const urls = [];
  for (const dot of WORLD_MAP_DOTS) for (const s of dot.extraSponsor ?? []) urls.push(s.videoUrl);
  for (const dot of MAP_BOOK_DOTS) if (dot.videoUrl) urls.push(dot.videoUrl);
  for (const dot of MAP_SPONSOR_DOTS) for (const d of dot.data) urls.push(d.videoUrl);
  return [...new Set(urls.filter(Boolean))];
}

describe('map prefetch plan', () => {
  for (const deck of ['desktop', 'phone']) {
    test(`${deck}: every picture once, then every clip`, () => {
      const plan = mapPrefetchPlan(deck, { clip });
      const images = plan.filter((i) => i.kind === 'image').map((i) => i.url);
      const videos = plan.filter((i) => i.kind === 'video').map((i) => i.url);
      expect(new Set(images)).toEqual(new Set(everyPicture()));
      expect(images.length).toBe(new Set(images).size);
      expect(new Set(videos)).toEqual(new Set(everyClip().map(clip)));
      // Clips only after the last picture.
      const lastImage = plan.map((i) => i.kind).lastIndexOf('image');
      expect(plan.findIndex((i) => i.kind === 'video')).toBeGreaterThan(lastImage);
    });
  }

  test('what a card shows as it opens comes before any photo further down a strip', () => {
    const plan = mapPrefetchPlan('desktop', { clip: null }).map((i) => i.url);
    const firstViews = WORLD_MAP_DOTS.flatMap((d) => (d.imgs ?? []).slice(0, FIRST_VIEW_PHOTOS).map((i) => i.src));
    const further = WORLD_MAP_DOTS.flatMap((d) => (d.imgs ?? []).slice(FIRST_VIEW_PHOTOS).map((i) => i.src));
    expect(further.length).toBeGreaterThan(0);
    const lastFirst = Math.max(...firstViews.map((u) => plan.indexOf(u)));
    const firstFurther = Math.min(...further.filter((u) => !firstViews.includes(u)).map((u) => plan.indexOf(u)));
    expect(lastFirst).toBeLessThan(firstFurther);
  });

  test('no clips without a clip address; Save-Data keeps only the first view', () => {
    expect(mapPrefetchPlan('desktop', { clip: null }).some((i) => i.kind === 'video')).toBe(false);
    const saving = mapPrefetchPlan('phone', { clip, firstViewOnly: true });
    expect(saving.every((i) => i.kind === 'image')).toBe(true);
    const further = WORLD_MAP_DOTS.flatMap((d) => (d.imgs ?? []).slice(FIRST_VIEW_PHOTOS).map((i) => i.src));
    expect(
      saving.some(
        (i) =>
          further.includes(i.url) &&
          !WORLD_MAP_DOTS.some((d) => (d.imgs ?? []).slice(0, FIRST_VIEW_PHOTOS).some((x) => x.src === i.url)),
      ),
    ).toBe(false);
  });

  test('the phone deck follows its tour; every card is in both orders', () => {
    const phone = cardOrder('phone');
    const desktop = cardOrder('desktop');
    const total = WORLD_MAP_DOTS.length + MAP_BOOK_DOTS.length + MAP_SPONSOR_DOTS.length;
    expect(phone).toHaveLength(total);
    expect(desktop).toHaveLength(total);
    expect(phone[0]).toEqual({ type: 'meeting', index: 6 });
  });

  test("one card's items: first view, then the rest of its strip, then its clips", () => {
    const berkeley = WORLD_MAP_DOTS.findIndex((d) => (d.imgs ?? []).length > FIRST_VIEW_PHOTOS);
    const list = cardPrefetchItems({ type: 'meeting', index: berkeley }, clip);
    const photos = WORLD_MAP_DOTS[berkeley].imgs.map((i) => i.src);
    expect(list.slice(0, photos.length).map((i) => i.url)).toEqual(expect.arrayContaining(photos.slice(0, FIRST_VIEW_PHOTOS)));
    expect(list.map((i) => i.url)).toEqual(expect.arrayContaining(photos));
  });
});

describe('prefetch queue', () => {
  let started;
  beforeEach(() => {
    resetPrefetchQueue();
    started = [];
    globalThis.window = globalThis;
    // An image whose decode resolves when the test says so.
    globalThis.Image = class {
      constructor() {
        this.done = null;
      }
      set src(url) {
        this._src = url;
        started.push(url);
      }
      get src() {
        return this._src;
      }
      decode() {
        return new Promise((resolve) => (this.done = resolve)).then(() => {});
      }
    };
  });
  afterEach(() => {
    resetPrefetchQueue();
    delete globalThis.Image;
  });

  const img = (url) => ({ url, kind: 'image' });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  test('nothing starts until the queue opens; then two at a time, in order', async () => {
    enqueuePrefetch(['a', 'b', 'c', 'd'].map(img));
    expect(started).toEqual([]);
    openQueue();
    expect(started).toEqual(['a', 'b']);
  });

  test('a promoted file jumps the queue; a finished one frees its slot', async () => {
    const images = [];
    const Base = globalThis.Image;
    globalThis.Image = class extends Base {
      constructor() {
        super();
        images.push(this);
      }
    };
    enqueuePrefetch(['a', 'b', 'c', 'd'].map(img));
    openQueue();
    promotePrefetch([img('d')]);
    images[0].done();
    await flush();
    expect(isPrefetched('a')).toBe(true);
    expect(started).toEqual(['a', 'b', 'd']);
  });

  test('a clip starts only on a free link, and nothing starts beside it', async () => {
    const images = [];
    const Base = globalThis.Image;
    globalThis.Image = class extends Base {
      constructor() {
        super();
        images.push(this);
      }
    };
    const links = [];
    globalThis.document = {
      createElement: () => {
        const link = { relList: { supports: () => true } };
        links.push(link);
        return link;
      },
      head: { appendChild: () => {} },
    };
    try {
      enqueuePrefetch([img('a'), { url: 'v1', kind: 'video' }, img('b')]);
      openQueue();
      // 'a' runs; the clip waits for it, and 'b' waits behind the clip.
      expect(started).toEqual(['a']);
      images[0].done();
      await flush();
      const clip = links.find((l) => l.href === 'v1');
      expect(clip).toBeTruthy();
      expect(started).toEqual(['a']);
      clip.onload();
      expect(started).toEqual(['a', 'b']);
    } finally {
      delete globalThis.document;
    }
  });

  test('in the foreground six load at once', () => {
    enqueuePrefetch(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(img));
    openQueue();
    expect(started).toHaveLength(2);
    setQueueForeground(true);
    expect(started).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  test('a hold starts nothing new until it ends', async () => {
    holdQueue(30);
    enqueuePrefetch([img('a')]);
    openQueue();
    expect(started).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 45));
    expect(started).toEqual(['a']);
  });

  test('going to the foreground ends a hold, and nothing is held there', () => {
    // A slow link's hold for another section's sake (10 s), then the visitor turns to where the files are needed.
    holdQueue(10_000);
    enqueuePrefetch(['a', 'b', 'c'].map(img));
    openQueue();
    expect(started).toEqual([]);
    setQueueForeground(true);
    expect(started).toEqual(['a', 'b', 'c']);
    holdQueue(10_000);
    enqueuePrefetch([img('d')]);
    expect(started).toEqual(['a', 'b', 'c', 'd']);
  });

  test('an address is fetched once', () => {
    enqueuePrefetch([img('a'), img('a')]);
    promotePrefetch([img('a')]);
    openQueue();
    expect(started).toEqual(['a']);
  });
});
