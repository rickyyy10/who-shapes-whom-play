export const FINGERS=Object.freeze({thumb:[0,1,2,3,4],index:[0,5,6,7,8],middle:[0,9,10,11,12],ring:[0,13,14,15,16],pinky:[0,17,18,19,20]});
export const HAND_EDGES=Object.values(FINGERS).flatMap(ids=>ids.slice(1).map((id,i)=>[ids[i],id]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const delta=(a,b)=>[b.x-a.x,b.y-a.y,(b.z??0)-(a.z??0)];
function bend(a,b,c) {
  const u=delta(a,b),v=delta(b,c),length=Math.hypot(...u)*Math.hypot(...v);
  return length>1e-8?Math.acos(clamp(u.reduce((s,n,i)=>s+n*v[i],0)/length,-1,1)):0;
}
export function handFeatures(points,world,aspect=4/3) {
  if(points?.length!==21||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
  const image=points.map(p=>({x:p.x*aspect,y:p.y,z:(p.z??0)*aspect}));
  const source=world?.length===21&&world.every(p=>[p.x,p.y,p.z].every(Number.isFinite))?world:image;
  const palm=Math.hypot(...delta(image[5],image[17]));
  if(palm<.025||palm>.8||points[0].x<0||points[0].x>1||points[0].y<0||points[0].y>1)return null;
  const fingers=Object.fromEntries(Object.entries(FINGERS).map(([name,ids])=>[name,
    [0,1,2].map(i=>clamp(bend(source[ids[i]],source[ids[i+1]],source[ids[i+2]]),0,1.65))]));
  const size=Math.hypot(...delta(source[5],source[17]));
  const curled=['index','middle','ring','pinky'].filter(name=>{
    const ids=FINGERS[name];
    return fingers[name][1]+fingers[name][2]>.95
      &&Math.hypot(...delta(source[0],source[ids[4]]))<Math.hypot(...delta(source[0],source[ids[1]]))*1.45;
  }).length;
  const extended=['index','middle','ring','pinky'].filter(name=>{
    const ids=FINGERS[name];
    const reach=Math.hypot(...delta(source[0],source[ids[4]]))/Math.max(.001,Math.hypot(...delta(source[0],source[ids[1]])));
    return reach>1.2&&(fingers[name][1]+fingers[name][2]<1.35||reach>1.65);
  }).length;
  const thumbAway=Math.hypot(...delta(source[4],source[5]))/Math.max(.001,size);
  const center={x:[0,5,9,13,17].reduce((s,i)=>s+points[i].x,0)/5,y:[0,5,9,13,17].reduce((s,i)=>s+points[i].y,0)/5};
  // Open palm, not a maximally splayed fan: tolerate one softly bent finger.
  return {fingers,fist:curled===4&&thumbAway<1.25,spread:extended>=3&&curled===0&&thumbAway>.42,
    center,wrist:{x:points[0].x,y:points[0].y},points};
}
export function matchHands(result,pose,previous={},now=0,aspect=4/3) {
  const hands=(result.landmarks??[]).map((p,i)=>({feature:handFeatures(p,result.worldLandmarks?.[i],aspect),label:result.handedness?.[i]?.[0]?.categoryName?.toLowerCase()})).filter(h=>h.feature);
  const output={},pairs=[];
  for(let i=0;i<hands.length;i++)for(const [side,index] of [['left',15],['right',16]]) {
    const wrist=pose?.[index],valid=wrist&&(wrist.visibility??1)>.5;
    const d=valid?Math.hypot((hands[i].feature.wrist.x-wrist.x)*aspect,hands[i].feature.wrist.y-wrist.y):(hands[i].label===side ? .3 : 2);
    pairs.push({i,side,d});
  }
  const used=new Set();
  for(const {i,side} of pairs.sort((a,b)=>a.d-b.d)) {
    if(used.has(i)||output[side])continue;
    const raw=hands[i].feature,old=previous[side],fresh=old&&now-old.seen<250;
    const alpha=fresh?clamp((now-old.seen)/90,.25,1):1;
    const fingers=Object.fromEntries(Object.keys(FINGERS).map(name=>[name,raw.fingers[name].map((v,j)=>fresh?old.fingers[name][j]+(v-old.fingers[name][j])*alpha:v)]));
    const spreadSeen=raw.spread?now:old?.spreadSeen??-Infinity;
    output[side]={...raw,fingers,spread:raw.spread||!!(fresh&&old.spread&&!raw.fist&&now-spreadSeen<150),spreadSeen,seen:now};
    used.add(i);
  }
  return output;
}
export function interpolateHands(a,b,t) {
  if(!a||!b)return a||b;
  return Object.fromEntries(['left','right'].filter(side=>a[side]).map(side=>[side,{...a[side],fingers:
    Object.fromEntries(Object.keys(FINGERS).map(name=>[name,a[side].fingers[name].map((v,i)=>b[side]?v+(b[side].fingers[name][i]-v)*t:v)]))}]));
}
