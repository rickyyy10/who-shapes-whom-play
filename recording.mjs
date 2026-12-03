import {interpolateCharacter} from './character-motion.mjs?v=66';
import {interpolateMotion} from './motion.mjs?v=8';
import {interpolateHands} from './hand-motion.mjs?v=13.1';
export function hasMotion(frame, originX) {
  if(frame.captureReady===false)return false;
  return frame.leftArm === 'raise' || frame.leftArm === 'reach'
    || frame.rightArm === 'raise' || frame.rightArm === 'reach'
    || frame.leftArm==='move' || frame.rightArm==='move' || frame.motion?.active
    || frame.character?.climbBlend>0 || frame.character?.jumpBlend>0 || !!frame.character?.action || frame.crouch || frame.approach || frame.retreat || !!frame.heldFood || frame.handMotion
    || Math.abs(frame.x - originX) >= .035;
}

// Score only footage within reach of the same occupied car window.
function interactionRank(frame) {
  const car=frame.car;
  if(car?.id==null || !['stopped','observing','braking','reversing'].includes(car.phase)
    || !(car.attention||car.filming||car.throws>0))return 0;
  if(Math.abs((frame.x-car.x)*12)>6.6 || Math.abs(frame.character?.z-(car.laneZ??0))>6.5)return 0;
  const action=frame.character?.action;
  if(action?.item?.vehicleID===car.id && ['pick','eat','sniff','drop'].includes(action.kind))return 4;
  if(frame.waveLeft||frame.waveRight||frame.greetingHand||frame.reach)return 3;
  if(car.throws>0&&!car.filming)return 2;
  return 1;
}

// One timeline for the whole exploration, independent of passing vehicles.
export class ContinuousRecording {
  constructor(originX) {
    this.originX = originX;
    this.startedAt = null;
    this.pendingAt = null;
    this.pending = [];
    this.frames = [];
    this.carRun = null;
    this.carClip = null;
  }
  start(frame,now) {
    if(this.startedAt!==null)return;
    this.startedAt=now;
    const first={...frame,t:0};
    this.frames=[first];
    this.trackCarInteraction(first);
  }
  sample(frame, now, confirmationMs = 0) {
    if (!Number.isFinite(frame.x) || !Number.isFinite(now)) return false;
    if (this.startedAt === null) {
      // A roadside encounter is replayable even when the monkey stands still.
      // Camera tracking validity is checked by the caller before sampling.
      const witness=interactionRank(frame)>0 || frame.car?.filming || ['braking','waiting','impact'].includes(frame.car?.traffic)
        || ['feeding','watching','filming','avoiding'].includes(frame.walker?.phase);
      if (!witness&&!hasMotion(frame, this.originX)) {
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
      for(const captured of this.frames)this.trackCarInteraction(captured);
    } else if (now > this.startedAt + this.frames.at(-1).t) {
      const captured={...frame,t:now-this.startedAt};
      this.frames.push(captured);
      this.trackCarInteraction(captured);
    }
    return true;
  }
  trackCarInteraction(frame) {
    const rank=interactionRank(frame);
    if(!rank){this.carRun=null;return;}
    const id=frame.car.id,t=frame.t/1000;
    let run=this.carRun;
    if(!run||run.id!==id||t-run.end>1){
      run=this.carRun={id,start:t,end:t,anchor:t,rank};
    }
    run.end=t;
    if(rank>run.rank){run.rank=rank;run.anchor=t;}
    const duration=Math.min(12,t-run.start);
    if(duration<0.6)return;
    // Allow a short lead-in to the monkey's response and stay inside this encounter.
    const start=Math.max(run.start,Math.min(run.anchor-3,t-duration));
    const best=this.carClip;
    const sameRun=best?.id===id && best.runStart===run.start;
    if(!best || run.rank>best.rank || (run.rank===best.rank && (duration>best.duration || (sameRun && start>best.start)))){
      this.carClip={id,start,end:start+duration,duration,rank:run.rank,runStart:run.start};
    }
  }
  get duration() { return (this.frames.at(-1)?.t ?? 0) / 1000; }
  frameAt(seconds) {
    if (!this.frames.length) return null;
    const time = Math.max(0, seconds) * 1000;
    let low = 0, high = this.frames.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (this.frames[middle].t <= time+1e-7) low = middle;
      else high = middle - 1;
    }
    const frame = this.frames[low], next = this.frames[low + 1];
    if (!next) return frame;
    const progress = Math.max(0, Math.min(1, (time - frame.t) / (next.t - frame.t)));
    return { ...frame, x: frame.x + (next.x - frame.x) * progress,
      impact:(frame.impact??0)+((next.impact??0)-(frame.impact??0))*progress,
      car:frame.car&&next.car&&next.car.id===frame.car.id?{...frame.car,x:frame.car.x+(next.car.x-frame.car.x)*progress}:frame.car,
      walker:frame.walker&&frame.walker.id===next.walker?.id?{...frame.walker,
        x:frame.walker.x+(next.walker.x-frame.walker.x)*progress,
        z:frame.walker.z+(next.walker.z-frame.walker.z)*progress,
        yaw:frame.walker.yaw+(next.walker.yaw-frame.walker.yaw)*progress,
        phoneLift:(frame.walker.phoneLift??0)+((next.walker.phoneLift??0)-(frame.walker.phoneLift??0))*progress,
        feedLift:(frame.walker.feedLift??0)+((next.walker.feedLift??0)-(frame.walker.feedLift??0))*progress,
        stride:frame.walker.stride+(next.walker.stride-frame.walker.stride)*progress}:frame.walker,
      roadDistance:Number.isFinite(frame.roadDistance)&&Number.isFinite(next.roadDistance)?frame.roadDistance+(next.roadDistance-frame.roadDistance)*progress:frame.roadDistance,
      character:interpolateCharacter(frame.character,next.character,progress),motion:interpolateMotion(frame.motion,next.motion,progress),hands:interpolateHands(frame.hands,next.hands,progress) };
  }
}
