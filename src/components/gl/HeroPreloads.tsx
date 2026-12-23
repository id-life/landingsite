import fs from 'node:fs';
import path from 'node:path';
import { DESKTOP_TREE_QUERY } from '@/styles/device-classes';
import { HERO_MODEL_URL, HERO_SVG_URLS } from './heroAssetUrls';

/**
 * The WebGL capability probe (ENG-02) and the model preload it gates, as one inline script that runs while the HTML
 * is parsed. It creates a throwaway context (webgl2, then webgl), gives it back at once, and records the answer in
 * window.__idlWebGL for probeWebGL(), with what the GPU tier needs (window.__idlGpu: WebGL2, float render targets, the
 * renderer string; src/motion/gpuTier.ts); only a browser that can draw the hero is told to preload its model, so a visitor
 * without WebGL downloads no model at all. A constant built from code, never from data.
 */
const probeAndPreload = `(function(){var ok=false;try{var c=document.createElement('canvas');var g=c.getContext('webgl2')||c.getContext('webgl');ok=!!g;if(g){var v=typeof WebGL2RenderingContext!=='undefined'&&g instanceof WebGL2RenderingContext;var d=g.getExtension('WEBGL_debug_renderer_info');window.__idlGpu={gl2:v,renderer:String(g.getParameter(d?d.UNMASKED_RENDERER_WEBGL:g.RENDERER)||''),float:v?!!(g.getExtension('EXT_color_buffer_float')||g.getExtension('EXT_color_buffer_half_float')):!!(g.getExtension('OES_texture_half_float')&&g.getExtension('EXT_color_buffer_half_float'))};var x=g.getExtension('WEBGL_lose_context');if(x)x.loseContext();}}catch(e){}window.__idlWebGL=ok;document.documentElement.setAttribute('data-webgl',ok?'1':'0');if(!ok)return;var l=document.createElement('link');l.rel='preload';l.as='fetch';l.href=${JSON.stringify(HERO_MODEL_URL)};l.crossOrigin='anonymous';l.setAttribute('fetchpriority','high');document.head.appendChild(l);})();`;

/**
 * The laptop deck's code (three.js, the deck, its own parts, the lower sections), as the client build listed it
 * (scripts/deck-chunks-plugin.mjs). Empty where there is no list (a development server) or it is not a list of the
 * build's own chunk URLs.
 */
function deckChunkUrls(): string[] {
  try {
    const data: unknown = JSON.parse(fs.readFileSync(path.join(process.cwd(), '.next', 'deck-chunks.json'), 'utf8'));
    const files = (data as { files?: unknown }).files;
    if (!Array.isArray(files)) return [];
    return files.every((file) => typeof file === 'string' && /^\/_next\/static\/chunks\/[\w.\-/]+\.js$/.test(file))
      ? (files as string[])
      : [];
  } catch {
    return [];
  }
}

/*
 * On a screen that shows the laptop deck, its code is preloaded from the HTML's head (React hoists these links there)
 * while the page's own scripts download: HomeEntry asks for it only once React has started, about 0.3 s later on a
 * typical link. At low priority: on a slow link they would otherwise share it with the page's own scripts and delay React's
 * start (measured: the deck's 0.58 MB took the bandwidth those scripts needed). The media query is the laptop tree's own (DESKTOP_TREE_QUERY), so a phone requests none of it. Plain
 * script preloads, as webpack's own chunk requests are (no crossorigin), so the same response serves both. A media
 * query cannot ask for WebGL: a laptop without it (static mode) downloads three.js it will not run, as it already
 * downloaded the deck's other code.
 */

/**
 * Rendered by the experience layouts: the hero's own files start with the HTML, in parallel with
 * the JavaScript, instead of after it has run. crossOrigin matches three.js's requests (fetch for
 * the model and the phone SVGs, CORS images for the textures); without it the preloaded response
 * is not reused and the file downloads twice. Both trees draw the same two wordmark SVGs (VIS-03).
 */
export default function HeroPreloads() {
  const files = deckChunkUrls();
  return (
    <>
      <script id="idl-webgl-probe" dangerouslySetInnerHTML={{ __html: probeAndPreload }} />
      {files.map((href) => (
        <link key={href} rel="preload" as="script" href={href} media={DESKTOP_TREE_QUERY} fetchPriority="low" />
      ))}
      {HERO_SVG_URLS.map((href) => (
        <link key={href} rel="preload" as="fetch" href={href} crossOrigin="anonymous" fetchPriority="high" />
      ))}
    </>
  );
}
