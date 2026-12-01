import {LANE_Z} from './terrain.mjs';

// World-space dimensions cover the estate car's bumpers and tyres plus
// the projected footprint of the monkey in its current orientation.
function clearance(yaw=0) {
  const s=Math.abs(Math.sin(yaw)), c=Math.abs(Math.cos(yaw));
  return {x:1.72+Math.hypot(.42*c,.59*s),z:.73+Math.hypot(.42*s,.59*c)};
}

// Intersect both intervals on the same timeline. Two paths that cross at
// different times do not collide. Coordinates are relative to the car.
function contactTime(x,z,dx,dz,box) {
  let enter=0,exit=1;
  for(const [p,d,half] of [[x,dx,box.x],[z,dz,box.z]]) {
    if(Math.abs(d)<1e-9) {
      if(Math.abs(p)>half)return null;
    } else {
      const a=(-half-p)/d,b=(half-p)/d;
      enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    }
  }
  return enter<=exit ? enter : null;
}

export function outsideParkedCar(from,to,carX) {
  const box=clearance(to.yaw);
  const dx=to.x-from.x,dz=to.z-from.z;
  const x=from.x-carX,z=from.z-LANE_Z;
  // If already penetrating inside the vehicle hull, eject along the shallowest axis.
  if(Math.abs(x)<box.x-.002 && Math.abs(z)<box.z-.002) {
    if(box.x-Math.abs(x)<box.z-Math.abs(z)) {
      return {x:carX+(x>=0?1:-1)*(box.x+.004),z:to.z};
    }
    return {x:to.x,z:LANE_Z+(z>=0?1:-1)*(box.z+.004)};
  }
  // At contact allow the monkey to back out, or walk along the body.
  if(Math.abs(x)<=box.x+.002 && Math.abs(z)<=box.z+.002) {
    if(box.x-Math.abs(x)<box.z-Math.abs(z)) {
      return {x:dx*Math.sign(x)<0?from.x:to.x,z:to.z};
    }
    return {x:to.x,z:dz*Math.sign(z)<0?from.z:to.z};
  }
  const t=contactTime(x,z,dx,dz,box);
  if(t===null)return to;
  const f=Math.max(0,t-.001);
  return {x:from.x+dx*f,z:from.z+dz*f};
}

// Move the animal a short distance away from the point of contact while
// the driver is braking. Both use the direction of the actual impact.
export function recoilTarget(monkey,hit) {
  return {x:monkey.x+hit.direction*Math.min(.85,hit.speed*.14),
    z:LANE_Z+hit.side*(clearance(monkey.yaw).z+.18)};
}

export class RoadTraffic {
  constructor({reaction=.62,deceleration=5.1,sight=9}={}) {
    this.reaction=reaction;this.deceleration=deceleration;this.sight=sight;
    this.phase='clear';this.velocity=0;this.delay=0;this.clearTime=0;
    this.previous=null;this.impactDirection=0;
  }

  park() {
    this.velocity=0;this.phase='parked';this.impactDirection=0;this.clearTime=0;
  }

  driverSpeed(cruise,hazard,dt,events) {
    if(this.phase==='clear')this.velocity=cruise;
    if(hazard && (this.phase==='clear'||this.phase==='resuming')) {
      if(this.velocity>.05) {
        this.phase='reacting';
        this.delay=this.reaction;
      } else {
        this.phase='waiting';
        this.clearTime=0;
        events.push({type:'traffic-wait'});
      }
    }
    if(this.phase==='reacting') {
      this.delay-=dt;
      if(!hazard)this.phase='resuming';
      else if(this.delay<=0) {
        this.phase='braking';
        events.push({type:'traffic-brake'});
      }
    }

    let next=this.velocity;
    if(this.phase==='braking'||this.phase==='impact') {
      next=Math.max(0,this.velocity-this.deceleration*dt);
      if(this.phase==='braking' && !hazard)this.phase='resuming';
      else if(next===0) {
        this.phase='waiting';this.clearTime=0;
        events.push({type:'traffic-wait'});
      }
    }
    if(this.phase==='waiting') {
      next=0;
      this.clearTime=hazard?0:this.clearTime+dt;
      const waitAfterClear=this.impactDirection ? 4 : .8;
      if(this.clearTime>=waitAfterClear) {
        this.phase='resuming';this.impactDirection=0;
        events.push({type:'traffic-resume'});
      }
    }
    if(this.phase==='resuming') {
      next=Math.min(cruise,next+2.6*dt);
      if(next>=cruise)this.phase='clear';
    }
    return next;
  }

  advance(x,requested,seconds,monkey,events) {
    const previous=this.previous??monkey;
    this.previous={x:monkey.x,z:monkey.z};
    if(!requested) {
      this.park();
      return x;
    }
    if(this.phase==='parked')this.phase='resuming';
    const box=clearance(monkey.yaw);
    const steps=Math.max(1,Math.ceil(seconds*40)), dt=seconds/steps;
    const dx=(monkey.x-previous.x)/steps,dz=(monkey.z-previous.z)/steps;
    const direction=Math.sign(requested),cruise=Math.abs(requested);
    const stoppingRange=cruise*this.reaction+cruise*cruise/(2*this.deceleration)+1;
    for(let i=0;i<steps;i++) {
      const px=previous.x+i*dx-x, pz=previous.z+i*dz-LANE_Z;
      const ahead=px*direction, gap=ahead-box.x;
      const horizon=Math.min(.55,Math.max(0,gap)/cruise);
      const projectedZ=pz+(dt?dz/dt:0)*horizon;
      const inPath=Math.abs(pz)<=box.z+.08 || (Math.sign(pz)*projectedZ<=box.z && pz*(projectedZ-pz)<0);
      const hazard=inPath && ahead>=-box.x && gap<=Math.min(stoppingRange,this.sight);
      const next=this.driverSpeed(cruise,hazard,dt,events);
      const move=(this.impactDirection||direction)*(this.velocity+next)*.5*dt;
      const hit=!this.impactDirection && Math.abs(move)>1e-8 ? contactTime(px,pz,dx-move,dz,box) : null;
      if(hit!==null) {
        const speed=this.velocity+(next-this.velocity)*hit;
        const remaining=dt*(1-hit);
        this.velocity=Math.max(0,speed-this.deceleration*remaining);
        x+=move*hit+direction*(speed+this.velocity)*.5*remaining;
        this.phase='impact';this.impactDirection=direction;this.clearTime=0;
        const side=Math.sign(pz+dz*hit)||Math.sign(dz)||1;
        events.push({type:'traffic-impact',speed,direction,side,
          damage:Math.min(100,Math.max(1,Math.round(4*speed+1.45*speed*speed)))});
      } else {
        x+=move;this.velocity=next;
      }
    }
    return x;
  }
}
