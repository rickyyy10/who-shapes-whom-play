import {VehicleFoodPlan} from './vehicle-food-plan.mjs?v=33';
export const VEHICLE_RULES=Object.freeze({maxEncounters:5,nonStoppingEncounter:3,nearRoadZ:2.9,farChance:.5,nearChance:.8,waitMs:16000,repeatDelayMs:1200,maxThrows:5});
export const stoppingChance=z=>Number.isFinite(z)&&z<=VEHICLE_RULES.nearRoadZ?VEHICLE_RULES.nearChance:VEHICLE_RULES.farChance;
export const encounterDue=(state,now)=>['monkey','exhausted'].includes(state.mode)&&!state.car&&
  now>=state.nextEncounterAt&&state.round<VEHICLE_RULES.maxEncounters;

export class VehicleEncounter {
  constructor(id,{random=Math.random,previousEncounters=[],foodPlan=new VehicleFoodPlan()}={}) {
    this.id=id;this.random=random;this.x=1.18;this.speed=.24;
    this.foodPlan=foodPlan;
    this.forcedPass=id===VEHICLE_RULES.nonStoppingEncounter;
    // Only vehicles allowed to stop can cover missing food types. The fixed
    // passing visitor must never be overridden by either stop guarantee.
    const remainingStops=VEHICLE_RULES.maxEncounters-id+1-(id<=VEHICLE_RULES.nonStoppingEncounter?1:0);
    this.guaranteedStop=!this.forcedPass&&(foodPlan.needsStop(remainingStops)||
      (id===VEHICLE_RULES.maxEncounters&&!previousEncounters.some(e=>e.response==='投喂')));
    this.phase='moving';this.resolved=false;this.response=null;this.attention=false;this.hasFood=true;
    this.filming=false;this.filmingAt=Infinity;this.departAt=Infinity;this.nextThrowAt=Infinity;
    this.waitingFoodID=null;this.throws=0;this.finished=false;this.leaveReason=null;
  }
  throwFood(now,{playerX,playerZ,food}) {
    if(this.phase!=='stopped'||this.throws>=VEHICLE_RULES.maxThrows)return null;
    const final=this.throws===VEHICLE_RULES.maxThrows-1;
    const type=final?'meat':this.foodPlan.choose(this.random);
    const item=food.toss(type,playerX,playerZ,this.x,now,this.id);
    this.foodPlan.record(type);
    this.throws++;this.waitingFoodID=item.id;this.nextThrowAt=Infinity;
    this.filming=false;this.filmingAt=item.landAt;
    if(this.throws===1||final)this.departAt=now+VEHICLE_RULES.waitMs;
    if(final)this.hasFood=false;
    return {type:'feed',item,continued:this.throws>1,final,count:this.throws};
  }
  leave(reason) {
    if(this.phase!=='stopped')return false;
    this.phase='leaving';this.filming=false;this.waitingFoodID=null;this.nextThrowAt=Infinity;
    this.leaveReason=reason;return true;
  }
  ate(item,now) {
    if(this.phase!=='stopped'||now>=this.departAt||!item||
      item.vehicleID!==this.id||item.id!==this.waitingFoodID)return false;
    if(this.throws>=VEHICLE_RULES.maxThrows)return this.leave('final-eaten');
    this.waitingFoodID=null;this.departAt=now+VEHICLE_RULES.waitMs;
    this.nextThrowAt=now+VEHICLE_RULES.repeatDelayMs;
    return true;
  }
  dropped(item) {
    // A visible rejection ends the current visitor's encounter, including
    // when the monkey is carrying food left by an earlier visitor.
    return !!item&&this.leave('food-dropped');
  }
  update(now,seconds,context) {
    const events=[];
    if(this.finished)return events;
    if(this.phase==='moving'||this.phase==='leaving')this.x-=this.speed*Math.max(0,seconds);
    if(!this.resolved&&this.x<=context.playerX+.08) {
      this.resolved=true;
      this.chance=this.forcedPass?0:this.guaranteedStop?1:stoppingChance(context.playerZ);
      const stops=!this.forcedPass&&(this.guaranteedStop||this.random()<this.chance);
      this.phase=stops?'stopped':'leaving';this.response=stops?'投喂':'经过';this.attention=stops;
      events.push({type:'decision',response:this.response,chance:this.chance});
      if(stops)events.push(this.throwFood(now,context));
    }
    if(this.phase==='stopped') {
      if(now>=this.departAt) {
        this.leave(this.throws>=VEHICLE_RULES.maxThrows?'final-timeout':'timeout');
      } else {
        if(now>=this.nextThrowAt) {
          const feed=this.throwFood(now,context);if(feed)events.push(feed);
        }
        this.filming=now>=this.filmingAt;
      }
    }
    if(this.leaveReason){events.push({type:'leave',reason:this.leaveReason});this.leaveReason=null;}
    if(this.x<-.25)this.finished=true;
    return events;
  }
  snapshot() {
    return {id:this.id,x:this.x,attention:this.attention,hasFood:this.hasFood,response:this.response,
      phase:this.phase,filming:this.filming,throws:this.throws};
  }
}
