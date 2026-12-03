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
  if(car?.id==null || car.passengerOutside || !['stopped','observing','braking','reversing'].includes(car.phase)
    || !(car.attention||car.filming||car.throws>0))return 0;
  if(Math.abs((frame.x-car.x)*12)>6.6 || Math.abs(frame.character?.z-(car.laneZ??0))>6.5)return 0;
  const action=frame.character?.action;
  if(action?.item?.vehicleID===car.id && ['pick','eat','sniff','drop'].includes(action.kind))return 4;
  if(frame.waveLeft||frame.waveRight||frame.greetingHand||frame.reach)return 3;
  if(car.throws>0&&!car.filming)return 2;
  return 1;
}

function walkerFilming(frame) {
  const w=frame.walker;
  return w?.id!=null && w.phase==='filming' && w.hasPhone!==false && w.phoneLift>=.35
    && Math.hypot((w.x-frame.x)*12,w.z-frame.character?.z)<=(w.fromCarID!=null?15:8);
}

// One timeline for the whole exploration, independent of passing vehicles.
export class ContinuousRecording {
  constructor(originX) {
    this.originX = originX;
    this.startedAt = null;
    this.pendingAt = null;
    this.pending = [];
    this.frames = [];
    this.approaches = new Map();
    this.visitorRun = null;
    this.visitorClip = null;
  }
  start(frame,now) {
    if(this.startedAt!==null)return;
    this.startedAt=now;
    const first={...frame,t:0};
    this.frames=[first];
    this.trackVisitor(first);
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
      for(const captured of this.frames)this.trackVisitor(captured);
    } else if (now > this.startedAt + this.frames.at(-1).t) {
      const captured={...frame,t:now-this.startedAt};
      this.frames.push(captured);
      this.trackVisitor(captured);
    }
    return true;
  }
  trackVisitor(frame) {
    const walkingVisitor=walkerFilming(frame);
    const source=walkingVisitor?'walker':'car';
    let rank=walkingVisitor?2:interactionRank(frame);
    if(!walkingVisitor && frame.car?.response==='拍摄' && frame.car.filming) {
      const distance=Math.hypot((frame.x-frame.car.x)*12,frame.character?.z-frame.car.laneZ);
      rank=distance<=12?2:0;
    }
    const c=frame.character;
    if(rank && (walkingVisitor || frame.car?.filming) && (c?.speed>.15 || c?.climbBlend>0 || c?.support==='tree'
      || c?.action?.item?.treeIndex!=null || (c?.action?.kind==='eat' && c.action.item?.vehicleID==null)))rank=5;
    if(!rank){this.visitorRun=null;return;}
    const id=(walkingVisitor?frame.walker:frame.car).id,t=frame.t/1000;
    let run=this.visitorRun;
    if(!run||run.source!==source||run.id!==id||t-run.end>1){
      run=this.visitorRun={source,id,start:t,end:t,anchor:t,rank};
    }
    run.end=t;
    if(rank>run.rank){run.rank=rank;run.anchor=t;}
    const duration=Math.min(12,t-run.start);
    if(duration<0.6)return;
    // Allow a short lead-in to the monkey's response and stay inside this encounter.
    const start=Math.max(run.start,Math.min(run.anchor-3,t-duration));
    const best=this.visitorClip;
    const sameRun=best?.source===source && best.id===id && best.runStart===run.start;
    if(!best || run.rank>best.rank || (run.rank===best.rank && (duration>best.duration || (sameRun && start>best.start)))){
      this.visitorClip={source,id,start,end:start+duration,duration,rank:run.rank,runStart:run.start};
    }
  }
  noteMovement(source,visitor,before,after,now) {
    if(!visitor || this.startedAt===null)return;
    const key=source+':'+visitor.id;
    let progress=this.approaches.get(key);
    if(progress?.at!=null)return;
    const x=(visitor.x-.5)*12,z=source==='car'?visitor.laneZ:visitor.z;
    const distance=Math.hypot(after.x-x,after.z-z);
    const moved=Math.hypot(after.x-before.x,after.z-before.z);
    // Use the same visitor position for both measurements: their motion alone cannot count.
    const closing=Math.hypot(before.x-x,before.z-z)-distance;
    if(distance>5.5 || !moved || closing<moved*.65)return;
    if(!progress || now-progress.last>350)progress={distance:0};
    progress.distance+=closing;
    progress.last=now;
    if(progress.distance>=.3)progress.at=(now-this.startedAt)/1000;
    this.approaches.set(key,progress);
  }
  voiceOffset(clip) {
    const time=this.approaches.get(clip.source+':'+clip.id)?.at;
    return time!=null && time<clip.end ? Math.max(0,time-clip.start) : Infinity;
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
