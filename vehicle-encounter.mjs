import {FOODS} from './food.mjs?v=78';
import {RoadTraffic} from './road-traffic.mjs';
import {roadX,worldX,MAP_LIMIT,ROAD_HALF_WIDTH,LANE_Z} from './terrain.mjs';
import {VehicleFoodPlan} from './vehicle-food-plan.mjs?v=33';
export const VEHICLE_RULES=Object.freeze({maxEncounters:5,nonStoppingEncounter:3,nearRoadZ:2.9,farChance:.5,nearChance:.8,waitMs:16000,repeatDelayMs:1200,maxThrows:5});
export const stoppingChance=z=>Number.isFinite(z)&&z<=VEHICLE_RULES.nearRoadZ?VEHICLE_RULES.nearChance:VEHICLE_RULES.farChance;
export function lookBackChance(playerZ, gesturing) {
  const nearRoad = playerZ <= VEHICLE_RULES.nearRoadZ;
  return .28 + (nearRoad ? .22 : 0) + (gesturing ? .25 : 0);
}
export const encounterDue=(state,now)=>['monkey','exhausted'].includes(state.mode)&&!state.car&&
  now>=state.nextEncounterAt&&state.round<VEHICLE_RULES.maxEncounters;

export class VehicleEncounter {
  constructor(id,{random=Math.random,previousEncounters=[],foodPlan=new VehicleFoodPlan(),route=null,driver,photographer=false}={}) {
    this.id=id;this.random=random;this.route=route;this.x=route?.entry??1.18;this.speed=route?.speed??.24;
    this.traffic=new RoadTraffic(driver);
    this.passengerOutside=false;this.foodPlan=foodPlan;this.photographer=photographer;
    this.forcedPass=id===VEHICLE_RULES.nonStoppingEncounter;
    // Reserve food coverage using first-pass stops only.
    const remainingStops=VEHICLE_RULES.maxEncounters-id+1-(id<=VEHICLE_RULES.nonStoppingEncounter?1:0);
    this.guaranteedStop=!this.forcedPass&&(foodPlan.needsStop(remainingStops)||
      (id===VEHICLE_RULES.maxEncounters&&!previousEncounters.some(e=>e.response==='投喂')));
    this.phase='moving';this.resolved=false;this.response=null;this.attention=false;this.hasFood=true;
    this.filming=false;this.filmingAt=Infinity;this.departAt=Infinity;this.nextThrowAt=Infinity;
    this.passX=null;this.lookBackAt=Infinity;this.respondAt=Infinity;
    this.waitingFoodID=null;this.throws=0;this.finished=false;this.leaveReason=null;
  }
  stationary() {
    return ['stopped','observing'].includes(this.phase)||['parked','waiting'].includes(this.traffic.phase);
  }
  nearWindow(playerX,playerZ) {
    return playerZ>=ROAD_HALF_WIDTH && playerZ<=6.5 && Math.abs(playerX-this.x)<.55;
  }
  throwFood(now,{playerX,playerZ,yaw,food}) {
    if(this.phase!=='stopped'||this.throws>=VEHICLE_RULES.maxThrows)return null;
    const final=this.throws===VEHICLE_RULES.maxThrows-1;
    const type=final?'meat':this.foodPlan.choose(this.random);
    const item=food.toss(type,playerX,playerZ,this.x,now,this.id,yaw);
    item.fromZ=LANE_Z+1.02;
    this.foodPlan.record(type);
    this.throws++;this.waitingFoodID=item.id;this.nextThrowAt=Infinity;
    this.filming=false;this.filmingAt=item.landAt;
    if(this.throws===1||final)this.departAt=now+VEHICLE_RULES.waitMs;
    if(final)this.hasFood=false;
    return {type:'feed',item,continued:this.throws>1,final,count:this.throws};
  }
  passengerStepsOut() {
    this.passengerOutside=true;this.filming=false;
  }
  passengerBoards() {
    this.passengerOutside=false;
    this.leave('passenger-boarded');
  }
  leave(reason) {
    if(this.passengerOutside)return false;
    if(!['stopped','observing','braking','reversing'].includes(this.phase))return false;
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
    return !!FOODS[item?.type]&&this.phase==='stopped'&&this.leave('food-dropped');
  }
  update(now,seconds,context) {
    const events=[];
    if(this.finished||this.passengerOutside)return events;
    // Keep the whole climb and dismount clear of moving bodywork.
    if(context.roofCar===this.id){
      this.traffic.previous=null;
      return events;
    }
    const dt=Math.max(0,seconds);
    let requested=0;
    if(this.phase==='moving'||this.phase==='leaving')requested=-this.speed;
    if(this.phase==='braking')requested=-this.speed*Math.max(0,(this.lookBackAt-now)/650);
    if(this.phase==='reversing')requested=Math.min(.13,Math.max(0,this.returnX-this.x)/(dt||1));
    const monkey={x:worldX(context.playerX),z:context.playerZ,yaw:context.yaw??0};
    this.x=roadX(this.traffic.advance(worldX(this.x),requested*12,dt,monkey,events));
    const interrupted=['reacting','braking','waiting','impact'].includes(this.traffic.phase);
    const hit=events.some(event=>event.type==='traffic-impact');
    if(interrupted || hit) {
      this.passX=null;
      if(hit) {
        this.response='碰撞';
        this.phase='leaving';this.filming=false;this.attention=false;
      }
      if(!this.resolved) {
        this.resolved=true;this.response=hit?'碰撞':'避让';this.phase='leaving';
        events.push({type:'decision',response:this.response,chance:0});
      }
      return events;
    }
    const nearby=this.nearWindow(context.playerX,context.playerZ);
    if(!this.resolved&&this.x<=context.playerX+.08) {
      this.resolved=true;
      // Passengers can spot a monkey on either verge, outside hand-feeding range.
      if(context.active!==false && !this.forcedPass && !this.guaranteedStop
        && (this.photographer || context.foraging) && Math.abs(context.playerZ-LANE_Z)<=11
        && Math.abs(this.x-context.playerX)*12<7) {
        this.traffic.park();this.phase='observing';this.attention=true;this.filming=true;
        this.response='拍摄';this.departAt=now+8500;
        events.push({type:'decision',response:this.response,chance:1});
        return events;
      }
      this.chance=!nearby||this.forcedPass?0:this.guaranteedStop?1:stoppingChance(context.playerZ);
      const stops=nearby&&!this.forcedPass&&(this.guaranteedStop||this.random()<this.chance);
      this.phase=stops?'stopped':'leaving';this.response=stops?'投喂':'经过';this.attention=stops;
      if(!stops&&nearby)this.passX=this.x;
      events.push({type:'decision',response:this.response,chance:this.chance});
      if(stops){this.traffic.park();events.push(this.throwFood(now,context));}
    }
    // Decide once, after travelling a car length beyond the monkey. Use the
    // monkey's current behaviour so an action after the first pass still counts.
    if(this.phase==='leaving' && this.passX!==null && this.x<=this.passX-.27) {
      const passedAt=this.passX;
      this.passX=null;
      const chance=lookBackChance(context.playerZ,context.gesturing);
      if(context.active!==false && Math.abs(context.playerX-this.x)<.9 && Math.abs(context.playerZ)<=6.5 && this.random()<chance) {
        this.returnX=passedAt;this.phase='braking';this.attention=true;this.lookBackAt=now+650;
        events.push({type:'noticed',chance});
      }
    } else if(this.phase==='braking') {
      if(now>=this.lookBackAt)this.phase='reversing';
    } else if(this.phase==='reversing') {
      if(this.x>=this.returnX-1e-8) {
        this.x=this.returnX;
        this.traffic.park();
        this.phase='observing';this.filming=true;this.response='回看';
        this.departAt=now+6500;this.respondAt=now+900;
        events.push({type:'returned'});
      }
    } else if(this.phase==='observing') {
      if(now>=this.departAt)this.leave('finished-watching');
      else if(now>=this.respondAt && context.gesturing && nearby && Math.abs(context.playerX-this.x)<.25) {
        this.respondAt=Infinity;
        const shareChance=context.playerZ<=VEHICLE_RULES.nearRoadZ ? .68 : .38;
        if(this.random()<shareChance) {
          this.phase='stopped';this.response='投喂';
          events.push(this.throwFood(now,context));
        } else events.push({type:'photo'});
      }
    }
    if(this.phase==='stopped') {
      if(now>=this.departAt) {
        this.leave(this.throws>=VEHICLE_RULES.maxThrows?'final-timeout':'timeout');
      } else {
        if(now>=this.nextThrowAt && !nearby)this.leave('out-of-reach');
        if(now>=this.nextThrowAt) {
          const feed=this.throwFood(now,context);if(feed)events.push(feed);
        }
        this.filming=now>=this.filmingAt;
      }
    }
    if(this.leaveReason){events.push({type:'leave',reason:this.leaveReason});this.leaveReason=null;}
    const exit=this.route?Math.max(roadX(-MAP_LIMIT-14),Math.min(this.route.exit,context.playerX-1.2)):-.25;
    if(this.phase==='leaving'&&this.x<exit)this.finished=true;
    return events;
  }
  snapshot() {
    return {id:this.id,x:this.x,attention:this.attention,hasFood:this.hasFood,response:this.response,
      phase:this.phase,passengerOutside:this.passengerOutside,laneZ:LANE_Z,traffic:this.traffic.phase,velocity:this.traffic.velocity,filming:this.filming,throws:this.throws,returnX:this.returnX};
  }
}
