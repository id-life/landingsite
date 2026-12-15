import { ParticleCanvas } from './ParticleCanvas';
import { useMemo } from 'react';
import { StaticParticle } from './static-particle';
import { loadParticlePoints, loadStencilPixels, ParticlePoints, samplePixels } from './particle-points';
import { isReducedMotion } from '@/motion/preference';
import { particlePhoneBudget } from './particle-device';
import { random, type ParticleSketch, type SketchProps } from './sketch';
import { rgbColor, type SketchColor } from './sketch-color';

type StaticSketchProps = SketchProps & {
  activeAnim: boolean;
  imageIdx: number;
  id?: string;
};

const StaticParticleGL = ({
  activeAnim = false,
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
  }[];
}) => {
  const wrappedSketch = useMemo(() => {
    return function sketch(instance: ParticleSketch<StaticSketchProps>) {
      let id = 'particle-container';
      let canvas: HTMLCanvasElement | undefined;
      // The canvas lives in the section's container (id). Setup now runs at once (no image preload), possibly before
      // that container is rendered: keep it where it was made until the container exists (props re-parent it).
      const moveToContainer = () => {
        const target = canvas && document.getElementById(id);
        if (canvas && target && canvas.parentElement !== target) target.appendChild(canvas);
      };
      let particles: StaticParticle[] = [];
      // A4: true once a frame changed nothing (every particle held at its target, its colour and size no longer
      // moving). Every later frame would draw the same picture over itself, so none is drawn (the canvas keeps it) until
      // a new logo is set; the sketch used to redraw that picture at rest, 1.75 ms a frame on a laptop and 3.3 ms on a
      // phone (4x) under p5.
      let settled = false;
      const IS_MOBILE = particlePhoneBudget();
      const defaultConfig = {
        scaleNum: 1,
        loadPercentage: IS_MOBILE ? 0.01 : 0.02,
        resolution: IS_MOBILE ? 15 : 5,
        particleSize: IS_MOBILE ? 3 : 5,
      };
      let particleSize = defaultConfig.particleSize;
      let currentImageIdx = 0;
      let isAnimActive: boolean = false;
      const sourceImgInfos: {
        scaleNum?: number;
        resize?: number[];
        url: string;
        loadPercentage?: number;
        resolution?: number;
        particleSize?: number;
      }[] = getSourceImgInfos ? getSourceImgInfos(IS_MOBILE) : [];

      instance.updateWithProps = (props) => {
        isAnimActive = props.activeAnim ?? false;
        if (props.imageIdx !== undefined && props.imageIdx !== currentImageIdx) {
          currentImageIdx = props.imageIdx;
          setImageIdx(currentImageIdx);
        }
        id = props?.id ?? 'particle-container';
        moveToContainer();
      };

      // PERF-05: each logo's points, precomputed at build time (particle-points.ts); no stencil image is downloaded.
      let pointSets: (ParticlePoints | null)[] | null = null;
      loadParticlePoints('static', IS_MOBILE, sourceImgInfos).then((sets) => {
        pointSets = sets;
        // A logo without precomputed points samples its image, as the sketch always did.
        sets.forEach((set, idx) => {
          if (set) return;
          const info = sourceImgInfos[idx];
          loadStencilPixels(info.url, info.resize, info.scaleNum ?? defaultConfig.scaleNum).then(
            ({ pixels, width, height }) => {
              const spacing = Math.ceil(
                1 / ((info.loadPercentage ?? defaultConfig.loadPercentage) * (info.resolution ?? defaultConfig.resolution)),
              );
              sets[idx] = samplePixels(pixels, width, height, (_x, _y, alpha) => alpha > 128, spacing);
              if (idx === currentImageIdx) setImageIdx(idx);
            },
            (error) => console.error(error),
          );
        });
        setImageIdx(currentImageIdx);
      });

      instance.setup = () => {
        const ratio = 1280 / 750;
        const width = IS_MOBILE ? 800 : 1280;
        const height = width / ratio;
        canvas = instance.createCanvas(width, height);
        // A canvas whose context the browser lost and restored is blank: draw the logo again.
        canvas.addEventListener('contextrestored', () => {
          settled = false;
        });
        moveToContainer();
        // both mobile and desktop should set initial image index
        setImageIdx(currentImageIdx);
      };

      function setImageIdx(idx: number) {
        const { particleSize: configParticleSize } = sourceImgInfos[idx] ?? {};
        const points = pointSets?.[idx];
        if (!points || !canvas) return;
        particleSize = configParticleSize ?? defaultConfig.particleSize;
        settled = false;

        // create an array, include existing particle indexes
        const preParticleIndexes = particles.map((_, index) => index);

        // store new particle position and color
        const newPositions: { x: number; y: number; color: SketchColor }[] = [];
        for (let i = 0; i < points.count; i++) {
          newPositions.push({
            x: points.xy[i * 2] + instance.width / 2 - points.width / 2,
            y: points.xy[i * 2 + 1] + instance.height / 2 - points.height / 2,
            color: rgbColor(points.rgba[i * 4], points.rgba[i * 4 + 1], points.rgba[i * 4 + 2], points.rgba[i * 4 + 3]),
          });
        }

        // determine how many new particles are needed
        const newParticlesNeeded = Math.max(0, newPositions.length - preParticleIndexes.length);

        // create new particles
        for (let i = 0; i < newParticlesNeeded; i++) {
          const randomX = random(instance.width);
          const randomY = random(instance.height);
          particles.push(new StaticParticle(randomX, randomY, instance, IS_MOBILE));
        }

        // update all particles target position
        for (let i = 0; i < newPositions.length; i++) {
          const { x, y, color } = newPositions[i];

          if (i < particles.length) {
            particles[i].updateTarget(x, y, color);
          }
        }

        // kill extra particles
        for (let i = newPositions.length; i < particles.length; i++) {
          particles[i].kill();
        }
        // Reduced motion: ParticleCanvas does not loop; draw the settled logo once.
        if (isReducedMotion()) instance.redraw();
      }

      instance.draw = () => {
        if (canvas && canvas.parentElement?.id !== id) moveToContainer();
        if (!isAnimActive || !particles?.length) return;

        // Reduced motion (MOT-02): one still frame of the finished logo, no flight, no fade.
        if (isReducedMotion()) {
          // This frame is not the one the moving sketch would rest on: let that one be drawn again after it.
          settled = false;
          instance.clear();
          particles = particles.filter((particle) => !particle.isKilled);
          for (const particle of particles) {
            particle.settle(particleSize);
            particle.draw(particleSize);
          }
          return;
        }

        if (settled) return;
        instance.clear();

        // move and draw all particles
        const len = particles.length;
        let changed = false;
        for (let i = len - 1; i >= 0; i--) {
          const particle = particles[i];
          const { x, y, currentSize, currentColor, isStable } = particle;
          particle.move();
          particle.draw(particleSize);
          if (
            particle.x !== x ||
            particle.y !== y ||
            particle.currentSize !== currentSize ||
            particle.currentColor !== currentColor ||
            particle.isStable !== isStable
          ) {
            changed = true;
          }
        }

        // remove particles that have been killed or out of bounds
        particles = particles.filter((particle) => !particle.isKilled && !particle.isOutOfBounds());
        settled = !changed && particles.length === len;
      };

      return instance;
    };
  }, [getSourceImgInfos]);

  return <ParticleCanvas sketch={wrappedSketch} activeAnim={activeAnim} imageIdx={imageIdx} id={id} />;
};

export default StaticParticleGL;
