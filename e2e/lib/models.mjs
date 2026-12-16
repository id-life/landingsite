// The 3D models the experience serves. From the w1-3d model pass on, their file names carry a content hash and the
// site lists them in src/components/gl/models-manifest.json (the hashes change with every model change); older builds
// serve fixed names. Request matching accepts both; a check that needs concrete URLs reads the manifest of SITE_REPO,
// which must then be the commit being served (it is, for the site's own e2e/ and for SITE_REPO=<the UAT checkout>).
import { exists, read } from './source.mjs';

const MANIFEST = 'src/components/gl/models-manifest.json';
const LEGACY = { twin: '/models/test-v3.glb', jellyfish: '/models/animal2_v2.glb', hero: '/models/logo_v2.glb' };

/** { twin, jellyfish, hero, environment? } -> URL path, from the served commit's manifest when it has one. */
export function modelUrls() {
  try { if (exists(MANIFEST)) return JSON.parse(read(MANIFEST)); } catch { /* fall back to the fixed names */ }
  return LEGACY;
}

/** Request matchers for each model, under either naming scheme. */
export const MODEL_RE = {
  twin: /\/models\/(test-v3|twin(\.[0-9a-f]{6,})?)\.glb(\?|$)/,
  jellyfish: /\/models\/(animal2_v2|jellyfish(\.[0-9a-f]{6,})?)\.glb(\?|$)/,
  hero: /\/models\/(logo_v2|hero(\.[0-9a-f]{6,})?)\.glb(\?|$)/,
  environment: /\.hdr(\?|$)/,
};
/** True for a request of any model below the fold: the Digital Twin, the jellyfish or the twin's environment map. */
export const belowFold = (url) => MODEL_RE.twin.test(url) || MODEL_RE.jellyfish.test(url) || MODEL_RE.environment.test(url);
