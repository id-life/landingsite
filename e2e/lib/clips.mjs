// The transparent clips' real media (the lead, 2026-11-20; merge/w1-b4 d289c8a): the only media the clips rows let
// through to their hosts (lib/fixtures.mjs installSafety, media { real: [...] }): the site's two capability clips
// (/media/alpha-probe.webm and .mp4, 633 B and 1.2 KB, by which it picks a format) and the re-encoded clips under
// resources.id.life/v2. Every other media request still gets the silent stub, so an original clip
// (resources.id.life/<path>.webm, 19 to 21 MB) is never downloaded.
export const CLIP_MEDIA = { real: [/^http:\/\/(127\.0\.0\.1|localhost):\d+\/media\/alpha-probe\.(webm|mp4)(\?|$)/, /^https:\/\/resources\.id\.life\/v2\/[\w/-]+\.(vp9a\.webm|hevca\.mp4)(\?|$)/] };
/** A re-encoded clip's address: its path and format. */
export const V2_CLIP = /^https:\/\/resources\.id\.life\/v2\/([\w/-]+)\.(vp9a\.webm|hevca\.mp4)/;
/** An original clip's address (outside v2/). */
export const ORIGINAL_CLIP = /^https:\/\/resources\.id\.life\/(?!v2\/)[\w/-]+\.webm/;
