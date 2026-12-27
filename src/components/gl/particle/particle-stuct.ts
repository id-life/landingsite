import { noise2 } from './noise';
import { random, type SketchSurface } from './sketch';
import { grayColor, lerpColor, type SketchColor } from './sketch-color';

/**
 * The arithmetic the particles moved with under p5.js 1.11, kept to the operation (A9): the same expression in the
 * same order gives the same position to the last bit, frame after frame, so the logos assemble and wander exactly as
 * before. p5's vectors also turned a missing or NaN component into 0 when one was set or added (`|| 0`), ignored a
 * scale by a number that is not finite, and skipped a division by 0; those rules are kept where p5 applied them.
 */

/** Opaque black: every particle's starting colour, and where a Portfolio particle fades when its logo leaves. */
export const BLACK = grayColor(0);

/** p5's map(value, start1, stop1, start2, stop2). */
export function map(value: number, start1: number, stop1: number, start2: number, stop2: number) {
  return ((value - start1) / (stop1 - start1)) * (stop2 - start2) + start2;
}

/** p5's lerp(start, stop, amount). */
export function lerp(start: number, stop: number, amount: number) {
  return amount * (stop - start) + start;
}

/** A force being built, reused by every particle (a sketch moves its particles one at a time). */
export const force = { x: 0, y: 0 };

/** A two-component vector being built: p5.Vector's normalize() then mult(magnitude), in place. */
export function normalizeTimes(vector: { x: number; y: number }, magnitude: number) {
  const length = Math.sqrt(vector.x * vector.x + vector.y * vector.y);
  if (length !== 0) {
    const inverse = 1 / length;
    if (Number.isFinite(inverse)) {
      vector.x *= inverse;
      vector.y *= inverse;
    }
  }
  if (Number.isFinite(magnitude)) {
    vector.x *= magnitude;
    vector.y *= magnitude;
  }
}

/** p5.Vector's limit(max) on a velocity, in place: divided by its length, then times max. */
export function limit(vector: { vx: number; vy: number }, max: number) {
  const lengthSq = vector.vx * vector.vx + vector.vy * vector.vy;
  if (lengthSq > max * max) {
    const length = Math.sqrt(lengthSq);
    if (Number.isFinite(length) && length !== 0) {
      vector.vx /= length;
      vector.vy /= length;
    }
    if (Number.isFinite(max)) {
      vector.vx *= max;
      vector.vy *= max;
    }
  }
}

/** A point at distance `magnitude` from (x, y), towards a random point of the canvas: where a killed particle flies. */
export function generateRandomPos(x: number, y: number, magnitude: number, sketch: SketchSurface) {
  const fromX = x || 0;
  const fromY = y || 0;
  const towardsX = random(sketch.width) || 0;
  const towardsY = random(sketch.height) || 0;
  const step = { x: towardsX - fromX, y: towardsY - fromY };
  normalizeTimes(step, magnitude);
  return { x: fromX + (step.x || 0), y: fromY + (step.y || 0) };
}

export type ParticleConfig = {
  /** How far a particle wanders about its target: the noise's strength. p5's sketch had 0.6 (the default). */
  wander?: number;
  closeEnoughTarget: number;
  speed: number;
  mouseSize: number;
  scaleRatio: number;
  particleSize: number;
};

/**
 * Where a step's wander comes from: p5's noise ('exact'); the same noise with its cosines from a table ('light'); the
 * step before ('kept'), for the second step of a picture that stands for two. The wander turns over many frames, so a
 * logo at rest moves alike with all three.
 */
export type Wander = 'exact' | 'light' | 'kept';

/**
 * particle.js https://openprocessing.org/sketch/2097742
 * A particle that uses a seek behaviour to move to its target.
 */
export class Particle {
  sketch: SketchSurface;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  ax = 0;
  ay = 0;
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

  noiseOffsetX: number;
  noiseOffsetY: number;
  /** The wander of the last step computed. */
  private wanderX = 0;
  private wanderY = 0;

  constructor(x: number, y: number, sketch: SketchSurface, isMobile?: boolean, config?: ParticleConfig) {
    this.sketch = sketch;
    this.config = config ?? {
      closeEnoughTarget: 100,
      speed: 3,
      particleSize: isMobile ? 4 : 8,
      mouseSize: 50,
      scaleRatio: 1,
    };
    this.x = x || 0;
    this.y = y || 0;
    // Drawn in this order, as p5 drew them: the order of the random numbers decides every particle.
    this.maxSpeed = random(0.25, 2); // How fast it can move per frame.
    this.maxForce = random(8, 15); // Its speed limit.
    this.colorBlendRate = random(0.01, 0.05);
    this.noiseOffsetX = random(1000);
    this.noiseOffsetY = random(1000);
  }

  public move(wander: Wander = 'exact') {
    const { closeEnoughTarget, speed, scaleRatio, mouseSize } = this.config;

    // add a little noise to the particle
    if (wander !== 'kept') {
      const noiseScale = 0.005; // noise scale
      const noiseStrength = this.config.wander ?? 0.6; // noise strength
      const light = wander === 'light';
      this.wanderX =
        noise2(this.noiseOffsetX + this.x * noiseScale, this.y * noiseScale, light) * noiseStrength - noiseStrength / 2;
      this.wanderY =
        noise2(this.noiseOffsetY + this.y * noiseScale, this.x * noiseScale, light) * noiseStrength - noiseStrength / 2;
    }
    this.ax += this.wanderX || 0;
    this.ay += this.wanderY || 0;

    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const distSq = dx * dx + dy * dy;
    this.distToTarget = Math.sqrt(distSq);

    // If it's close enough to its target, the slower it'll get
    // so that it can settle.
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

    // Steer towards its target
    if (distSq > 1) {
      force.x = this.targetX - this.x || 0;
      force.y = this.targetY - this.y || 0;
      normalizeTimes(force, this.maxSpeed * proximityMult * speed);
      this.ax += force.x || 0;
      this.ay += force.y || 0;
    }

    const scaledMouseX = this.sketch.mouseX / scaleRatio;
    const scaledMouseY = this.sketch.mouseY / scaleRatio;

    // Use squared distance for mouse interaction
    const mouseDx = scaledMouseX - this.x;
    const mouseDy = scaledMouseY - this.y;
    const mouseDistSq = mouseDx * mouseDx + mouseDy * mouseDy;
    const mouseSizeSq = mouseSize * mouseSize;

    if (mouseDistSq < mouseSizeSq) {
      const mouseDist = Math.sqrt(mouseDistSq); // Only calculate sqrt when needed
      // Pressed: pulled towards the pointer; otherwise pushed away from it.
      const pull = this.sketch.mouseIsPressed;
      force.x = (pull ? mouseDx : -mouseDx) || 0;
      force.y = (pull ? mouseDy : -mouseDy) || 0;
      normalizeTimes(force, (mouseSize - mouseDist) * 0.05);
      this.ax += force.x || 0;
      this.ay += force.y || 0;
    }

    // Move it.
    this.vx += this.ax || 0;
    this.vy += this.ay || 0;
    limit(this, this.maxForce * speed);
    this.x += this.vx || 0;
    this.y += this.vy || 0;
    this.ax *= 0;
    this.ay *= 0;
    this.noiseOffsetX += 0.01;
    this.noiseOffsetY += 0.01;
  }

  /** The colour and size of the next frame, each a step nearer to where it is going. */
  public blend() {
    const { closeEnoughTarget, particleSize } = this.config;
    this.currentColor = lerpColor(this.currentColor, this.endColor, this.colorBlendRate);

    let targetSize = 2;
    if (!this.isKilled) {
      // Size is bigger the closer it is to its target.
      targetSize = map(Math.min(this.distToTarget, closeEnoughTarget), closeEnoughTarget, 0, 0, particleSize);
    } else {
      targetSize = 2;
    }

    this.currentSize = lerp(this.currentSize, targetSize, 0.1);
  }

  /**
   * One picture: moved by the steps it stands for (sketch.ts, steps), then drawn. More than one means the phone lies
   * untouched: the steps then share one wander, and dots of a near colour one fill.
   */
  public show(steps: number) {
    const resting = steps > 1;
    for (let step = steps; step > 1; step--) {
      this.move(step === steps ? 'light' : 'kept');
      this.blend();
    }
    this.move(resting ? 'kept' : 'exact');
    this.draw(resting);
  }

  /** `reuseFill`: in the last particle's colour when the two cannot be told apart (sketch.ts, point). */
  public draw(reuseFill = false) {
    this.blend();
    this.sketch.point(this.x, this.y, this.currentSize, this.currentColor, reuseFill);
  }

  /** Reduced motion (MOT-02): the particle as it rests at its target, without the flight there or the wander. */
  public settle() {
    this.x = this.targetX;
    this.y = this.targetY;
    this.vx *= 0;
    this.vy *= 0;
    this.distToTarget = 0;
    this.currentColor = this.endColor;
    this.currentSize = this.config.particleSize;
  }

  public kill() {
    const { sketch } = this;
    if (!this.isKilled) {
      const target = generateRandomPos(sketch.width / 2, sketch.height / 2, Math.max(sketch.width, sketch.height), sketch);
      this.targetX = target.x;
      this.targetY = target.y;
      this.endColor = BLACK;
      this.isKilled = true;
    }
  }

  public isOutOfBounds() {
    const { sketch } = this;
    return this.x < 0 || this.x > sketch.width || this.y < 0 || this.y > sketch.height;
  }
}
