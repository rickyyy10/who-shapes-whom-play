import {MAP_LIMIT,roadX,worldX,onMap} from './terrain.mjs';
import {outsideParkedCar} from './road-traffic.mjs';
import {TREE_COLLIDERS,treeBranch,overlapsStaticObstacle} from './world-colliders.mjs?v=62';
// This animal's preferences in the prototype, not a claim about all macaques.
export const FOODS = Object.freeze({
  fruit: {name:'果子', edible:true, preferred:true},
  peanut: {name:'花生', edible:true, preferred:true},
  meat: {name:'香肠', edible:true, preferred:false},
});
import {VISITOR_ITEMS} from './visitor-items.mjs';
export const isVisitorItem = type => Object.hasOwn(VISITOR_ITEMS,type);
export const itemName = type => isVisitorItem(type) ? VISITOR_ITEMS[type].name : FOODS[type]?.name;
export const shouldVibrate = item => !!item && !!FOODS[item.type] && (!FOODS[item.type].edible || !FOODS[item.type].preferred);
export const MEAT_PENALTY = Object.freeze({damage:20,warningMs:5000});
export const healthAfterMeat = health => Math.max(0,health-MEAT_PENALTY.damage);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const FOOD_BOUNDS=Object.freeze({minX:.12,maxX:.88,minZ:4.15,maxZ:5.55});
const distance=(item,x,z,camera)=>Math.hypot((item.x-x)*12,(item.z-z)*(camera ? .4 : 1));

export class FoodInventory {
  constructor() { this.ground=[];this.branchFruit=[];this.held=null;this.serial=0; }
  growTreeFruit() {
    TREE_COLLIDERS.forEach((tree,index)=>{
      if(tree.isPine||Math.abs(tree.x)>16||Math.abs(tree.z)>16)return;
      const dir=treeBranch(tree).direction;
      for(const [x,y,z] of [[.45,1.37,1.24],[0,1.06,1.60]]) {
        this.branchFruit.push({id:++this.serial,type:'fruit',treeIndex:index,
          x:roadX(tree.x+x*tree.sc),z:tree.z+dir*z*tree.sc,y:y*tree.sc,flight:1});
      }
    });
  }
  toss(type,playerX,playerZ,carX,now,vehicleID,yaw=Math.PI) {
    const from={x:worldX(playerX),z:playerZ};
    let spare=null;
    for(const radius of [1.15,.75,.4])for(const angle of [0,.45,-.45,.9,-.9,1.35,-1.35]) {
      const x=onMap(from.x+radius*Math.sin(yaw+angle)),z=onMap(from.z+radius*Math.cos(yaw+angle));
      const dx=x-from.x,dz=z-from.z;
      if(dx*Math.sin(yaw)+dz*Math.cos(yaw)<.07)continue;
      const safe=outsideParkedCar(from,{x,z,yaw},worldX(carX));
      if(Math.hypot(safe.x-x,safe.z-z)>.001)continue;
      if([.25,.5,.75,1].some(t=>overlapsStaticObstacle(from.x+t*dx,from.z+t*dz,.2)))continue;
      const spot={x:roadX(x),z};
      spare??=spot;
      if(this.ground.every(item=>Math.hypot(worldX(item.x)-x,item.z-z)>=.65))
        return this.addToss(type,spot,now,{fromX:carX,vehicleID});
    }
    return this.addToss(type,spare??{x:playerX,z:playerZ},now,{fromX:carX,vehicleID});
  }
  tossFrom(type,playerX,playerZ,now,origin) {
    const center=clamp(playerX,roadX(-MAP_LIMIT),roadX(MAP_LIMIT));
    const nearZ=onMap(playerZ+.7);
    const spots=[];
    for(const z of [nearZ,nearZ+.7,nearZ-.7,nearZ+1.4])for(const offset of [0,.065,-.065,.13,-.13,.195,-.195]) {
      const x=clamp(center+offset,roadX(-MAP_LIMIT),roadX(MAP_LIMIT));
      spots.push({x,z:onMap(z)});
    }
    spots.sort((a,b)=>Math.hypot((a.x-center)*12,a.z-nearZ)-Math.hypot((b.x-center)*12,b.z-nearZ));
    const spot=spots.find(p=>!this.ground.some(f=>Math.hypot((f.x-p.x)*12,f.z-p.z)<.65)
      && !overlapsStaticObstacle((p.x-.5)*12,p.z,.22))
      ?? spots.find(p=>!this.ground.some(f=>Math.hypot((f.x-p.x)*12,f.z-p.z)<.65)) ?? spots[0];
    return this.addToss(type,spot,now,origin);
  }
  addToss(type,spot,now,origin) {
    if(!FOODS[type])throw new Error('Unknown food type');
    const item={id:++this.serial,type,...spot,...origin,createdAt:now,landAt:now+700};
    this.ground.push(item);this.trimGround();
    return item;
  }
  takeCamera(visitorID, target, hand, now) {
    return this.takeVisitorItem(visitorID,{...target,type:'camera'},hand,now);
  }
  takeVisitorItem(visitorID, target, hand, now) {
    if(this.held||!isVisitorItem(target.type))return null;
    this.held={id:++this.serial,type:target.type,visitorID,x:target.x,z:target.z,
      hand:hand==='left'?'left':'right',pickedAt:now};
    return this.held;
  }
  trimGround() {
    while(this.ground.length>18) {
      const oldestFood=this.ground.findIndex(item=>!isVisitorItem(item.type));
      if(oldestFood<0)break;
      this.ground.splice(oldestFood,1);
    }
  }
  returnCamera(visitorID, cameraID, now, reward=null) {
    return this.returnVisitorItem({id:cameraID,type:'camera',visitorID},now,reward);
  }
  returnVisitorItem(property, now, reward=null) {
    if(!property||!isVisitorItem(property.type))return false;
    const matches=item=>item?.type===property.type && item.visitorID===property.visitorID && item.id===property.id;
    if(matches(this.held)) {
      if(reward && !FOODS[reward])return false;
      const {x,z,hand}=this.held;
      this.held=reward?{id:++this.serial,type:reward,x,z,hand:hand==='left'?'right':'left',pickedAt:now}:null;
      return true;
    }
    const index=this.ground.findIndex(item=>matches(item)&&now>=item.landAt);
    if(index<0||reward)return false;
    this.ground.splice(index,1);
    return true;
  }
  scatter(playerX,carX,now,round=1) {
    const kinds=round%2 ? ['fruit','meat','peanut'] : ['meat','peanut','fruit'];
    // Clamp the whole group, so edge throws keep three distinct, reachable spots.
    const center=clamp(playerX,FOOD_BOUNDS.minX+.13,FOOD_BOUNDS.maxX-.13);
    kinds.forEach((type,i)=>{
      const x=center+(i-1)*.13;
      const rows=[4.15,4.85,5.55];
      const z=rows.find(z=>!this.ground.some(f=>Math.hypot((f.x-x)*12,f.z-z)<.65))??rows[(round-1)%rows.length];
      this.ground.push({id:++this.serial,type,x,z,fromX:carX,createdAt:now,landAt:now+700+i*100});
    });
    this.trimGround();
  }
  candidates(x,z,now,{camera=false,treeIndex=null}={}) {
    if(treeIndex!=null)return this.branchFruit.filter(item=>item.treeIndex===treeIndex)
      .map(item=>({item,distance:distance(item,x,z,false)}))
      .filter(f=>f.distance<=1.45).sort((a,b)=>a.distance-b.distance);
    return this.ground.filter(f=>now>=f.landAt)
      .map(item=>({item,distance:distance(item,x,z,camera)}))
      .filter(f=>f.distance< (camera?2.5:2.3) && Math.abs(f.item.z-z)<3.5)
      .sort((a,b)=>a.distance-b.distance||a.item.id-b.item.id);
  }
  nearest(x,z,now,options={}) {
    const candidates=this.candidates(x,z,now,options),best=candidates[0];
    const previous=candidates.find(f=>f.item.id===options.preferredId);
    // Keep the highlight stable through small tracking jitter and during confirmation.
    return previous&&(options.locked||previous.distance<=best.distance+.32)?previous.item:best?.item??null;
  }
  pick(x,z,now,options={}) {
    if(this.held)return null;
    const item=options.targetId!=null
      ?this.candidates(x,z,now,options).find(f=>f.item.id===options.targetId)?.item
      :this.nearest(x,z,now,options);
    if(!item)return null;
    if(item.treeIndex!=null) {
      this.branchFruit=this.branchFruit.filter(f=>f.id!==item.id);
      this.held={id:item.id,type:item.type,x:item.x,z:item.z,hand:options.hand==='left'?'left':'right',pickedAt:now};
      return this.held;
    }
    this.ground=this.ground.filter(f=>f.id!==item.id);
    this.held={...item,hand:options.hand==='left'?'left':'right',pickedAt:now};return this.held;
  }
  drop(x,z,now,{origin,landing}={}) {
    const item=this.held;if(!item)return null;
    const dropX=landing?roadX(landing.x):clamp(x+(item.hand==='left'?-.065:.065),roadX(-MAP_LIMIT),roadX(MAP_LIMIT));
    this.ground.push({...item,x:dropX,fromX:origin?roadX(origin.x):x,fromZ:origin?.z??z,fromY:origin?.y??.8,z:landing?.z??onMap(z+.7),createdAt:now,landAt:now+600,arcHeight:.16});
    this.held=null;return item;
  }
  eat() {
    const item=this.held;
    if(!item||!FOODS[item.type]?.edible)return null;
    this.held=null;return item;
  }
  snapshot(now) {
    return {foods:this.branchFruit.concat(this.ground.map(f=>({...f,flight:clamp((now-f.createdAt)/(f.landAt-f.createdAt),0,1)}))),
      heldFood:this.held?{id:this.held.id,type:this.held.type,hand:this.held.hand}:null};
  }
}
