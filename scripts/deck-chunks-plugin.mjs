// The laptop deck's code, as files: written by the client build so the experience's HTML can ask for them while the
// page's own scripts download (src/components/gl/HeroPreloads.tsx), instead of after React has started and HomeEntry
// has run. The four imports carry these webpackChunkName comments (HomeEntry.tsx, desktop-parts.tsx,
// lower-sections.tsx); a chunk group holds every file its import loads, the vendor chunks split out of it included.
// Files any page already loads (initial chunks) are left out. Written to .next/deck-chunks.json; a build without it
// (Turbopack, `next dev`) simply has no such preloads.
import fs from 'node:fs';
import path from 'node:path';

/** In the order the first screen needs them: the canvas (three.js), the deck, its parts, the lower sections. */
export const DECK_CHUNK_NAMES = ['deck-canvas', 'deck-home', 'deck-desktop-parts', 'deck-lower'];
export const DECK_CHUNKS_FILE = 'deck-chunks.json';

export class DeckChunksPlugin {
  apply(compiler) {
    compiler.hooks.afterEmit.tap('DeckChunksPlugin', (compilation) => {
      const publicPath = String(compiler.options.output.publicPath ?? '/_next/');
      const files = [];
      const missing = [];
      for (const name of DECK_CHUNK_NAMES) {
        const group = compilation.namedChunkGroups.get(name);
        if (!group) {
          missing.push(name);
          continue;
        }
        for (const chunk of group.chunks) {
          if (chunk.canBeInitial()) continue;
          for (const file of chunk.files) {
            const url = publicPath + file;
            if (file.endsWith('.js') && !files.includes(url)) files.push(url);
          }
        }
      }
      if (missing.length) throw new Error(`DeckChunksPlugin: no chunk group named ${missing.join(', ')}`);
      fs.writeFileSync(path.join(compiler.options.output.path, DECK_CHUNKS_FILE), JSON.stringify({ files }));
    });
  }
}
