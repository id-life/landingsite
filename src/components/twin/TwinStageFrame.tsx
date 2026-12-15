import type { ReactNode } from 'react';
import { NAV } from '@/components/nav/nav';

/**
 * The element of the Digital Twin's 3D stage (#twin-three-wrapper) on the desktop deck, mounted by the deck shell (Home)
 * outside the scrolled content, because ScrollSmoother's transform would break position: fixed inside it. The Twin
 * section's timeline (src/app/twin/Twin.tsx) shows and hides this element, so it is in the deck's first commit whatever
 * happens to the stage inside it (TwinThreeWrapper, in the desktop deck's own chunk, which can arrive after the deck
 * when a window turns from the phone deck to the desktop deck).
 */
export default function TwinStageFrame({ children }: { children: ReactNode }) {
  return (
    // Drawn outside the Twin section, the stage says which section it belongs to: focus after a keyboard move or the
    // skip link lands on its first control, and a control in it reached by Tab brings the deck to the Twin.
    <div
      id="twin-three-wrapper"
      data-section-of={NAV.twin_page.id}
      className="invisible fixed left-0 top-0 z-0 grid h-screen w-screen grid-cols-1 opacity-0"
    >
      {children}
    </div>
  );
}
