import { ParticleCanvas } from './ParticleCanvas';
import { useMemo } from 'react';
import { BLACK, Particle } from './particle-stuct';
import { loadParticlePoints, loadStencilPixels, ParticlePoints, samplePixels } from './particle-points';
import { isReducedMotion } from '@/motion/preference';
import { particlePhoneBudget } from './particle-device';
import { random, type ParticleSketch, type SketchProps } from './sketch';
import { rgbColor } from './sketch-color';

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
        canvas = instance.createCanvas(width, height);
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

        // Create an array of indexes from particle array.
        const preParticleIndexes = allParticles.map((_, index) => index);

        for (let i = 0; i < points.count; i++) {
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
          newParticle.targetX = x + instance.width / 2 - points.width / 2;
          newParticle.targetY = y + instance.height / 2 - points.height / 2;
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
        // Reduced motion: ParticleCanvas does not loop; draw the settled logo once.
        if (isReducedMotion()) instance.redraw();
      }
      instance.draw = () => {
        if (canvas && canvas.parentElement?.id !== id) moveToContainer();
        if (!activeAnim || !allParticles?.length) return;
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

          particle.move();
          particle.draw();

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
