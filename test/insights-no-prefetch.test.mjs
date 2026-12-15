// PERF: no link in the Insights rows prefetches its page. The original pushed /news and /podcast (or opened them in a
// new tab) only when clicked; prefetching them from a section the visitor may only pass through cost seven requests,
// about 56 kB, and the show logos the /podcast payload preloads.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const dir = new URL('../src/app/insights/_components/', import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith('.tsx'));
const links = files.flatMap((name) =>
  [...readFileSync(new URL(name, dir), 'utf8').matchAll(/<Link\b[^>]*>/g)].map((match) => [name, match[0]]),
);

describe('Insights links', () => {
  test('the rows have next/link links (VIEW ALL, the episode cards)', () => {
    expect(links.length).toBeGreaterThanOrEqual(2);
  });

  test.each(links)('%s: %s does not prefetch', (_, tag) => {
    expect(tag).toContain('prefetch={false}');
  });
});
