import { memo, useCallback, useEffect, useRef } from 'react';
import { isMotionPaused, onMotionPause } from '@/motion/runtime';
import { isReducedMotion, onReducedMotionChange } from '@/motion/preference';
import { ParticleSketch, type SketchProps } from './sketch';

// Mounts a particle sketch (sketch.ts, a plain 2D canvas; A9 replaced p5.js, which these sketches were written for).
// The contract is the one the p5 mount had: one sketch instance per sketch function, mounted in a div.particle-sketch,
// the other props handed to instance.updateWithProps after every render, the instance removed on unmount, and no
// re-render while the props are unchanged.

type Sketch<Props extends SketchProps = SketchProps> = (instance: ParticleSketch<Props>) => void;

// Props are passed through untyped: a sketch declares what it reads in updateWithProps.
type ParticleCanvasProps = SketchProps & {
  sketch: Sketch<any>;
  /** The sketch reads the pointer (mouseX, mouseY, mouseIsPressed), so its instance listens to the window's events. */
  pointer?: boolean;
};

function ParticleCanvasComponent({ sketch, pointer = false, ...props }: ParticleCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ParticleSketch | null>(null);
  // MOT-03: a sketch loops only while its section has it active, its canvas is on screen, and the experience is not
  // paused (60 s idle, hidden tab). Every sketch draws nothing while inactive and nobody sees one off screen, so
  // stopping the loop changes nothing visible; each used to request a frame about 60 times a second whatever the
  // section (six at once on phones), and the desktop sections never cleared their flag on the way down.
  const active = props.activeAnim === true;
  const loopState = useRef({ active, inView: false });
  const syncLoop = useCallback(() => {
    const instance = instanceRef.current;
    if (!instance) return;
    const { active: isActive, inView } = loopState.current;
    if (isReducedMotion()) {
      // Reduced motion (MOT-02): no loop; the sketch draws its settled still frame once per change.
      instance.noLoop();
      if (isActive && inView) instance.redraw();
      return;
    }
    if (isActive && inView && !isMotionPaused()) instance.loop();
    else instance.noLoop();
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    instanceRef.current?.remove();
    instanceRef.current = new ParticleSketch(sketch, containerRef.current, { pointer });
    syncLoop();
  }, [sketch, pointer, syncLoop]);

  useEffect(() => {
    loopState.current.active = active;
    instanceRef.current?.updateWithProps?.(props);
    syncLoop();
  });

  // The sketch moves its canvas into the element named by its id prop; watch that element (or our own div).
  const targetId = typeof props.id === 'string' ? props.id : undefined;
  useEffect(() => {
    const target = (targetId && document.getElementById(targetId)) || containerRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      loopState.current.inView = entry.isIntersecting;
      syncLoop();
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId, syncLoop]);

  useEffect(() => onMotionPause(syncLoop), [syncLoop]);
  useEffect(() => onReducedMotionChange(syncLoop), [syncLoop]);

  useEffect(
    () => () => {
      instanceRef.current?.remove();
      instanceRef.current = null;
    },
    [],
  );

  return <div ref={containerRef} className="particle-sketch" />;
}

export const ParticleCanvas = memo(ParticleCanvasComponent);
