// The maths behind gesture-driven motion: where a flick is heading, how a drag resists
// past its limit, and a spring that picks up at the finger's speed. No DOM in here.

/**
 * How far a release at `velocity` (px/s) would coast before stopping, the way scrolling
 * decelerates. Choose where to snap from `position + projectMomentum(v)`, not from the
 * release point, so a short fast flick counts for as much as a long slow drag.
 */
export function projectMomentum(velocity: number, decelerationRate = 0.998): number {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * Past a limit, follow the finger less and less instead of stopping dead. `overshoot`
 * is how far past the limit the finger is; `dimension` is the size of the thing dragged.
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  if (dimension <= 0) {return 0;}
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export interface PointerSample {
  /** Position along the drag axis, px. */
  at: number;
  /** Timestamp, ms. */
  time: number;
}

/** Only this much history counts: a finger that paused before lifting has no speed. */
const VELOCITY_WINDOW_MS = 100;

/** Speed (px/s) at the end of a drag, from its recent samples. */
export function releaseVelocity(samples: Array<PointerSample>): number {
  const last = samples.at(-1);
  if (!last) {return 0;}
  const first = samples.find((sample) => last.time - sample.time <= VELOCITY_WINDOW_MS);
  if (!first || first === last || last.time === first.time) {return 0;}
  return ((last.at - first.at) / (last.time - first.time)) * 1000;
}

export interface SpringConfig {
  /** 1 settles without overshoot; lower bounces. Use below 1 only after a flick. */
  damping: number;
  /** Roughly how long the spring takes to arrive, in seconds. Not a fixed duration. */
  response: number;
}

/** Surfaces that simply arrive: no overshoot. */
export const SETTLE: SpringConfig = { damping: 1, response: 0.38 };
/** Surfaces the user threw: a little overshoot, because the gesture carried momentum. */
export const THROWN: SpringConfig = { damping: 0.8, response: 0.32 };

/**
 * Where a spring is `seconds` after starting `offset` px away from its target while
 * moving at `velocity` px/s. Returns the remaining offset and the speed at that moment,
 * so a new gesture can take over mid-flight without a jump.
 */
export function springAt(
  offset: number,
  velocity: number,
  seconds: number,
  { damping, response }: SpringConfig
): { offset: number; velocity: number } {
  const omega = (2 * Math.PI) / response;
  if (damping >= 1) {
    const b = velocity + omega * offset;
    const decay = Math.exp(-omega * seconds);
    return {
      offset: (offset + b * seconds) * decay,
      velocity: (b - omega * (offset + b * seconds)) * decay,
    };
  }
  const damped = omega * Math.sqrt(1 - damping * damping);
  const b = (velocity + damping * omega * offset) / damped;
  const decay = Math.exp(-damping * omega * seconds);
  const cos = Math.cos(damped * seconds);
  const sin = Math.sin(damped * seconds);
  return {
    offset: decay * (offset * cos + b * sin),
    velocity: decay * ((b * damped - damping * omega * offset) * cos - (offset * damped + damping * omega * b) * sin),
  };
}

/** True once a spring is close enough, and slow enough, to stop drawing frames. */
export function springIsResting(state: { offset: number; velocity: number }): boolean {
  return Math.abs(state.offset) < 0.5 && Math.abs(state.velocity) < 20;
}

/**
 * Decides what a drag did. `travel` is how far it moved towards dismissal (px, negative
 * if it moved away), `velocity` its speed the same way, `size` the size of the surface.
 * A drag dismisses when its projected resting point is past the halfway mark.
 */
export function shouldDismiss(travel: number, velocity: number, size: number): boolean {
  return travel + projectMomentum(velocity) > size / 2;
}
