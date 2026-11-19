// This animal's preferences in the prototype, not a claim about all macaques.
export const FOODS = Object.freeze({
  fruit: {name:'果子', edible:true, preferred:true},
  peanut: {name:'花生', edible:true, preferred:true},
  meat: {name:'香肠', edible:true, preferred:false},
});
export const shouldVibrate = item => !!item && !!FOODS[item.type] && (!FOODS[item.type].edible || !FOODS[item.type].preferred);
export const MEAT_PENALTY = Object.freeze({damage:20,warningMs:5000});
export const healthAfterMeat = health => Math.max(0,health-MEAT_PENALTY.damage);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const FOOD_BOUNDS=Object.freeze({minX:.12,maxX:.88,minZ:4.15,maxZ:5.55});
const distance=(item,x,z,camera)=>Math.hypot((item.x-x)*12,(item.z-z)*(camera ? .4 : 1));

export class FoodInventory {
  constructor() { this.ground=[]; this.held=null; this.serial=0; }
  toss(type,playerX,playerZ,carX,now,vehicleID) {
    if(!FOODS[type])throw new Error('Unknown food type');
    const center=clamp(playerX,FOOD_BOUNDS.minX,FOOD_BOUNDS.maxX);
    const nearZ=clamp(playerZ+.7,FOOD_BOUNDS.minZ,FOOD_BOUNDS.maxZ);
    const spots=[];
    for(const z of [nearZ,4.15,4.85,5.55])for(const offset of [0,.065,-.065,.13,-.13,.195,-.195]) {
      const x=clamp(center+offset,FOOD_BOUNDS.minX,FOOD_BOUNDS.maxX);
      spots.push({x,z});
    }
    spots.sort((a,b)=>Math.hypot((a.x-center)*12,a.z-nearZ)-Math.hypot((b.x-center)*12,b.z-nearZ));
    const spot=spots.find(p=>!this.ground.some(f=>Math.hypot((f.x-p.x)*12,f.z-p.z)<.65))??spots[0];
    const item={id:++this.serial,type,...spot,fromX:carX,createdAt:now,landAt:now+700,vehicleID};
    this.ground.push(item);this.ground=this.ground.slice(-18);
    return item;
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
    this.ground=this.ground.slice(-18);
  }
  candidates(x,z,now,{camera=false}={}) {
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
    this.ground=this.ground.filter(f=>f.id!==item.id);
    this.held={...item,hand:options.hand==='left'?'left':'right',pickedAt:now};return this.held;
  }
  drop(x,z,now,{origin}={}) {
    const item=this.held;if(!item)return null;
    const dropX=clamp(x+(x>.75?-.1:.1),FOOD_BOUNDS.minX,FOOD_BOUNDS.maxX);
    this.ground.push({...item,x:dropX,fromX:origin?origin.x/12+.5:dropX,fromZ:origin?.z??z,fromY:origin?.y??.8,z:clamp(z+.7,FOOD_BOUNDS.minZ,FOOD_BOUNDS.maxZ),createdAt:now,landAt:now+600});
    this.held=null;return item;
  }
  eat() {
    const item=this.held;
    if(!item||!FOODS[item.type]?.edible)return null;
    this.held=null;return item;
  }
  snapshot(now) {
    return {foods:this.ground.map(f=>({...f,flight:clamp((now-f.createdAt)/(f.landAt-f.createdAt),0,1)})),
      heldFood:this.held?{id:this.held.id,type:this.held.type,hand:this.held.hand}:null};
  }
}
