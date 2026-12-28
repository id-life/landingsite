import fs from 'node:fs';
import path from 'node:path';
import { DESKTOP_TREE_QUERY, PHONE_TREE_QUERY } from '@/styles/device-classes';
import { HERO_MODEL_URL, HERO_SVG_URLS } from './heroAssetUrls';
import ART from './static-art.json';

/**
 * The WebGL capability probe (ENG-02) and the model preload it gates, as one inline script that runs while the HTML
 * is parsed. It creates a throwaway WebGL 2 context, gives it back at once, and records the answer in
 * window.__idlWebGL for probeWebGL(). WebGL 2 and nothing less: three.js draws with WebGL 2 only (since r163), so a
 * browser that has WebGL 1 alone cannot run the experience; it used to pass this probe, the canvas then failed to
 * start and Connect stayed empty. Such a browser gets the page made for no WebGL, and is noted (window.__idlWebGL1)
 * so the report can tell it from one without any. With the answer goes what the GPU tier needs (window.__idlGpu: float render targets, the
 * renderer string; src/motion/gpuTier.ts); only a browser that can draw the hero is told to preload its model, so a visitor
 * without WebGL downloads no model at all. That visitor's hero is the poster (HeroPoster.tsx): on the home route the
 * probe preloads the dragon's picture for the deck the window shows instead, so it is there with the first paint rather
 * than a moment after the stylesheet asks for it (the same file, so the stylesheet's request is served by the preload).
 * A constant built from code, never from data.
 */
const POSTER_ART = JSON.stringify([
  [ART.heroDesktop.src, DESKTOP_TREE_QUERY],
  [ART.heroPhone.src, PHONE_TREE_QUERY],
]);
const probeAndPreload = `(function(){var ok=false;try{var g=document.createElement('canvas').getContext('webgl2');ok=!!g;if(g){var d=g.getExtension('WEBGL_debug_renderer_info');window.__idlGpu={gl2:true,renderer:String(g.getParameter(d?d.UNMASKED_RENDERER_WEBGL:g.RENDERER)||''),float:!!(g.getExtension('EXT_color_buffer_float')||g.getExtension('EXT_color_buffer_half_float'))};var x=g.getExtension('WEBGL_lose_context');if(x)x.loseContext();}else{var o=document.createElement('canvas').getContext('webgl');window.__idlWebGL1=!!o;if(o){var y=o.getExtension('WEBGL_lose_context');if(y)y.loseContext();}}}catch(e){}window.__idlWebGL=ok;document.documentElement.setAttribute('data-webgl',ok?'1':'0');if(!ok){if(location.pathname==='/')${POSTER_ART}.forEach(function(a){var p=document.createElement('link');p.rel='preload';p.as='image';p.href=a[0];p.media=a[1];p.setAttribute('fetchpriority','high');document.head.appendChild(p);});return;}var l=document.createElement('link');l.rel='preload';l.as='fetch';l.href=${JSON.stringify(HERO_MODEL_URL)};l.crossOrigin='anonymous';l.setAttribute('fetchpriority','high');document.head.appendChild(l);})();`;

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
