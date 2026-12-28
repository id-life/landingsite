import { atom } from 'jotai';

/**
 * The id of the poster's stage (HeroPoster.tsx): the layer holding the wordmark and the dragon's picture. Without WebGL
 * Portfolio's timeline fades it as it fades the hero canvas with WebGL, and globals.css sizes the dragon's box by it.
 */
export const HERO_POSTER_STAGE_ID = 'hero-poster-stage';

/**
 * Whether Portfolio's timeline holds the stage now (set by Portfolio as it builds its timeline around the poster, cleared
 * as that timeline goes). The poster leaves its own fade to that timeline only while this is true: a timeline built
 * around the canvas (an experience that turned static later, its canvas having failed) never fades the stage, and
 * the poster then fades by itself as the section changes.
 */
export const heroPosterScrubbedAtom = atom(false);
