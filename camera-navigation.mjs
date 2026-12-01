import {travelTarget} from './terrain.mjs';

const HOLD_MS=220;
export const FRAME_TIMEOUT_MS=280;
// MediaPipe returns unmirrored coordinates. The middle third owns both dividing lines.
function palmZone(hand,now) {
  if(!hand?.spread||!Number.isFinite(hand.seen)||now-hand.seen>FRAME_TIMEOUT_MS)return null;
  const {x,y}=hand.center??{};
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return null;
  if(x>2/3)return 'left';
  if(x<1/3)return 'right';
  return 'center';
}

function travelCommand(a,b) {
  if(!a||!b)return null;
  if(a==='center'&&b==='center')return 'forward';
  if(a==='center')return b;
  if(b==='center')return a;
  return null;
}

export function pairedPalmCommand(hands,now) {
  return travelCommand(palmZone(hands.left,now),palmZone(hands.right,now));
}

// Distances are fractions of the camera image height. Track the extreme of
// each stroke so a slow, deliberate sweep works as well as a fast one.
const STROKE_HEIGHT=.07, STILL_HEIGHT=.018, STILL_MS=500;
const PAIR_WINDOW_MS=320, CLIMB_STEP_MS=240;
class PalmStroke {
  constructor(y) {
    this.anchor=this.extreme=y;
    this.direction=0;this.movedAt=this.turnedAt=-Infinity;
  }
  observe(y,now) {
    if(now-this.movedAt>STILL_MS&&Number.isFinite(this.movedAt)) {
      this.direction=0;this.extreme=this.anchor;this.movedAt=this.turnedAt=-Infinity;
    }
    if(Math.abs(y-this.anchor)>=STILL_HEIGHT) {
      this.anchor=y;this.movedAt=now;
    }
    const delta=y-this.extreme;
    if(this.direction&&delta*this.direction>=0) {
      this.extreme=y;
    }else if(Math.abs(delta)>=STROKE_HEIGHT) {
      if(this.direction)this.turnedAt=now;
      this.direction=Math.sign(delta);this.extreme=y;
    }
  }
}

export class CameraNavigation {
  constructor(){this.reset();}
  reset() {
    this.resetTravel();this.resetClimb();this.lastSample=-Infinity;
  }
  resetTravel() {
    this.command=null;this.candidate=null;this.since=0;this.samples=0;
  }
  resetClimb() {
    this.strokes=null;this.climbStart=this.climbUntil=-Infinity;
  }
  expire(now) {
    if(Number.isFinite(this.lastSample)&&now-this.lastSample>FRAME_TIMEOUT_MS)this.reset();
  }
  palmsMoving(now) {
    return !!this.strokes&&this.strokes.some(stroke=>now-stroke.movedAt<=STILL_MS);
  }
  climbSeconds(now,seconds) {
    const start=Math.max(now-seconds*1000,this.climbStart);
    return Math.max(0,Math.min(now,this.climbUntil)-start)/1000;
  }
  // Only a newly captured hand frame can confirm intent. Rendering at 120 Hz
  // must never turn one confident detection into a sustained gesture.
  observe(hands,capturedAt,receivedAt=capturedAt) {
    this.expire(capturedAt);
    if(capturedAt<=this.lastSample)return;
    this.lastSample=capturedAt;
    // The food gestures tolerate brief gaps in an open palm. Walking requires
    // two palms confirmed open in this image and stops on the first missed one.
    const bothObserved=hands.left?.spreadSeen===capturedAt&&hands.right?.spreadSeen===capturedAt;
    const left=bothObserved&&palmZone(hands.left,capturedAt),right=bothObserved&&palmZone(hands.right,capturedAt);
    if((left==='left'&&right==='right')||(left==='right'&&right==='left')) {
      // Follow screen zones even if the detector swaps anatomical hand labels.
      const palms=left==='left'?[hands.left,hands.right]:[hands.right,hands.left];
      this.strokes??=palms.map(hand=>new PalmStroke(hand.center.y));
      this.strokes.forEach((stroke,i)=>stroke.observe(palms[i].center.y,capturedAt));
      if(this.strokes.every(stroke=>capturedAt-stroke.turnedAt<=PAIR_WINDOW_MS)) {
        if(receivedAt>=this.climbUntil)this.climbStart=receivedAt;
        this.climbUntil=receivedAt+CLIMB_STEP_MS;
        for(const stroke of this.strokes)stroke.turnedAt=-Infinity;
      }
    }else this.resetClimb();
    const next=travelCommand(left,right);
    if(!next)return this.resetTravel();
    if(this.candidate!==next) {
      this.command=null;this.candidate=next;this.since=capturedAt;this.samples=0;
    }
    this.samples++;
    if(this.samples>=3&&capturedAt-this.since>=HOLD_MS)this.command=next;
  }
}

export function navigationTarget(character,command,seconds,held) {
  const step=command==='forward'?.7:0;
  return {...travelTarget(character,step*Math.sin(character.yaw),step*Math.cos(character.yaw),seconds,false,held),
    turnRate:command==='left'?1.05:command==='right'?-1.05:0,manualHeading:true};
}
