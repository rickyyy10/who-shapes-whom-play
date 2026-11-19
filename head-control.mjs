import {reliablePoint,median} from './motion.mjs?v=8';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// Image-space face scale estimates camera distance. Shoulder width is not used.
// Including relative z reduces the apparent width change when the head turns.
export function headFeatures(landmarks,aspect=4/3) {
  const result={};
  for(const [name,a,b,minimum] of [['eyes',3,6,.012],['ears',7,8,.02]]) {
    const left=landmarks[a],right=landmarks[b];
    if(!reliablePoint(left,.55)||!reliablePoint(right,.55))continue;
    const depth=Number.isFinite(left.z)&&Number.isFinite(right.z)?left.z-right.z:0;
    const size=Math.hypot(left.x-right.x,(left.y-right.y)/aspect,depth);
    if(size>=minimum&&size<.65)result[name]=size;
  }
  return Object.keys(result).length?result:null;
}
export function headReference(samples) {
  const result={};
  for(const name of ['eyes','ears']) {
    const values=samples.map(s=>s?.[name]).filter(v=>Number.isFinite(v)&&v>0);
    if(values.length>=5)result[name]=median(values);
  }
  return Object.keys(result).length?result:null;
}
export class HeadDistance {
  constructor(reference=null){this.reference=reference;this.ratio=1;this.value=0;this.lastAt=null;}
  update(features,now) {
    if(!features)return this.value;
    if(!this.reference){this.reference={...features};this.lastAt=now;return 0;}
    const ratios=[];
    for(const name of ['eyes','ears'])if(this.reference[name]&&features[name])ratios.push({value:features[name]/this.reference[name],weight:name==='eyes'?.7:.3});
    if(!ratios.length)return this.value;
    const ratio=ratios.reduce((sum,r)=>sum+r.value*r.weight,0)/ratios.reduce((sum,r)=>sum+r.weight,0);
    if(!Number.isFinite(ratio)||ratio<.35||ratio>2.8)return this.value;
    const dt=this.lastAt===null?.06:clamp((now-this.lastAt)/1000,.01,.15);this.lastAt=now;
    this.ratio+=(ratio-this.ratio)*(1-Math.exp(-dt*9));
    const logarithm=Math.log(this.ratio),distance=Math.max(0,Math.abs(logarithm)-.065)/.20;
    this.value=Math.sign(logarithm)*clamp(distance,0,1);return this.value;
  }
}
