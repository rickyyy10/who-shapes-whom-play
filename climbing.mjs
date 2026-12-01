import {LANE_Z,MAP_LIMIT,worldX} from './terrain.mjs';
import {GUARDRAILS,TREE_COLLIDERS,treeBranch,resolveMonkeyCollisions,overlapsStaticObstacle,MONKEY_RADIUS} from './world-colliders.mjs?v=62';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const mix=(a,b,t)=>a+(b-a)*t;
export const perchNames={tree:'树枝',rail:'护栏',car:'车顶'};

const trees=TREE_COLLIDERS.map((tree,index)=>{
  const {direction,length,height}=treeBranch(tree);
  const z=tree.z+direction*(length-.27);
  const base=tree.z+direction*(tree.radius+MONKEY_RADIUS),tip=tree.z+direction*length;
  const halfWidth=.18*tree.sc;
  return {kind:'tree',index,tree,x:tree.x,z,y:height,
    minX:tree.x-halfWidth,maxX:tree.x+halfWidth,minZ:Math.min(base,tip),maxZ:Math.max(base,tip)};
}).filter(p=>[p.x,p.z,p.tree.z].every(n=>Math.abs(n)<MAP_LIMIT-.55));
const rails=GUARDRAILS.map(r=>({kind:'rail',minX:r.start,maxX:r.end,minZ:r.z-r.radius,maxZ:r.z+r.radius,z:r.z,y:r.height}));

export function nearestPerch(c,car) {
  let best=null,dist=Infinity;
  function offer(p,d,reach) {if(d<=reach&&d<dist){best=p;dist=d;}}
  for(const p of trees) {
    const dx=c.x-p.tree.x,dz=c.z-p.tree.z;
    if(Math.abs(dx)<2.1&&Math.abs(dz)<2.1)offer(p,Math.hypot(dx,dz)-p.tree.radius,1.14);
  }
  for(const p of rails)offer(p,Math.hypot(c.x-clamp(c.x,p.minX,p.maxX),c.z-p.z)-.14,1.06);
  if(car&&!car.finished&&car.stationary()&&Math.abs(car.traffic.velocity)<.03) {
    const x=worldX(car.x),z=car.laneZ??LANE_Z;
    const d=Math.hypot(Math.max(0,Math.abs(c.x-x)-1.68),Math.max(0,Math.abs(c.z-z)-.68));
    // The roof cap is 2.26 by 1.12, offset towards the rear of the car.
    offer({kind:'car',id:car.id,minX:x+.22-1.13,maxX:x+.22+1.13,minZ:z-.56,maxZ:z+.56,corner:.24,y:1.50},d,1.15);
  }
  return best;
}

export function onSurface(perch,target) {
  let x=clamp(target.x,perch.minX,perch.maxX),z=clamp(target.z,perch.minZ,perch.maxZ);
  const r=perch.corner;
  if(r) {
    const cx=clamp(x,perch.minX+r,perch.maxX-r),cz=clamp(z,perch.minZ+r,perch.maxZ-r);
    const distance=Math.hypot(x-cx,z-cz);
    if(distance>r){x=cx+(x-cx)*r/distance;z=cz+(z-cz)*r/distance;}
  }
  return {...target,x,z};
}

export function landingSpot(c,actors) {
  const p=c.perch;
  const side=Math.cos(c.yaw)>=0?1:-1;
  let choices;
  if(p.kind==='rail')choices=[side,-side].map(s=>({x:c.x,z:p.z+s*.94}));
  else if(p.kind==='car')choices=[{x:c.x,z:(actors.car?.laneZ??LANE_Z)+1.68}];
  else choices=[{x:c.x,z:c.z+treeBranch(p.tree).direction*.84}];
  if(c.climbOrigin)choices.push(c.climbOrigin);
  for(const point of choices) {
    const resolved=resolveMonkeyCollisions(point,point,c.yaw,actors);
    if(!overlapsStaticObstacle(resolved.x,resolved.z,MONKEY_RADIUS-.002))return {...resolved,y:0};
  }
  return null;
}

const JUMP_LIFT=2.7,GRAVITY=12;

export function jumpIfOffSurface(c,before,actors) {
  const p=c.perch;
  if(!p||c.climbMove||c.jump||c.action)return false;
  const dx=c.x-before.x,dz=c.z-before.z,length=Math.hypot(dx,dz);
  if(!length)return false;
  const edge=onSurface(p,{x:c.x,z:c.z});
  if(Math.hypot(c.x-edge.x,c.z-edge.z)<1e-7)return false;
  c.x=edge.x;c.z=edge.z;
  const reach=p.kind==='car'?1.85:1.15;
  const yaw=Math.atan2(dx,dz);
  const ahead={x:c.x+dx/length*reach,z:c.z+dz/length*reach};
  const to=resolveMonkeyCollisions(ahead,ahead,yaw,actors);
  if(overlapsStaticObstacle(to.x,to.z,MONKEY_RADIUS-.002)||(to.x-c.x)*dx+(to.z-c.z)*dz<=0)return false;
  c.jump={x:c.x,y:c.y,z:c.z,to,yaw:c.yaw,turn:Math.atan2(Math.sin(yaw-c.yaw),Math.cos(yaw-c.yaw)),
    elapsed:0,duration:(JUMP_LIFT+Math.sqrt(JUMP_LIFT**2+2*GRAVITY*c.y))/GRAVITY};
  return true;
}

export function stepJumpDown(c,actors,now,seconds) {
  const j=c.jump;
  c.update(now,{manualHeading:true});
  j.elapsed=Math.min(j.duration,j.elapsed+seconds);
  const t=j.elapsed/j.duration;
  c.x=mix(j.x,j.to.x,t);c.z=mix(j.z,j.to.z,t);
  c.y=Math.max(0,j.y+JUMP_LIFT*j.elapsed-GRAVITY*j.elapsed**2/2);
  c.yaw=j.yaw+j.turn*Math.min(1,t*3);c.moveYaw=c.yaw;
  if(t===1) {
    // Visitors can move into the chosen landing spot while the monkey is in flight.
    const ground=resolveMonkeyCollisions(j.to,j.to,c.yaw,actors);
    c.x=ground.x;c.z=ground.z;c.y=0;
    c.jump=null;c.perch=null;c.climbOrigin=null;
  }
  c.headingX=c.x;c.headingZ=c.z;
}

// Accumulate held time between input events, including taps shorter than a frame.
const MIN_TAP_MS=60;
const CLIMB_SPEED=1.05;

export class ClimbControls {
  constructor(){this.sources=new Map();this.clear();}
  clear() {
    this.sources.clear();this.direction=0;this.pending=0;this.at=0;this.started=0;
  }
  accrue(now) {
    this.pending+=this.direction*clamp(now-this.at,0,100);
    this.at=Math.max(this.at,now);
  }
  set(source,direction,now) {
    if((this.sources.get(source)??0)===direction)return;
    this.accrue(now);
    if(direction)this.sources.set(source,direction);else this.sources.delete(source);
    const directions=new Set(this.sources.values());
    const next=Number(directions.has(1))-Number(directions.has(-1));
    if(this.direction===next)return;
    if(this.direction&&!this.sources.size) {
      this.pending+=this.direction*Math.max(0,MIN_TAP_MS-(now-this.started));
    }
    this.direction=next;this.started=now;
  }
  tap(direction){this.pending+=direction*MIN_TAP_MS;}
  read(now) {
    this.accrue(now);
    const seconds=this.pending/1000;this.pending=0;
    return seconds;
  }
}

function beginClimb(c,car,walker,ascending) {
  if(c.action||ascending===!!c.perch)return false;
  const p=c.perch??nearestPerch(c,car);
  if(!p)return false;
  const bottom=ascending?{x:c.x,z:c.z,y:0}:landingSpot(c,{car,walker});
  if(!bottom)return false;
  let top={x:c.x,z:c.z};
  if(ascending) {
    if(p.kind==='tree')top={x:p.x,z:p.z};
    else if(p.kind==='rail')top={x:clamp(c.x,p.minX+.24,p.maxX-.24),z:p.z};
    else top={x:clamp(c.x,p.minX+.3,p.maxX-.3),z:clamp(c.z,p.minZ+.3,p.maxZ-.3)};
  }
  if(ascending){c.climbOrigin=bottom;c.perch=p;}
  c.climbMove={bottom,top,startYaw:c.yaw,fromGround:ascending,progress:ascending?0:1};
  return true;
}

// Both directions use the same path. Reversing or releasing halfway never
// changes the anchor, and reaching an endpoint consumes the remaining input.
export function stepClimb(c,car,walker,now,signedSeconds) {
  if(c.jump)return false;
  if(!c.climbMove&&(!signedSeconds||!beginClimb(c,car,walker,signedSeconds>0)))return false;
  c.update(now,{manualHeading:true});
  if(!signedSeconds)return true;
  const move=c.climbMove,{bottom,top,fromGround}=move,p=c.perch;
  const t=clamp(move.progress+signedSeconds*CLIMB_SPEED/p.y,0,1);
  move.progress=t;
  const ease=t*t*(3-2*t);
  c.x=mix(bottom.x,top.x,ease);c.z=mix(bottom.z,top.z,ease);
  if(fromGround&&p.kind==='tree') {
    const tree=p.tree,angle=Math.atan2(bottom.x-tree.x,bottom.z-tree.z);
    const destAngle=Math.atan2(top.x-tree.x,top.z-tree.z);
    const turn=Math.atan2(Math.sin(destAngle-angle),Math.cos(destAngle-angle));
    const r=mix(Math.hypot(bottom.x-tree.x,bottom.z-tree.z),Math.hypot(top.x-tree.x,top.z-tree.z),ease);
    c.x=tree.x+Math.sin(angle+turn*ease)*r;c.z=tree.z+Math.cos(angle+turn*ease)*r;
  }
  c.y=t*p.y;c.climbBlend=Math.sin(Math.PI*t);c.climbBeat=c.y*Math.PI*2.5;
  const yaw=Math.atan2(top.x-bottom.x,top.z-bottom.z);
  c.yaw=move.startYaw+Math.atan2(Math.sin(yaw-move.startYaw),Math.cos(yaw-move.startYaw))*(fromGround?ease:1-ease);
  c.moveYaw=c.yaw;c.headingX=c.x;c.headingZ=c.z;
  if(t===0||t===1) {
    const end=t===0?bottom:top;
    c.x=end.x;c.z=end.z;c.climbMove=null;c.climbBlend=0;
    if(t===0){c.perch=null;c.climbOrigin=null;}
  }
  return true;
}
