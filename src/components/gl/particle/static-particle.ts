import { BLACK, force, generateRandomPos, lerp, limit, map, normalizeTimes } from './particle-stuct';
import { random, type SketchSurface } from './sketch';
import { grayColor, lerpColor, type SketchColor } from './sketch-color';

/** Transparent black: where a Spectrum particle fades when its logo leaves. */
const CLEAR = grayColor(0, 0);

type ParticleConfig = {
  closeEnoughTarget: number;
  speed: number;
  particleSize: number;
};
/**
 * StaticParticle class - particle can move from current position to target position (p5.js 1.11's arithmetic, kept to
 * the operation: particle-stuct.ts)
 */
export class StaticParticle {
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  ax = 0;
  ay = 0;
  // target position
  targetX = 0;
  targetY = 0;
  isKilled = false;
  config: ParticleConfig;
  maxSpeed: number;
  maxForce: number;
  currentColor: SketchColor = BLACK;
  endColor: SketchColor = BLACK;
  colorBlendRate: number;

  currentSize = 0;
  distToTarget = 0;
  sketch: SketchSurface;

  // mark particle is stable in target position
  isStable = false;

  constructor(x: number, y: number, sketch: SketchSurface, isMobile?: boolean, config?: ParticleConfig) {
    // initial position
    this.x = x || 0;
    this.y = y || 0;
    this.maxSpeed = random(0.5, 2);
    this.maxForce = random(8, 15);
    this.colorBlendRate = random(0.01, 0.05);
    this.sketch = sketch;
    this.config = config ?? {
      closeEnoughTarget: 100,
      speed: 3,
      particleSize: isMobile ? 3 : 5,
    };
  }

  move() {
    const { closeEnoughTarget, speed } = this.config;
    this.distToTarget = Math.hypot(this.targetX - this.x, this.targetY - this.y);

    // static status
    if (this.distToTarget < 1) {
      this.isStable = true;
      this.x = this.targetX;
      this.y = this.targetY;
      this.vx *= 0; // stop move
      this.vy *= 0;
      return;
    }

    // continue move
    if (this.isKilled || !this.isStable) {
      // slow down
      let proximityMult = 1;
      if (this.distToTarget < closeEnoughTarget) {
        proximityMult = this.distToTarget / closeEnoughTarget;
        this.vx *= 0.9;
        this.vy *= 0.9;
      } else {
        proximityMult = 1;
        this.vx *= 0.95;
        this.vy *= 0.95;
      }

      // turn to target
      if (this.distToTarget > 1) {
        force.x = (this.targetX || 0) - (this.x || 0);
        force.y = (this.targetY || 0) - (this.y || 0);
        normalizeTimes(force, this.maxSpeed * proximityMult * speed);
        this.ax += force.x || 0;
        this.ay += force.y || 0;
      }

      // apply move
      this.vx += this.ax || 0;
      this.vy += this.ay || 0;
      limit(this, this.maxForce * speed);
      this.x += this.vx || 0;
      this.y += this.vy || 0;
      this.ax *= 0;
      this.ay *= 0;
    }
  }

  draw(drawParticleSize?: number) {
    const { closeEnoughTarget, particleSize } = this.config;

    // color blend
    this.currentColor = lerpColor(this.currentColor, this.endColor, this.colorBlendRate);

    // determine particle size
    let targetSize;
    if (this.isKilled) {
      targetSize = 0; // killed particle
    } else if (this.isStable) {
      targetSize = drawParticleSize ?? particleSize; // stable particle
    } else {
      // when close to target, particle size increase
      targetSize = map(Math.min(this.distToTarget, closeEnoughTarget), closeEnoughTarget, 0, 0, particleSize);
    }

    this.currentSize = lerp(this.currentSize, targetSize, 0.1);

    // draw method: stable particle use fill point, move particle use stroke point
    if (this.isStable && !this.isKilled) {
      this.sketch.ellipse(this.x, this.y, this.currentSize, this.currentColor);
    } else {
      this.sketch.point(this.x, this.y, this.currentSize, this.currentColor);
    }
  }

  /** Reduced motion (MOT-02): the particle as it rests at its target, without the flight there. */
  settle(drawParticleSize?: number) {
    this.x = this.targetX;
    this.y = this.targetY;
    this.vx *= 0;
    this.vy *= 0;
    this.distToTarget = 0;
    this.isStable = true;
    this.currentColor = this.endColor;
    this.currentSize = drawParticleSize ?? this.config.particleSize;
  }

  updateTarget(x: number, y: number, color: SketchColor) {
    // when target position change, set particle to non-stable status
    if (this.targetX !== x || this.targetY !== y) {
      this.isStable = false;
    }
    this.targetX = x;
    this.targetY = y;
    this.endColor = color;
    this.isKilled = false;
  }

  kill() {
    const { sketch } = this;
    if (!this.isKilled) {
      const target = generateRandomPos(sketch.width / 2, sketch.height / 2, Math.max(sketch.width, sketch.height), sketch);
      this.targetX = target.x;
      this.targetY = target.y;
      this.endColor = CLEAR; // fully transparent
      this.isKilled = true;
      this.isStable = false;
    }
  }

  isOutOfBounds() {
    const { sketch } = this;
    return this.x < 0 || this.x > sketch.width || this.y < 0 || this.y > sketch.height;
  }
}

/**
 * One frame of the moving Spectrum logo: every particle moved and drawn (the last first, as the sketch has always drawn
 * them), then the killed ones and the ones that left the canvas dropped. `changed` is false when the frame drew the
 * same picture as the frame before it (no particle moved, faded, grew or changed its shape, and none was dropped): from
 * then on every frame would be that picture again, so the sketch stops drawing until a new logo is set (A4).
 */
export function stepStaticParticles(particles: StaticParticle[], particleSize: number) {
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
  const kept = particles.filter((particle) => !particle.isKilled && !particle.isOutOfBounds());
  return { particles: kept, changed: changed || kept.length !== len };
}
