import { CONNECT_GL_CONFIG } from '@/components/gl/config/ConnectGLConfig';
import { useThree } from '@react-three/fiber';
import { useMemo } from 'react';
import { Group } from 'three';
import gsap from 'gsap';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import { SECTIONS } from '@/motion/original';
import {
  addCopyEntrance,
  addCopyFade,
  CONNECT_FLIGHT,
  CONNECT_LEAD,
  playEnToCnAnim,
  playFooterEnterAnim,
  playFooterLeaveAnim,
  restAndHold,
} from './connectDom';

// The camera's flight to the jellyfish (createPage1CrossAnim) is the only motion path in the site, so its plugin is
// registered here, the one place that uses it, rather than with the experience's other plugins in gsap-plugins.ts:
// it then loads with the 3D canvas (this module is part of ConnectGL), not in every experience page's first-load
// JavaScript. The module is evaluated before ConnectGL mounts and builds its timeline, so the plugin is always in
// place for that tween.
gsap.registerPlugin(MotionPathPlugin);

export const useConnectCrossAnimations = ({ modelRef }: { modelRef: React.RefObject<Group | null> }) => {
  const { camera } = useThree();
  const page1Config = useMemo(() => CONNECT_GL_CONFIG[0], []);

  // The Connect section's scrubbed timeline (lengths in beats: shares of its scroll distance): the camera's part of it,
  // around the page's part (connectDom.ts, which the timeline without WebGL is made of alone). It ends on the 'rest'
  // label and a short hold (restAndHold).
  const createPage1CrossAnim = (tl: GSAPTimeline) => {
    tl.to(camera.position, { ...page1Config.from.camera.position, duration: CONNECT_LEAD });
    tl.to(camera.rotation, { ...page1Config.from.camera.rotation, duration: CONNECT_LEAD }, '<');
    addCopyFade(tl, '<');
    tl.to('#vision-canvas', { zIndex: 1, opacity: 1, duration: CONNECT_LEAD });
    if (!modelRef.current) {
      restAndHold(tl);
      return;
    }
    tl.to(camera.position, {
      motionPath: {
        path: [{ x: -2.38, y: -11.5, z: -4.4 }, { x: -4.8, y: -12.5, z: -4.1 }, { ...page1Config.to.camera.position }],
      },
      ease: SECTIONS.connectCameraEase,
      duration: CONNECT_FLIGHT,
    });
    tl.to(camera.rotation, { ...page1Config.to.camera.rotation, duration: CONNECT_FLIGHT }, '<');
    addCopyEntrance(tl);
    restAndHold(tl);
  };

  return {
    createPage1CrossAnim,
    playFooterEnterAnim,
    playFooterLeaveAnim,
    playEnToCnAnim,
  };
};
