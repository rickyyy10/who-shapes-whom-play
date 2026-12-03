import {roadX,MAP_LIMIT,LANE_Z} from './terrain.mjs';
const pathZ = 1.95;
import {VISITOR_ITEMS,visitorItemTypes} from './visitor-items.mjs';
const inEncounterArea = x => x >= roadX(-MAP_LIMIT)-.03 && x <= roadX(MAP_LIMIT)+.03;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export class WalkingVisitor {
  constructor(id, random = Math.random, center = .5) {
    this.id = id;
    this.random = random;
    this.direction = id % 2 ? 1 : -1;
    this.center = center;
    this.x = center-this.direction*.8;
    this.z = pathZ;
    this.missingItems = [];
    this.preferredGrabType = null;
    this.reachingFor = null;
    this.offer = null;
    this.caution = random();
    this.speed = .06 + random() * .018;
    this.phase = 'walking';
    this.stride = 0;
    this.yaw = this.direction * Math.PI/2;
    this.wave = 0;
    this.wavedBack = false;
    this.hasFilmed = false;
    this.phoneLift = 0;
    this.snack = null;
    this.feedLift = 0;
    this.throwAt = Infinity;
    this.until = 0;
    this.finished = false;
  }

  stepOutOf(car, playerX, playerZ, now) {
    const doorX=car.x-.38/12, doorZ=LANE_Z+1.18;
    // Walk diagonally out to the verge, leaving room to frame the monkey.
    const side=playerX>=doorX ? -1 : 1;
    this.parkedCar={id:car.id,doorX,doorZ,spotX:doorX+side*1.45/12,
      spotZ:doorZ+clamp(playerZ-doorZ-2, .85, 3.1)};
    this.x=doorX;this.z=doorZ;
    this.phase='alighting';this.until=now+3800;
    this.yaw=0;
  }

  distanceTo(x, z) {
    return Math.hypot((this.x - x) * 12, this.z - z);
  }

  get stolenItem() { return this.missingItems.at(-1); }
  hasItem(type) { return !this.missingItems.some(item=>item.type===type); }
  get hasCamera() { return this.hasItem('camera'); }
  get hasHat() { return this.hasItem('hat'); }

  nextGrabType(current) {
    const start=visitorItemTypes.indexOf(current);
    for(let step=1;step<=visitorItemTypes.length;step++) {
      const type=visitorItemTypes[(start+step)%visitorItemTypes.length];
      if(this.hasItem(type))return type;
    }
    return null;
  }

  grabTarget(x,z,type) {
    if(this.finished || this.phase==='reaching' || this.distanceTo(x,z)>1.75 || !inEncounterArea(this.x))return null;
    const preferred=this.preferredGrabType;
    type ??= preferred && this.hasItem(preferred) ? preferred : this.nextGrabType(preferred);
    const anchor=VISITOR_ITEMS[type];
    if(!anchor||!this.hasItem(type))return null;
    return {id:type==='camera'?'visitor-'+this.id:'visitor-'+type+'-'+this.id,type,onVisitor:true,
      x:this.x+anchor.x/12,z:this.z+anchor.z,y:anchor.y,inVisitorHand:type==='camera'};
  }

  beginGrab(x, z, type) {
    const target = this.grabTarget(x, z, type);
    if (!target) return null;
    this.grabChance = clamp(.82 - .48 * this.caution + (this.phase === 'watching' ? .14 : 0)
      - (this.phase === 'avoiding' ? .22 : 0) - .12 * this.distanceTo(x, z) / 1.75, .12, .94);
    this.snack = null;
    this.phoneLift = 0;
    this.feedLift = 0;
    this.offer = null;
    this.reachingFor = target;
    this.phase = 'reaching';
    return target;
  }

  resolveGrab(target, inventory, hand, now) {
    if (this.phase !== 'reaching' || target?.id !== this.reachingFor?.id || target?.type !== this.reachingFor?.type) return null;
    const taken = this.random() < this.grabChance && inventory.takeVisitorItem(this.id, this.reachingFor, hand, now);
    this.reachingFor = null;
    this.phase = taken ? 'startled' : 'escaping';
    if (taken) {
      this.missingItems.push(taken);
      this.preferredGrabType=this.nextGrabType(taken.type);
      this.strategy = this.random() < .32 + this.caution * .36 ? 'reclaiming' : 'offering';
    }
    this.until = now + 1500;
    return taken ? 'taken' : 'protected';
  }

  face(x, z, seconds) {
    const heading = Math.atan2((x-this.x)*12, z-this.z);
    const delta = Math.atan2(Math.sin(heading-this.yaw), Math.cos(heading-this.yaw));
    this.yaw += delta*(1-Math.exp(-seconds*11));
  }

  approach(x, z, seconds, stopAt) {
    const dx = (x-this.x)*12, dz = z-this.z;
    const distance = Math.hypot(dx,dz);
    this.face(x,z,seconds);
    const step = Math.min(Math.max(0,distance-stopAt),seconds*1.6);
    if (step>0) {
      this.x += dx/distance*step/12;
      this.z += dz/distance*step;
      this.stride += step*7;
    }
    return distance-step;
  }

  ownsStolenItem(item) {
    return !!this.stolenItem && item?.id===this.stolenItem.id && item.type===this.stolenItem.type && item.visitorID===this.id;
  }

  canTrade(inventory, x, z, now) {
    return this.phase==='offering' && !!this.offer && now<this.until
      && this.ownsStolenItem(inventory.held)
      && this.distanceTo(x,z)<=1.25;
  }

  recover(inventory, now, reward=null) {
    if (!inventory.returnVisitorItem(this.stolenItem,now,reward)) return false;
    this.missingItems.pop();
    this.offer = null;
    this.phase = this.stolenItem ? 'following' : 'recovered';
    this.until = now+1600;
    return true;
  }

  trade(inventory, x, z, now) {
    if (!this.canTrade(inventory,x,z,now)) return null;
    const reward = this.offer;
    return this.recover(inventory,now,reward) ? reward : null;
  }

  updateRecovery(now, seconds, {food,playerX,playerZ,busy,active,exchanging}) {
    if (this.phase==='startled' && now<this.until) {
      this.face(playerX,playerZ,seconds);
      return null;
    }
    const held = this.ownsStolenItem(food.held);
    const ground = held ? null : food.ground.find(item=>this.ownsStolenItem(item));
    if (!held && !ground) return null;
    if (ground) {
      this.offer = null;
      const distance = this.approach(ground.x,ground.z,seconds,.42);
      if (distance>.65 || now<ground.landAt) {
        this.phase='following';
      } else if (this.phase!=='collecting') {
        this.phase='collecting';
        this.until=now+650;
      } else if (now>=this.until && this.recover(food,now)) return 'collected';
      return null;
    }
    if (this.phase==='offering' && exchanging) return null;
    if (this.phase==='offering' && (now>=this.until || active===false)) {
      this.offer=null;
      this.phase='following';
      this.strategy='reclaiming';
    }
    if (this.phase==='reclaiming') {
      this.face(playerX,playerZ,seconds);
      if (this.distanceTo(playerX,playerZ)>1.3) {
        this.strategy='offering';
        this.phase='following';
        return 'missed';
      }
      if (now>=this.until && !busy && this.recover(food,now)) return 'reclaimed';
      return null;
    }
    const distance=this.approach(playerX,playerZ,seconds,.83);
    if (this.phase==='offering') return null;
    this.phase='following';
    if (distance>1.02 || busy) return null;
    this.phase=active===false ? 'reclaiming' : this.strategy;
    if (this.phase==='offering') {
      this.offer=this.random()<.55?'fruit':'peanut';
      this.until=now+8000;
    } else this.until=now+1150;
    return this.phase;
  }

  seesMonkey({playerX,playerZ,gesturing}) {
    if (!inEncounterArea(this.x)) return false;
    const ahead=(playerX-this.x)*12*this.direction;
    const distance=this.distanceTo(playerX,playerZ);
    if (gesturing && distance<2.65) return true;
    return ahead>=-.7 && ahead<=1.6 && distance<4.25;
  }

  notice(now, {playerX,playerZ,gesturing}) {
    const close=clamp(1-this.distanceTo(playerX,playerZ)/3,0,1);
    const feedChance=.47-.28*this.caution+(gesturing ? .07 : 0);
    const avoidChance=.12+.32*this.caution+.16*close;
    const roll=this.random();
    if (roll<feedChance) {
      this.phase='feeding';
      this.snack=this.random()<.55?'fruit':'peanut';
      this.throwAt=now+1000;
      return 'feeding';
    }
    if (roll>=1-avoidChance) {
      this.phase='avoiding';
      this.direction=Math.sign(this.x-playerX)||-this.direction;
      return 'avoiding';
    }
    if(roll<feedChance+.10)return this.startFilming(now);
    this.phase='watching';
    this.until=now+4000;
    this.wavedBack=!!gesturing;
    return this.wavedBack?'greeted':'watching';
  }

  startFilming(now) {
    this.phase='filming';this.hasFilmed=true;
    this.filmingStartedAt=now;
    this.until=now+(this.parkedCar?8500:4500);
    return 'filming';
  }

  updateFeeding(now, seconds, {playerX,playerZ,food,active}) {
    this.face(playerX,playerZ,seconds);
    if (!this.snack) {
      this.feedLift=clamp((this.throwAt+420-now)/420,0,1);
      if (now>=this.until) this.phase='passing';
      return null;
    }
    this.feedLift=clamp(1-(this.throwAt-now)/900,0,1);
    if (now<this.throwAt) return null;
    if (active===false || this.distanceTo(playerX,playerZ)>4.7) {
      this.phase='passing';
      this.snack=null;
      this.feedLift=0;
      return null;
    }
    // Release from the extended left hand. The camera stays in the right.
    const sin=Math.sin(this.yaw), cos=Math.cos(this.yaw);
    const origin={visitorID:this.id,fromX:this.x+(-.30*cos+.60*sin)/12,
      fromY:1.33,fromZ:this.z+.30*sin+.60*cos,arcHeight:.65};
    food.tossFrom(this.snack,playerX,playerZ,now,origin);
    this.snack=null;
    this.until=now+2600;
    return 'fed';
  }

  update(now, seconds, context) {
    const {playerX,playerZ,gesturing}=context;
    if (this.stolenItem && this.phase!=='reaching') return this.updateRecovery(now,seconds,context);
    const car=this.parkedCar;
    if(car && this.phase==='alighting') {
      const left=this.approach(car.spotX,car.spotZ,seconds,0);
      if(left<.12 || now>=this.until)return this.startFilming(now);
      return null;
    }
    if(car && (this.phase==='boarding' || this.phase==='escaping' || (this.phase==='recovered' && now>=this.until))) {
      this.phase='boarding';
      if(this.approach(car.doorX,car.doorZ,seconds,0)<.9)this.finished=true;
      return null;
    }
    if(context.active!==false && context.foraging && !this.hasFilmed && this.hasItem('phone')
      && ['walking','watching','passing'].includes(this.phase) && inEncounterArea(this.x)
      && this.distanceTo(playerX,playerZ)<7)return this.startFilming(now);
    if(context.active!==false&&context.waving&&!this.hasFilmed&&inEncounterArea(this.x)
      &&['walking','watching','passing'].includes(this.phase)&&this.distanceTo(playerX,playerZ)<5.5)
      return this.startFilming(now);
    if(this.phase==='filming') {
      this.face(playerX,playerZ,seconds);
      const remaining=this.until-now;
      this.phoneLift=clamp(Math.min(now-this.filmingStartedAt,remaining)/550,0,1);
      if(remaining>0)return null;
      this.phase=car?'boarding':'passing';
      if(car)return 'boarding';
    }
    if (this.phase==='walking' && context.active!==false && this.seesMonkey(context))
      return this.notice(now,context);
    if (this.phase==='feeding') return this.updateFeeding(now,seconds,context);
    if (this.phase==='watching') {
      this.face(playerX,playerZ,seconds);
      if (now>=this.until) this.phase='passing';
      else if (gesturing && !this.wavedBack && this.distanceTo(playerX,playerZ)<2.65) {
        this.wavedBack=true;
        return 'greeted';
      }
      this.wave=this.wavedBack?Math.sin((this.until-now)*.006):0;
      if (this.phase==='watching') return null;
    }
    if (this.phase==='recovered' && now>=this.until) this.phase='escaping';
    const pace = {walking:1, passing:1, avoiding:1.85, escaping:1.85}[this.phase] ?? 0;
    const heading=this.phase==='reaching'?0:this.direction*Math.PI/2;
    const turn=heading-this.yaw;
    this.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-Math.max(0,seconds)*11));
    const step = Math.max(0, seconds) * this.speed * pace;
    if (this.phase==='escaping' && Math.abs(this.z-pathZ)>.05) {
      this.approach(this.x+this.direction*.05,pathZ,seconds,0);
      return null;
    }
    this.x += this.direction * step;
    this.stride += step * 12 * 7;
    this.finished = (this.x-this.center)*this.direction>1 && (this.x-playerX)*this.direction>.75
      || this.direction*(this.x-.5)>((MAP_LIMIT+12)/12);
    return null;
  }

  snapshot() {
    return {id:this.id, fromCarID:this.parkedCar?.id, x:this.x, z:this.z, direction:this.direction, stride:this.stride, yaw:this.yaw, wave:this.wave,
      phase:this.phase, hasCamera:this.hasCamera, hasHat:this.hasHat, hasPhone:this.hasItem('phone'), hasBottle:this.hasItem('bottle'), offer:this.offer, snack:this.snack,
      feedLift:this.feedLift,phoneLift:this.phoneLift,wavedBack:this.wavedBack};
  }
}
