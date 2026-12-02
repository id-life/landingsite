// The decided differences of the build's head from his site's (the lead, 2026-11-21, from the content lane's
// word-for-word reading of 16 routes on its build), named once so that every row holding head tags to his allows
// exactly these and nothing else. None of them is the owner's words; each says whose decision it is.
export const DECIDED_HEAD = {
  // His cover (resources.id.life/id-life-cover-2.webp, a WebP) is served by the build itself as a declared 1200x630
  // JPEG, since share cards need a JPEG or PNG (the owner's Q9 "A"; 4ed29ae).
  cover: { file: 'og-cover.jpg', why: 'his cover served by the build as /og-cover.jpg, a declared 1200x630 JPEG (Q9 "A", 4ed29ae)' },
  // An episode without its own picture gets its show's picture as a static 1200x630 JPEG served by the build (the
  // lead's ruling for the content lane, 2026-11-21; SEO-07 A2 read by origin), where his declares none.
  showPicture: { path: /^\/og\/podcast-[a-z]+\.jpg$/, why: 'an episode without its own picture carries its show\'s picture as a static 1200x630 JPEG served by the build (the lead, 2026-11-21, SEO-07 A2 by origin)' },
  // With a picture, twitter:card is summary_large_image, where his says summary because he has none.
  twitterCardLarge: { value: 'summary_large_image', why: 'twitter:card summary_large_image on an episode that has a picture (the lead, 2026-11-21)' },
  // His home prefetches the Draco decoder (draco_decoder.wasm, draco_wasm_wrapper.js); the build no longer uses it
  // (Meshopt models) and the two tags are gone since 965ee5c (PERF-13).
  dracoPrefetch: { commit: '965ee5c', why: 'the two Draco decoder prefetch tags of his home are gone since 965ee5c: the decoder is no longer used' },
  // /manifest.webmanifest is a web app manifest with his title, description and #f0f0f0 (ENG-17, c127d85 and 2f354f8,
  // pairs approved by the lead on 2026-11-21) where his site answers 404: it has no head to hold.
  manifest: { route: '/manifest.webmanifest', type: /^application\/manifest\+json/, why: 'the web app manifest (ENG-17, his title, description and #f0f0f0; the lead, 2026-11-21) where his site answers 404' },
};
/** Whether an address's answer is the decided manifest (no head to hold to his). */
export const isDecidedManifest = (route, status, type) => route === DECIDED_HEAD.manifest.route && status === 200 && DECIDED_HEAD.manifest.type.test(type ?? '');
