// The parts of the experience only the desktop deck draws (RWD-02): the Digital Twin's 3D stage (its canvas, camera
// controls, environment maps and models) and the subscribe strip and contact band at the end of the deck. One module, so
// one request: Home renders them through desktop-parts.tsx, and the phone deck does not wait for them.
import YTBDemo from '@/app/twin/_components/YTBDemo';
import SectionImage from '@/components/common/SectionImage';
import TwinThreeWrapper from '@/components/twin/TwinThreeWrapper';
import { twinAvatarFailedAtom } from '@/components/twin/twinStage';
import { DeferredSettled } from '@/hooks/useDeferredAssets';
import { useExperienceMode } from '@/hooks/useExperienceMode';
import { useAtomValue } from 'jotai';

/**
 * The avatar where the twin canvas would draw it, for a browser without WebGL: the still the phone deck shows where it
 * cannot play its clips (src/app/twin/_components/Model.tsx), standing in the middle of the stage at the 3D avatar's
 * height (77 % of the window's, measured on the scene at 1440 x 900; the figure fills 97.4 % of the picture's height).
 * Requested like the section's other pictures, as the visitor comes near (SectionImage), and only by this stage.
 */
function TwinAvatarStill() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <SectionImage
        section="twin_page"
        src="/imgs/twin/model/safari/M0.png"
        alt=""
        width={486}
        height={1360}
        decoding="async"
        className="h-[79.3vh] w-auto max-w-none"
      />
    </div>
  );
}

/**
 * The Twin's stage, inside TwinStageFrame (which Twin's timeline reveals): the 3D canvas with its controls, or the
 * avatar's picture and the demo link where the 3D avatar cannot be drawn: without WebGL, or when the renderer or
 * opening model fails. The model picker, the skin switch and the anatomy views belong to the 3D avatar and are
 * not drawn without it.
 */
export function TwinStage() {
  const mode = useExperienceMode();
  const avatarFailed = useAtomValue(twinAvatarFailedAtom);
  if (mode !== 'static' && !avatarFailed) return <TwinThreeWrapper />;
  return (
    <>
      {/* The canvas can no longer release Connect's queued assets from inside its first View. */}
      <DeferredSettled group="twin" />
      <YTBDemo deck="desktop" />
      <TwinAvatarStill />
    </>
  );
}

export { default as ContactBand } from '@/components/layout/footer/ContactBand';
export { default as SubscribeStrip } from '@/components/layout/footer/SubscribeStrip';
