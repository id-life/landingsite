import SubscribeStripPopup from '@/components/layout/footer/SubscribeStrip';

// The parts of the experience only the desktop deck draws (RWD-02): the Digital Twin's 3D stage (its canvas, camera
// controls, environment maps and models) and the subscribe strip and contact band at the end of the deck. One module, so
// one request: Home renders them through desktop-parts.tsx, and the phone deck does not wait for them.
export { default as TwinStage } from '@/components/twin/TwinThreeWrapper';
export { default as ContactBand } from '@/components/layout/footer/ContactBand';

/** The strip with the experience's curve (SubscribeStrip says why). */
export function SubscribeStrip() {
  return <SubscribeStripPopup ease="token" />;
}
