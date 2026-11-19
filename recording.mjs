import {interpolateCharacter} from './character-motion.mjs?v=28';
import {interpolateMotion} from './motion.mjs?v=8';
import {interpolateHands} from './hand-motion.mjs?v=13.1';
export function hasMotion(frame, originX) {
  if(frame.captureReady===false)return false;
  return frame.leftArm === 'raise' || frame.leftArm === 'reach'
    || frame.rightArm === 'raise' || frame.rightArm === 'reach'
    || frame.leftArm==='move' || frame.rightArm==='move' || frame.motion?.active
    || !!frame.character?.action || frame.crouch || frame.approach || frame.retreat || !!frame.heldFood || frame.handMotion
    || Math.abs(frame.x - originX) >= .035;
}

// One timeline for the whole exploration, independent of passing vehicles.
export class ContinuousRecording {
  constructor(originX) {
    this.originX = originX;
    this.startedAt = null;
    this.pendingAt = null;
    this.pending = [];
    this.frames = [];
  }
  sample(frame, now, confirmationMs = 0) {
    if (!Number.isFinite(frame.x) || !Number.isFinite(now)) return false;
    if (this.startedAt === null) {
      // A visitor filming a stationary monkey is also a replayable encounter.
      // Camera tracking validity is checked by the caller before sampling.
      const filming=frame.car?.phase==='stopped'&&frame.car.filming;
      if (!filming&&!hasMotion(frame, this.originX)) {
        this.pendingAt = null;
        this.pending = [];
        return false;
      }
      if (this.pendingAt === null) this.pendingAt = now;
      this.pending.push({ ...frame, t: now - this.pendingAt });
      if (now - this.pendingAt < confirmationMs) return false;
      this.startedAt = this.pendingAt;
      this.frames = this.pending;
      this.pending = [];
    } else if (now > this.startedAt + this.frames.at(-1).t) {
      this.frames.push({ ...frame, t: now - this.startedAt });
    }
    return true;
  }
  get duration() { return (this.frames.at(-1)?.t ?? 0) / 1000; }
  frameAt(seconds) {
    if (!this.frames.length) return null;
    const time = Math.max(0, seconds) * 1000;
    let low = 0, high = this.frames.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (this.frames[middle].t <= time) low = middle;
      else high = middle - 1;
    }
    const frame = this.frames[low], next = this.frames[low + 1];
    if (!next) return frame;
    const progress = Math.max(0, Math.min(1, (time - frame.t) / (next.t - frame.t)));
    return { ...frame, x: frame.x + (next.x - frame.x) * progress,
      car:frame.car&&next.car&&next.car.id===frame.car.id?{...frame.car,x:frame.car.x+(next.car.x-frame.car.x)*progress}:frame.car,
      roadDistance:Number.isFinite(frame.roadDistance)&&Number.isFinite(next.roadDistance)?frame.roadDistance+(next.roadDistance-frame.roadDistance)*progress:frame.roadDistance,
      character:interpolateCharacter(frame.character,next.character,progress),motion:interpolateMotion(frame.motion,next.motion,progress),hands:interpolateHands(frame.hands,next.hands,progress) };
  }
}
