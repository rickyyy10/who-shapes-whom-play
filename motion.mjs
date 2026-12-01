import {keyboardTurnDirection} from './keyboard-navigation.mjs';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
const length=v=>Math.hypot(...v);
const unit=(v,fallback=[0,-1,0])=>length(v)>.0001?v.map(n=>n/length(v)):[...fallback];
const dot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
export const reliablePoint=(p,confidence=.45)=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)
  &&Number.isFinite(p.visibility??1)&&(p.visibility??1)>=confidence;
export const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)];};
const arm=(upper,fore,palm=fore)=>({upper:unit(upper),fore:unit(fore),palm:unit(palm),bend:Math.acos(clamp(dot(unit(upper),unit(fore)),-1,1))});
export function neutralMotion() {
  return {left:arm([-.12,-1,0],[-.05,-1,0]),right:arm([.12,-1,0],[.05,-1,0]),
    crouch:0,leanRoll:0,leanPitch:0,bodyYaw:0,headYaw:0,headPitch:0,headRoll:0,active:false};
}
export function keyboardMotion(keys) {
  const motion=neutralMotion();
  for(const [name,side] of [['left',-1],['right',1]]) {
    const raise=keys.has('bothRaise')||keys.has(name+'Raise');
    const reach=keys.has('reach')||keys.has(name+'Reach');
    const bend=keys.has(name+'Bend');
    if(raise)motion[name]=arm([side*.42,.9,-.03],[-side*.10,.98,-.15]);
    else if(reach)motion[name]=arm([side*.16,-.3,-.94],[side*.08,.12,-.99]);
    else if(keys.has('spread'))motion[name]=arm([side,0,-.04],[side,.05,-.06]);
    if(bend)motion[name]=arm(motion[name].upper,[side*.1,raise?-.25:.68,-.74]);
  }
  motion.crouch=keys.has('crouch')?1:0;
  motion.leanPitch=keys.has('bow')?-.3:0;
  motion.bodyYaw=keyboardTurnDirection(keys)*.45;
  motion.headYaw=motion.bodyYaw*.35;
  motion.active=motion.bodyYaw!==0||['leftRaise','rightRaise','bothRaise','leftReach','rightReach','reach','leftBend','rightBend','spread','crouch','bow'].some(k=>keys.has(k));
  return motion;
}
export function classifyArm(joint) {
  if(!joint)return 'rest';
  const hand=joint.upper.map((n,i)=>n*.35+joint.fore[i]*.4);
  if(hand[1]>.08||joint.upper[1]>.35)return 'raise';
  if(hand[2]<-.18||Math.abs(hand[0])>.32)return 'reach';
  if(joint.bend>.55||Math.abs(joint.upper[0])>.38)return 'move';
  return 'rest';
}
export function interpolateMotion(a,b,t) {
  if(!a||!b)return a||b;
  const result={...a};
  for(const name of ['left','right']) {
    if(!a[name]||!b[name])continue;
    result[name]={...a[name]};
    for(const key of ['upper','fore','palm'])result[name][key]=unit(a[name][key].map((n,i)=>mix(n,b[name][key][i],t)));
    result[name].bend=mix(a[name].bend,b[name].bend,t);
  }
  for(const key of ['crouch','leanRoll','leanPitch','bodyYaw','headYaw','headPitch','headRoll'])result[key]=mix(a[key]??0,b[key]??0,t);
  return result;
}
export function motionDifference(a,b) {
  if(!a||!b)return 0;
  let difference=0;
  for(const name of ['left','right']) {
    if(a[name]?.observed===false||!a[name]||!b[name])continue;
    for(const key of ['upper','fore'])difference=Math.max(difference,Math.hypot(...a[name][key].map((n,i)=>n-b[name][key][i])));
  }
  for(const key of ['crouch','leanRoll','leanPitch','bodyYaw','headYaw','headPitch'])difference=Math.max(difference,Math.abs((a[key]??0)-(b[key]??0))*1.4);
  return difference;
}

// Velocity-sensitive smoothing: suppress small jitter without delaying large moves.
export class PoseMotion {
  constructor(){this.points=new Map();}
  filter(key,point,now) {
    const previous=this.points.get(key);
    if(!reliablePoint(point))return previous&&now-previous.seen<300?previous.value:null;
    const raw={x:point.x,y:point.y,z:Number.isFinite(point.z)?point.z:0};
    if(!previous||now-previous.seen>300) {this.points.set(key,{value:raw,raw,seen:now});return raw;}
    const dt=clamp((now-previous.seen)/1000,.01,.15);
    const speed=Math.hypot(raw.x-previous.raw.x,raw.y-previous.raw.y,raw.z-previous.raw.z)/dt;
    const alpha=1-Math.exp(-dt*(9+Math.min(65,speed*26)));
    const value=Object.fromEntries(['x','y','z'].map(axis=>[axis,mix(previous.value[axis],raw[axis],alpha)]));
    this.points.set(key,{value,raw,seen:now});return value;
  }
  update(landmarks,worldLandmarks,now,baseline) {
    const p=landmarks.map((point,index)=>this.filter('image'+index,point,now));
    const w=worldLandmarks?.map((point,index)=>this.filter('world'+index,{...point,visibility:landmarks[index]?.visibility??0},now));
    const left=p[11],right=p[12];if(!left||!right)return null;
    const span=Math.hypot(left.x-right.x,left.y-right.y);
    const center={x:(left.x+right.x)/2,y:(left.y+right.y)/2};
    const direction=(a,b,fallback)=>{
      if(!p[a]||!p[b])return [...fallback];
      const worldLength=w?.[a]&&w[b]?Math.hypot(w[b].x-w[a].x,w[b].y-w[a].y,w[b].z-w[a].z):0;
      const source=worldLength>.035&&worldLength<.85?w:p;
      return unit([-(source[b].x-source[a].x),-(source[b].y-source[a].y),(source[b].z-source[a].z)*(source===w ? .85 : .55)],fallback);
    };
    const motion=neutralMotion();
    for(const [name,s,e,h,finger,side] of [['left',11,13,15,19,-1],['right',12,14,16,20,1]]) {
      const upper=direction(s,e,[side*.12,-1,0]);
      const fore=direction(e,h,upper);
      // Pose landmarks provide a coarse palm direction, not individual finger tracking.
      const palm=direction(h,finger,fore);
      motion[name]=arm(upper,fore,palm);
      motion[name].observed=reliablePoint(landmarks[e])&&reliablePoint(landmarks[h]);
    }
    const baseSpan=Math.max(.04,baseline.span??span);
    motion.crouch=clamp(((center.y-(baseline.y??center.y))/baseSpan-.09)*2,0,1);
    motion.leanRoll=clamp(Math.atan2(left.y-right.y,Math.abs(left.x-right.x)),-.42,.42);
    if(w?.[11]&&w[12]) {
      const width=Math.max(.08,Math.hypot(w[11].x-w[12].x,w[11].z-w[12].z));
      motion.bodyYaw=clamp((w[11].z-w[12].z)/width,-.55,.55);
      if(w[23]&&w[24])motion.leanPitch=clamp(((w[11].z+w[12].z)-(w[23].z+w[24].z))*.8,-.35,.35);
    }
    if(p[0]) {
      motion.headYaw=clamp((center.x-p[0].x)/Math.max(span,.04)*1.2,-.6,.6);
      motion.headPitch=clamp(((p[0].y-center.y)/Math.max(span,.04)-(baseline.nose??-.6))*.7,-.35,.35);
    }
    if(p[2]&&p[5])motion.headRoll=clamp(Math.atan2(p[2].y-p[5].y,Math.abs(p[2].x-p[5].x)),-.3,.3);
    motion.active=classifyArm(motion.left)!=='rest'||classifyArm(motion.right)!=='rest'
      ||motion.crouch>.15||Math.abs(motion.leanRoll)>.13||Math.abs(motion.bodyYaw)>.22||Math.abs(motion.leanPitch)>.18;
    return {motion,center,span};
  }
}
