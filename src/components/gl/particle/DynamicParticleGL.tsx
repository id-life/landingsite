import { ParticleCanvas } from './ParticleCanvas';
import { useMemo } from 'react';
import { BLACK, Particle, type ParticleConfig } from './particle-stuct';
import { loadParticlePoints, loadStencilPixels, ParticlePoints, samplePixels } from './particle-points';
import { isReducedMotion } from '@/motion/preference';
import { particlePhoneBudget } from './particle-device';
import { random, type ParticleSketch, type SketchProps } from './sketch';
import { rgbColor, settledColorKey } from './sketch-color';

type MySketchProps = SketchProps & {
  activeAnim: boolean;
  imageIdx: number;
  id?: string;
};

const DynamicParticleGL = ({
  activeAnim,
  imageIdx,
  id = 'particle-container',
  getSourceImgInfos,
}: {
  activeAnim?: boolean;
  imageIdx: number;
  id?: string;
  getSourceImgInfos?: (isMobile: boolean) => {
    scaleNum?: number;
    resize?: number[];
    url: string;
    loadPercentage?: number;
    resolution?: number;
    forceColor?: [number, number, number];
    instantColor?: boolean;
  }[];
}) => {
  const wrappedSketch = useMemo(() => {
    return function sketch(instance: ParticleSketch<MySketchProps>) {
      let id = 'particle-container';
      let canvas: HTMLCanvasElement | undefined;
      // The canvas lives in the section's container (id). Setup now runs at once (no image preload), possibly before
      // that container is rendered: keep it where it was made until the container exists (props re-parent it).
      const moveToContainer = () => {
        const target = canvas && document.getElementById(id);
        if (canvas && target && canvas.parentElement !== target) target.appendChild(canvas);
      };
      const allParticles: Particle[] = [];
      const IS_MOBILE = particlePhoneBudget();
      const defaultConfig = {
        scaleNum: 1,
        loadPercentage: 0.0007,
        resolution: IS_MOBILE ? 15 : 5,
      };
      let activeAnim = false;
      // The logos wander for as long as they are shown.
      instance.mayRest = true;
      const sourceImgInfos: {
        scaleNum?: number;
        resize?: number[];
        url: string;
        loadPercentage?: number;
        resolution?: number;
        forceColor?: [number, number, number];
        instantColor?: boolean;
      }[] = getSourceImgInfos ? getSourceImgInfos(IS_MOBILE) : [];
      // PERF-05: each logo's points, precomputed at build time (particle-points.ts); no stencil image is downloaded.
      let pointSets: (ParticlePoints | null)[] | null = null;
      let pendingIdx: number | null = null;

      // Phone: each company's logo is drawn in its own tile of the Portfolio grid (the canvas, 800 px wide, is centred
      // on the tile and far larger than it). The logos were sized by hand in px (MOBILE_PARTICLE_SCALE and each
      // company's multiplier), several of them larger than a tile: KindBio's 429x338 px and RenewalBio's 339 px of
      // width over tiles of about 179x138 px, so on a page of six the logos lay over each other (owner, 2026-12-22:
      // the particles look scattered and the wrong size; it was so on the original too). A logo larger than its tile
      // is now scaled down to fit it, about its own middle. The dots keep their size, so a logo scaled by k keeps one
      // point in 1/k² of its points: the same density of dots as the logos that fit.
      const TILE_MARGIN = 6;
      // A wordmark (RenewalBio, DOMAYN, EONARK: one line of letters, 20 to 25 px high in a tile) cannot be read in
      // the usual dots: 4 px each, wandering several px about their places, they are as large as the letters' strokes
      // (owner, 2026-12-22: the particles' letters cannot be made out; they could not on the original either, at
      // twice the size). A logo drawn under FINE_BELOW px in either direction is drawn fine: every point kept, dots
      // of 2 px, held close to their places.
      const FINE_BELOW = 60;
      const USUAL: ParticleConfig = { closeEnoughTarget: 100, speed: 3, particleSize: 4, mouseSize: 50, scaleRatio: 1 };
      const FINE: ParticleConfig = { ...USUAL, closeEnoughTarget: 40, particleSize: 2, wander: 0.1 };
      const boxes = new WeakMap<ParticlePoints, { x: number; y: number; width: number; height: number }>();
      const boxOf = (points: ParticlePoints) => {
        let box = boxes.get(points);
        if (!box) {
          let left = Infinity;
          let right = -Infinity;
          let top = Infinity;
          let bottom = -Infinity;
          for (let i = 0; i < points.count; i++) {
            left = Math.min(left, points.xy[i * 2]);
            right = Math.max(right, points.xy[i * 2]);
            top = Math.min(top, points.xy[i * 2 + 1]);
            bottom = Math.max(bottom, points.xy[i * 2 + 1]);
          }
          box = points.count
            ? { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top }
            : { x: points.width / 2, y: points.height / 2, width: 0, height: 0 };
          boxes.set(points, box);
        }
        return box;
      };
      /** How far a logo is scaled to fit its tile; `known` is false while the tile is not laid out (its page hidden). */
      const tileFit = (points: ParticlePoints) => {
        const tile = document.getElementById(id);
        const width = tile?.clientWidth ?? 0;
        const height = tile?.clientHeight ?? 0;
        if (!width || !height) return { scale: 1, known: false };
        const box = boxOf(points);
        const scale = Math.min(
          1,
          box.width > 0 ? (width - TILE_MARGIN * 2) / box.width : 1,
          box.height > 0 ? (height - TILE_MARGIN * 2) / box.height : 1,
        );
        return { scale: Math.max(scale, 0.1), known: true };
      };
      /**
       * Phone: the part of the sketch that can be seen. The sketch is 800 px wide on a tile in a window of 320 to 430 px,
       * and the page clips it: more than half of each of the six canvases was drawn, stored and composited for nothing,
       * each frame (an iPhone 13 Pro Max, 2026-12-25: with half the pixels, the frames of the turn to Portfolio took 2
       * to 3 ms less). All of it where nothing clips it; null while the tile is not laid out.
       */
      const visiblePart = () => {
        const tile = document.getElementById(id);
        const clip = tile?.closest('.page2-fund');
        const at = tile?.getBoundingClientRect();
        if (!at?.width || !at.height) return null;
        if (!clip) return { x: 0, y: 0, width: instance.width, height: instance.height };
        // Both boxes move together with the panel's entrance, so what counts is where they are to each other.
        const box = clip.getBoundingClientRect();
        const left = at.left + at.width / 2 - instance.width / 2;
        const top = at.top + at.height / 2 - instance.height / 2;
        const x = Math.max(0, box.left - left);
        const y = Math.max(0, box.top - top);
        const width = Math.min(instance.width, box.right - left) - x;
        const height = Math.min(instance.height, box.bottom - top) - y;
        return width > 0 && height > 0 ? { x, y, width, height } : null;
      };
      /** The logo now shown and the fit it was laid out with. */
      let shown: { idx: number; scale: number; known: boolean } | null = null;
      let frames = 0;

      instance.updateWithProps = (props) => {
        activeAnim = props.activeAnim ?? false;
        setImageIdx(props?.imageIdx || 0);
        id = props?.id ?? 'particle-container';
        moveToContainer();
      };

      loadParticlePoints('dynamic', IS_MOBILE, sourceImgInfos).then((sets) => {
        pointSets = sets;
        // A logo without precomputed points samples its image, as the sketch always did.
        sets.forEach((set, idx) => {
          if (set) return;
          const info = sourceImgInfos[idx];
          loadStencilPixels(info.url, info.resize, info.scaleNum ?? defaultConfig.scaleNum).then(
            ({ pixels, width, height }) => {
              const threshold =
                (info.loadPercentage ?? defaultConfig.loadPercentage) * (info.resolution ?? defaultConfig.resolution);
              sets[idx] = samplePixels(pixels, width, height, (_x, _y, alpha) => alpha >= 128 && random(1.0) <= threshold);
              if (pendingIdx === idx) setImageIdx(idx);
            },
            (error) => console.error(error),
          );
        });
        if (pendingIdx !== null) setImageIdx(pendingIdx);
      });

      instance.setup = () => {
        const ratio = 1280 / 750;
        const width = IS_MOBILE ? 800 : 1280;
        const height = width / ratio;
        // Phone: next to nothing until its tile is laid out (visiblePart, at the first frame drawn).
        canvas = instance.createCanvas(width, height, IS_MOBILE ? { x: 0, y: 0, width: 1, height: 1 } : undefined);
        moveToContainer();
        // An index asked for before the canvas existed is applied now; desktop starts on the idle shape.
        if (pendingIdx !== null) setImageIdx(pendingIdx);
        else if (!IS_MOBILE) setImageIdx(0);
      };

      function setImageIdx(idx: number) {
        const { forceColor, instantColor } = sourceImgInfos[idx] ?? {};
        const points = pointSets?.[idx];
        if (!points || !canvas) {
          pendingIdx = idx;
          return;
        }
        pendingIdx = null;

        // Phone: the logo fitted to its tile (above). The laptop's one logo is laid out as it always was.
        const fit = IS_MOBILE ? tileFit(points) : null;
        const box = fit ? boxOf(points) : null;
        const fine = !!fit && !!box && Math.min(box.width, box.height) * fit.scale < FINE_BELOW;
        const kept = fit && fit.scale < 1 && !fine ? fit.scale * fit.scale : 1;
        shown = fit ? { idx, ...fit } : null;

        // Create an array of indexes from particle array.
        const preParticleIndexes = allParticles.map((_, index) => index);

        for (let i = 0; i < points.count; i++) {
          // A scaled-down logo keeps an even share of its points (they are in reading order, so every part keeps some).
          if (kept < 1 && Math.floor((i + 1) * kept) === Math.floor(i * kept)) continue;
          const x = points.xy[i * 2];
          const y = points.xy[i * 2 + 1];
          const pixelColor = forceColor
            ? rgbColor(...forceColor)
            : rgbColor(points.rgba[i * 4], points.rgba[i * 4 + 1], points.rgba[i * 4 + 2]);
          let newParticle: Particle;
          if (preParticleIndexes.length > 0) {
            // Re-use existing particle - optimized random selection
            const randomIndex = Math.floor(random(preParticleIndexes.length));
            const index = preParticleIndexes[randomIndex];
            preParticleIndexes[randomIndex] = preParticleIndexes[preParticleIndexes.length - 1];
            preParticleIndexes.pop();
            newParticle = allParticles[index];
          } else {
            // Create a new particle.
            newParticle = new Particle(instance.width / 2, instance.height / 2, instance, IS_MOBILE);
            allParticles.push(newParticle);
          }
          if (fit && box) {
            newParticle.config = fine ? FINE : USUAL;
            newParticle.targetX = instance.width / 2 + (x - box.x) * fit.scale;
            newParticle.targetY = instance.height / 2 + (y - box.y) * fit.scale;
          } else {
            newParticle.targetX = x + instance.width / 2 - points.width / 2;
            newParticle.targetY = y + instance.height / 2 - points.height / 2;
          }
          newParticle.endColor = pixelColor;
          if (instantColor) {
            newParticle.currentColor = pixelColor;
          }
        }
        // Kill off any left over particles that aren't assigned to anything.
        const preLen = preParticleIndexes.length;
        if (preLen > 0) {
          for (let i = 0; i < preLen; i++) {
            const index = preParticleIndexes[i];
            allParticles[index].kill();
            allParticles[index].endColor = BLACK;
          }
        }
        // Phone: drawn in the order of the colours they will settle in, so that at rest most dots are drawn without a
        // change of fill. Set here, once, not when the rest begins: dots that overlap would change places before one's eyes.
        if (fit) {
          const keys = new Map(allParticles.map((p) => [p, settledColorKey(p.currentColor, p.endColor, p.colorBlendRate)]));
          allParticles.sort((a, b) => (keys.get(a) ?? 0) - (keys.get(b) ?? 0));
        }
        // Reduced motion: ParticleCanvas does not loop; draw the settled logo once.
        if (isReducedMotion()) instance.redraw();
      }
      instance.draw = () => {
        if (canvas && canvas.parentElement?.id !== id) moveToContainer();
        if (!activeAnim || !allParticles?.length) return;
        // Phone: a logo laid out before its tile had a size (its page was hidden), or whose tile has changed size (a
        // page of four tiles, a turned phone), is laid out again for the tile as it is now. Read a few times a second.
        if (shown && (frames++ % 15 === 0 || isReducedMotion())) {
          const part = visiblePart();
          if (part) instance.setView(part);
          const points = pointSets?.[shown.idx];
          const now = points ? tileFit(points) : null;
          if (now?.known && (!shown.known || Math.abs(now.scale - shown.scale) > 0.02)) setImageIdx(shown.idx);
        }
        instance.clear();

        // Reduced motion (MOT-02): one still frame of the finished logo, no flight, wander or fade.
        if (isReducedMotion()) {
          let kept = 0;
          for (const particle of allParticles) {
            if (particle.isKilled) continue;
            particle.settle();
            particle.draw();
            allParticles[kept++] = particle;
          }
          allParticles.length = kept;
          return;
        }

        let writeIndex = 0;

        for (let readIndex = 0; readIndex < allParticles.length; readIndex++) {
          const particle = allParticles[readIndex];

          particle.show(instance.steps);

          if (!particle.isKilled && !particle.isOutOfBounds()) {
            if (writeIndex !== readIndex) {
              allParticles[writeIndex] = allParticles[readIndex];
            }
            writeIndex++;
          }
        }

        // Truncate array to new length
        allParticles.length = writeIndex;
      };

      return instance;
    };
  }, [getSourceImgInfos]);
  // The Portfolio logos react to the pointer: pushed away from it, pulled towards it while pressed.
  return <ParticleCanvas sketch={wrappedSketch} pointer activeAnim={activeAnim} imageIdx={imageIdx} id={id} />;
};

export default DynamicParticleGL;
