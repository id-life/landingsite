'use client';

/**
 * next/image loader used when NEXT_PUBLIC_IMAGE_OPTIMIZER=cdn (next.config.mjs, PERF-01): resizing by a service other
 * than Vercel Image Optimization, which is metered. CMS covers (cdn.id.life, resources.id.life) go through
 * NEXT_PUBLIC_COVER_LOADER_TEMPLATE, a URL with {src} (URL-encoded source), {path} (its path, unencoded), {width} and
 * {quality}. Every other image (and every image when no template is set) is served as stored.
 *
 * id-platform writes WebP copies next to each uploaded cover (<key>.w384.webp, .w828.webp, .w1440.webp), so for those:
 *   NEXT_PUBLIC_COVER_LOADER_TEMPLATE=https://cdn.id.life{path}.w{width}.webp
 *   NEXT_PUBLIC_COVER_LOADER_WIDTHS=384,828,1440          the widths that exist: a request is rounded up to one of them
 *   NEXT_PUBLIC_COVER_LOADER_PREFIX=/id-platform-io/node_cover/   only paths under it have copies
 * A cover whose copy is missing (uploaded before the copies were written, or animated) falls back to the stored file
 * in CoverImage.
 */
const CMS_HOSTS = new Set(['cdn.id.life', 'resources.id.life']);

export type CoverLoaderOptions = { widths?: number[]; prefix?: string };

/** The smallest available width that covers the request, or the largest there is. */
function availableWidth(width: number, widths: number[] | undefined): number {
  if (!widths?.length) return width;
  const sorted = [...widths].sort((a, b) => a - b);
  return sorted.find((w) => w >= width) ?? sorted[sorted.length - 1];
}

export function coverUrl(
  template: string,
  src: string,
  width: number,
  quality?: number,
  { widths, prefix }: CoverLoaderOptions = {},
): string | null {
  if (!template) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !CMS_HOSTS.has(url.hostname)) return null;
  if (prefix && !url.pathname.startsWith(prefix)) return null;
  return template
    .replace('{src}', encodeURIComponent(src))
    .replace('{path}', url.pathname)
    .replace('{width}', String(availableWidth(width, widths)))
    .replace('{quality}', String(quality ?? 75));
}

const WIDTHS = (process.env.NEXT_PUBLIC_COVER_LOADER_WIDTHS ?? '')
  .split(',')
  .map(Number)
  .filter((width) => Number.isFinite(width) && width > 0);

export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }) {
  return (
    coverUrl(process.env.NEXT_PUBLIC_COVER_LOADER_TEMPLATE ?? '', src, width, quality, {
      widths: WIDTHS,
      prefix: process.env.NEXT_PUBLIC_COVER_LOADER_PREFIX ?? '',
    }) ?? src
  );
}
