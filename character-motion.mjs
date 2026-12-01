import {onMap} from './terrain.mjs';
// Simulation owns action timing. The renderer and replay only consume snapshots.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>(t=clamp(t,0,1))*t*(3-2*t);
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const HORIZONTAL_SPEED_SCALE=.5;
export const ACTION_TIMING=Object.freeze({trade:{duration:1.15,contact:.62},grab:{duration:1.15,contact:.62},pick:{duration:1.15,contact:.62},sniff:{duration:1.5,contact:.72},eat:{duration:1.15,contact:.72},drop:{duration:.8,contact:.46}});
export class CharacterMotion {
  constructor(x=-2.76,z=3.35) {
    this.y=0;this.perch=null;this.climbMove=null;this.climbBlend=0;this.climbBeat=0;this.jump=null;
    this.x=x;this.z=z;this.yaw=Math.PI;this.phase=0;this.speed=0;this.stand=0;
    this.time=0;this.lastTime=null;this.action=null;this.serial=0;
    this.walking=false;this.moveYaw=this.yaw;this.headingX=x;this.headingZ=z;
  }
  begin(kind,item,hand,now) {
    if(this.action||this.jump||!item||!ACTION_TIMING[kind])return false;
    const target={x:(item.x-.5)*12,z:item.z,y:item.y??.2};
    let destination={x:this.x,z:this.z},approach=0;
    if(item.treeIndex!=null&&kind==='pick')approach=.18;
    else if(kind==='pick'||kind==='grab') {
      const dx=target.x-this.x,dz=target.z-this.z,d=Math.hypot(dx,dz);
      const offset=.68;
      const direction=d>.001?{x:dx/d,z:dz/d}:{x:Math.sin(this.yaw),z:Math.cos(this.yaw)};
      destination={x:target.x-direction.x*offset,z:target.z-direction.z*offset};
      if(kind==='grab')destination={x:target.x,z:target.z+.68};
      destination.x=onMap(destination.x);destination.z=onMap(destination.z);
      approach=Math.max(.18,Math.hypot(destination.x-this.x,destination.z-this.z)/2.2);
    }
    this.action={id:++this.serial,kind,hand:hand==='left'?'left':'right',item:{...item},
      target,start:{x:this.x,z:this.z},destination,approach,startedAt:now,contacted:false};
    return true;
  }
  cancel(){this.action=null;}
  update(now,{x=this.x,z=this.z,held=false,tracked=false,facing=null,turnRate=0,manualHeading=false,travelSpeed=null}={}) {
    const dt=this.lastTime===null?0:clamp((now-this.lastTime)/1000,0,.1);this.lastTime=now;this.time+=dt;
    const beforeX=this.x,beforeZ=this.z;let event=null;
    const facingYaw=()=>facing&&Number.isFinite(facing.x)&&Number.isFinite(facing.z)?
      Math.atan2(facing.x-this.x,facing.z-this.z):null;
    const a=this.action;
    if(a) {
      this.walking=false;
      const elapsed=Math.max(0,(now-a.startedAt)/1000),timing=ACTION_TIMING[a.kind];
      const travel=a.approach?smooth(elapsed/a.approach):1;
      if(a.approach&&elapsed<a.approach) {
        this.x=a.start.x+(a.destination.x-a.start.x)*travel;
        this.z=a.start.z+(a.destination.z-a.start.z)*travel;
      }else{this.x=a.destination.x;this.z=a.destination.z;}
      const yaw=(a.approach||a.kind==='trade')&&!a.contacted?Math.atan2(a.target.x-this.x,a.target.z-this.z):facingYaw();
      if(yaw!==null) {
        this.yaw+=angleDelta(this.yaw,yaw)*(1-Math.exp(-dt*10));
      }
      if(!a.contacted&&elapsed>=a.approach+timing.contact) {
        a.contacted=true;event={type:'contact',kind:a.kind,item:a.item,hand:a.hand};
      }
      a.progress=clamp((elapsed-a.approach)/timing.duration,0,1);
      a.approaching=elapsed<a.approach;
      if(elapsed>=a.approach+timing.duration){this.action=null;if(!event)event={type:'finished',kind:a.kind};}
      this.moveYaw=this.yaw;this.headingX=this.x;this.headingZ=this.z;
    }else {
      const dx=x-this.x,dz=z-this.z,d=Math.hypot(dx,dz);
      // Camera positions fluctuate even when the person is stationary. Use a
      // larger threshold to start moving than to stop; keyboard stays precise.
      this.walking=d>(tracked?(this.walking?.045:.14):.002);
      const scaledDistance=travelSpeed===null?Math.hypot(dx/HORIZONTAL_SPEED_SCALE,dz):d;
      const travel=scaledDistance?Math.min(1,dt*(travelSpeed??(held?1.9:3.5))/scaledDistance):0;
      if(this.walking){this.x+=dx*travel;this.z+=dz*travel;}
      else{this.headingX=this.x;this.headingZ=this.z;}
    }
    const distance=Math.hypot(this.x-beforeX,this.z-beforeZ),velocity=dt?distance/dt:0;
    this.speed+=(velocity-this.speed)*(1-Math.exp(-dt*12));
    this.phase+=distance/(held?.72:.98)*Math.PI*2;
    if(!a) {
      // Infer tracked headings from meaningful net travel, not a one-frame
      // difference whose direction can circle endlessly around tracking noise.
      const hx=this.x-this.headingX,hz=this.z-this.headingZ;
      if(!manualHeading&&this.walking&&distance>0&&(!tracked||Math.hypot(hx,hz)>.07)){
        this.moveYaw=tracked?Math.atan2(hx,hz):Math.atan2(this.x-beforeX,this.z-beforeZ);
        this.headingX=this.x;this.headingZ=this.z;
      }
      const visitorYaw=facingYaw();
      if(visitorYaw!==null&&(!this.walking||held))this.moveYaw=visitorYaw;
      if(turnRate||manualHeading) {
        this.yaw+=turnRate*dt;
        this.moveYaw=this.yaw;
      } else {
        const turn=angleDelta(this.yaw,this.moveYaw);
        this.yaw+=Math.abs(turn)<.001?turn:turn*(1-Math.exp(-dt*11));
      }
    }
    // Keep the recorded posture quadrupedal in every state. Stopping or
    // changing food ownership must not trigger a whole-body posture transition.
    this.stand=0;
    return event;
  }
  snapshot() {
    const a=this.action;
    return {x:this.x,y:this.y,z:this.z,support:this.perch?.kind??null,supportTree:this.perch?.index??null,
      climbBlend:this.climbBlend,climbBeat:this.climbBeat,jumpBlend:this.jump?Math.sin(Math.PI*this.jump.elapsed/this.jump.duration):0,
      yaw:this.yaw,phase:this.phase,speed:this.speed,stand:this.stand,time:this.time,
      action:a?{id:a.id,kind:a.kind,hand:a.hand,item:{...a.item},target:{...a.target},
        progress:a.progress??0,approaching:!!a.approaching,contacted:a.contacted}:null};
  }
}
export function interpolateCharacter(a,b,t) {
  if(!a||!b)return a??b;
  const r={...a};
  for(const k of ['x','z','phase','speed','stand','time'])r[k]=a[k]+(b[k]-a[k])*t;
  for(const k of ['y','climbBlend','climbBeat','jumpBlend'])r[k]=(a[k]??0)+((b[k]??0)-(a[k]??0))*t;
  r.yaw=a.yaw+angleDelta(a.yaw,b.yaw)*t;
  if(a.action&&b.action?.id===a.action.id)r.action={...a.action,progress:a.action.progress+(b.action.progress-a.action.progress)*t};
  return r;
}
