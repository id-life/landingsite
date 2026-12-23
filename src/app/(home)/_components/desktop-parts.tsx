import { createElement, lazy, Suspense, useState } from 'react';
import { retryImport } from '@/utils/retry-import';
import type * as Parts from './DesktopParts';
import type { Deck } from './Home';

type DesktopParts = typeof Parts;
type PartName = keyof DesktopParts;

let loaded: DesktopParts | null = null;
let pending: Promise<DesktopParts> | null = null;

/**
 * Requests the desktop deck's own parts (DesktopParts.tsx) once. A failed load is forgotten, so the next call requests
 * it again, as HomeEntry's chunks do.
 */
/** Whether the parts' chunk has arrived. */
export const desktopPartsLoaded = () => loaded !== null;

export function loadDesktopParts(): Promise<DesktopParts> {
  return (pending ??= retryImport(() => import(/* webpackChunkName: "deck-desktop-parts" */ './DesktopParts')).then(
    (parts) => (loaded = parts),
    (error: unknown) => {
      pending = null;
      throw error;
    },
  ));
}

/**
 * Rendered by HomeEntry inside its one Suspense boundary, beside the canvas and the deck. When the first deck the
 * boundary shows is the desktop deck, its first render suspends until the parts have arrived (HomeEntry requests them
 * with the deck's other chunks), so that deck's first commit holds its twin stage, strip and band, exactly as when they
 * were imported statically: Twin's timeline and the twin's cover hold find a mounted stage. It never suspends later:
 * suspending a boundary already on screen would show its fallback and take the canvas away. A window that turns from
 * the phone deck to the desktop deck renders the parts below instead (Home fetches them after the intro where a turn is
 * possible, so they are usually in already).
 */
export function DesktopPartsGate({ deck }: { deck: Deck }) {
  // The deck at the render that commits, kept for this mount of the boundary's content.
  const [first] = useState(deck);
  return first === 'desktop' && !loaded ? <WaitForParts /> : null;
}

/** Suspends until the parts have arrived (a lazy component, as HomeEntry's chunks are), then draws nothing. */
const WaitForParts = lazy(() => loadDesktopParts().then(() => ({ default: () => null })));

const chosen: { [K in PartName]?: DesktopParts[K] } = {};

/**
 * The part itself once the chunk is in (always, after the gate), otherwise a lazy component that suspends the part's
 * own boundary until it is. Fixed at its first use, so a part never changes type, which would remount it.
 */
function part<K extends PartName>(name: K): DesktopParts[K] {
  return (chosen[name] ??= loaded
    ? loaded[name]
    : (lazy(() => loadDesktopParts().then((parts) => ({ default: parts[name] }))) as unknown as DesktopParts[K]));
}

// Each part in its own boundary, which only a turned window's deck ever waits in: the twin stage sits in its frame
// (TwinStageFrame, in the deck's first commit), and the strip and the band are portals, outside the scrolled content.
export const TwinStagePart = () => <Suspense fallback={null}>{createElement(part('TwinStage'))}</Suspense>;
export const SubscribeStripPart = () => <Suspense fallback={null}>{createElement(part('SubscribeStrip'))}</Suspense>;
export const ContactBandPart = () => <Suspense fallback={null}>{createElement(part('ContactBand'))}</Suspense>;
