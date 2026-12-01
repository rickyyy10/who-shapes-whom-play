import {travelTarget} from './terrain.mjs';

const TURN_RADIANS_PER_SECOND=Math.PI/3;

export function keyboardTurnDirection(keys) {
  const left=keys.has('left')||keys.has('turnLeft');
  const right=keys.has('right')||keys.has('turnRight');
  return Number(left)-Number(right);
}

export class KeyboardControls {
  constructor() {
    this.held=new Set();
    this.sources=new Map();
    this.pendingTurn=0;
  }
  press(control,source=control) {
    this.sources.set(source,control);
    if(this.held.has(control))return;
    const previous=keyboardTurnDirection(this.held);
    this.held.add(control);
    const direction=keyboardTurnDirection(this.held);
    if(direction!==previous)this.pendingTurn=direction;
  }
  release(control,source=control) {
    this.sources.delete(source);
    for(const active of this.sources.values())if(active===control)return;
    this.held.delete(control);
  }
  clear() {this.sources.clear();this.held.clear();this.pendingTurn=0;}
  frameKeys() {
    const turn=this.pendingTurn;
    this.pendingTurn=0;
    // Even a complete key tap between two renders gets one small turn step.
    if(turn&&!keyboardTurnDirection(this.held)) {
      return new Set([...this.held,turn>0?'turnLeft':'turnRight']);
    }
    return this.held;
  }
}

export function keyboardTravelTarget(character,keys,seconds,held) {
  const drive=Number(keys.has('approach'))-Number(keys.has('retreat'));
  const turnRate=character.action?0:keyboardTurnDirection(keys)*TURN_RADIANS_PER_SECOND;
  // Sample the middle of the frame's turn so moving and steering trace an arc.
  const heading=character.yaw+turnRate*seconds/2;
  const target=travelTarget(character,drive*Math.sin(heading),drive*Math.cos(heading),seconds,keys.has('run'),held);
  return {...target,turnRate,manualHeading:true};
}
