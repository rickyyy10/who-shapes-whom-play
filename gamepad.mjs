import {travelTarget} from './terrain.mjs';

const STICK_DEAD_ZONE=.16;
function stickAmount(length) {
  return Math.max(0,(Math.min(1,length)-STICK_DEAD_ZONE)/(1-STICK_DEAD_ZONE));
}
function stick(axes,offset) {
  const x=Number.isFinite(axes[offset])?axes[offset]:0;
  const y=Number.isFinite(axes[offset+1])?axes[offset+1]:0;
  const length=Math.hypot(x,y);
  const scale=length?stickAmount(length)/length:0;
  if(!scale)return {x:0,y:0};
  return {x:x*scale,y:y*scale};
}

export function padTravelTarget(character,move,azimuth,seconds,running,held) {
  const c=Math.cos(azimuth),s=Math.sin(azimuth);
  return travelTarget(character,c*move.x+s*move.y,c*move.y-s*move.x,seconds,running,held);
}

export function rumbleMotor(pad) {
  return [pad?.vibrationActuator,...(pad?.hapticActuators??[])].find(motor=>
    typeof motor?.playEffect==='function'&&(!motor.effects||motor.effects.includes('dual-rumble')));
}

class TriggerPress {
  constructor(){this.started=null;this.used=false;}
  sample(down,now,usedAsModifier=false) {
    if(down) {
      this.started??=now;
      this.used||=usedAsModifier;
      return now-this.started>=250?'hold':null;
    }
    const tap=this.started!==null&&!this.used&&now-this.started<250;
    this.started=null;this.used=false;
    return tap?'tap':null;
  }
}

export class PadInput {
  constructor(){this.reset();}
  reset(){this.pad=null;this.armed=false;this.previous=[];this.waitForMoveRelease=false;
    this.leftTrigger=new TriggerPress();this.rightTrigger=new TriggerPress();}
  sample(pads,now=performance.now()) {
    const standard=Array.from(pads).filter(p=>p?.connected&&p.mapping==='standard');
    const pad=standard.find(p=>p.index===this.pad?.index&&p.id===this.pad?.id)??standard[0]??null;
    const changed=pad?.index!==this.pad?.index||pad?.id!==this.pad?.id;
    if(changed)this.reset();
    this.pad=pad;
    const held=pad?pad.buttons.map(button=>button.pressed):[];
    const move=stick(pad?.axes??[],0),look=stick(pad?.axes??[],2);
    if(!move.x&&!move.y)this.waitForMoveRelease=false;
    if(!this.armed&&pad&&!held.some(Boolean)&&!move.x&&!move.y&&!look.x&&!look.y)this.armed=true;
    const pressed=held.map((down,i)=>this.armed&&down&&!this.previous[i]);
    const left=this.leftTrigger.sample(this.armed&&held[6],now,held[4]||held[5]||held[12]||held[13]||held[14]||held[15]);
    const right=this.rightTrigger.sample(this.armed&&held[7],now);
    this.previous=held;
    const vertical=pad?.axes[1];
    const climbAxis=this.armed&&Number.isFinite(vertical)&&Math.abs(vertical)>STICK_DEAD_ZONE
      ?-Math.sign(vertical)*stickAmount(Math.abs(vertical)):0;
    return {pad,changed,ready:this.armed,pressed,held:this.armed?held:[],leftTap:left==='tap',rightTap:right==='tap',running:right==='hold',
      move:this.armed&&!this.waitForMoveRelease?move:{x:0,y:0},look:this.armed?look:{x:0,y:0},climbAxis};
  }
}

const effects={
  test:[700,.85,.7],pick:[85,.14,.3],grab:[130,.28,.45],eat:[105,.18,.34],
  impact:[480,1,.78],held:[200,.68,.38],warning:[370,.95,.7],
};
export class PadRumble {
  constructor(){this.bind(null);}
  bind(motor) {
    this.stop();this.motor=motor;this.failed=false;this.error='';
  }
  stop() {
    // Invalidate pending browser responses when the active controller changes.
    this.serial=(this.serial??0)+1;
    try {this.motor?.reset?.()?.catch?.(()=>{});} catch {}
    this.pattern=null;this.nextPulse=0;this.until=0;this.effect=null;
  }
  async play(kind,now,duration=effects[kind][0]) {
    if(!this.motor)return false;
    if(this.effect==='impact'&&now<this.until&&kind!=='impact')return false;
    const serial=++this.serial;
    this.effect=kind;this.until=now+duration;
    const [,strongMagnitude,weakMagnitude]=effects[kind];
    try {
      const result=await this.motor.playEffect('dual-rumble',{duration,startDelay:0,strongMagnitude,weakMagnitude});
      if(result==='preempted')return false;
      const ok=result==='complete';
      if(serial===this.serial){this.failed=!ok;if(ok)this.error='';}
      return ok;
    } catch(error) {if(serial===this.serial){this.failed=true;this.error=error?.message||'震动指令发送失败';}return false;}
  }
  update(held,warningUntil,now) {
    const next=warningUntil>now?'warning':held?'held':null;
    if(next!==this.pattern) {
      if(this.effect===this.pattern&&this.pattern&&now<this.until)this.stop();
      this.pattern=next;this.nextPulse=now;
    }
    if(next&&now>=this.nextPulse&&now>=this.until) {
      this.nextPulse=now+(next==='warning'?600:1200);
      void this.play(next,now,next==='warning'?Math.min(370,warningUntil-now):200);
    }
  }
}
