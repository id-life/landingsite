import type { ASSET_FAILURE_CLASSES } from './events';

/**
 * Why the hero model failed to load, decided from what its own loader saw (src/components/gl/heroAssets.ts), not from
 * sizes alone: the browser's resource timing can be missing for a failed request, and a short size alone does not say
 * whether the transfer broke or the server sent a short file.
 */
export type AssetFailureClass = (typeof ASSET_FAILURE_CLASSES)[number];

/**
 * The loader's note of a failed load (the shape of HeroModelFailure; kept here so analytics imports no 3D code). It
 * holds no text of the error: a message can quote the address with its query, or the first bytes of whatever was sent
 * in the file's place (a block page, a login page). Only the error's class, the status, the stage and the byte counts.
 */
export type AssetFailureNote = {
  /** 'fetch': the loader never had a body; 'parse': it was handed one and could not make a model of it. */
  stage: 'fetch' | 'parse';
  name?: string;
  status?: number;
  received?: number;
  declared?: number;
};

/**
 * - http_error: an error status was received (from the loader's own error, else from resource timing);
 * - network_error: no usable response (including client blocks). An observed CSP block is refined at report time;
 * - empty_body: HTTP 204/205, or the loader was handed zero bytes;
 * - partial_response: HTTP 206 for a loader expecting the entire model;
 * - incomplete: the body handed to the loader is shorter than the length the file's own header declares;
 * - parse_error: the loader had the bytes and could not make a model of them;
 * - unknown: nothing the loader or the browser recorded settles it.
 */
export function classifyAssetFailure(note: AssetFailureNote | null | undefined, timingStatus?: number): AssetFailureClass {
  if (!note) return typeof timingStatus === 'number' && timingStatus >= 400 ? 'http_error' : 'unknown';
  if (note.stage === 'fetch') {
    const status = note.status ?? timingStatus;
    if (typeof status === 'number' && status >= 400) return 'http_error';
    if (status === 204 || status === 205) return 'empty_body';
    if (status === 206) return 'partial_response';
    return note.name ? 'network_error' : 'unknown';
  }
  if (note.received === 0) return 'empty_body';
  if (typeof note.received === 'number' && typeof note.declared === 'number' && note.received < note.declared)
    return 'incomplete';
  return 'parse_error';
}

/** An error's class name as a report value (TypeError, SyntaxError, AbortError ...): letters only, or nothing. */
export const errorClass = (name: string | undefined) => (name && /^[A-Za-z]{1,40}$/.test(name) ? name : undefined);
