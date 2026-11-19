import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {keyboardMotion} from './motion.mjs?v=8';

const clamp=THREE.MathUtils.clamp;
const smooth=(a,b,v)=>THREE.MathUtils.smoothstep(v,a,b);
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const UP=V(0,1,0),X=V(1,0,0);
const mix=(a,b,t)=>a+(b-a)*t;
function contactShadow(){
  const pixels=new Uint8Array(32*32*4);
  for(let y=0;y<32;y++)for(let x=0;x<32;x++){
    const i=(y*32+x)*4,r=Math.hypot((x-15.5)/15.5,(y-15.5)/15.5);
    pixels[i]=62;pixels[i+1]=67;pixels[i+2]=51;pixels[i+3]=Math.round(Math.pow(Math.max(0,1-r),2)*95);
  }
  const map=new THREE.DataTexture(pixels,32,32);map.needsUpdate=true;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2.0,2.0),new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  mesh.rotation.x=-Math.PI/2;mesh.position.y=.018;return mesh;
}
const gradient=new THREE.DataTexture(new Uint8Array([135,168,209,242]),4,1,THREE.RedFormat);
gradient.minFilter=gradient.magFilter=THREE.LinearFilter;gradient.needsUpdate=true;

function inkMaterial(source,colors) {
  if(source.name.startsWith('INK'))return new THREE.MeshBasicMaterial({color:source.color,side:THREE.FrontSide});
  const m=new THREE.MeshToonMaterial({color:source.color,vertexColors:colors,gradientMap:gradient,
    map:source.map,alphaMap:source.alphaMap,alphaTest:source.alphaTest,side:source.side,
    transparent:source.transparent,opacity:source.opacity,depthWrite:source.depthWrite});
  if(source.map){source.map.anisotropy=4;m.alphaToCoverage=source.alphaTest>0;}
  m.name=source.name;
  // Noise follows bind-space skin coordinates, so pigment stays on the moving animal.
  m.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vInkPoint;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvInkPoint = position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vInkPoint;
      float pigmentHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float pigmentNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(pigmentHash(i),pigmentHash(i+vec2(1.,0.)),f.x),mix(pigmentHash(i+vec2(0.,1.)),pigmentHash(i+vec2(1.)),f.x),f.y);}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 paper=vInkPoint.xy+vInkPoint.z*vec2(.37,.23);
        float wash=pigmentNoise(paper*8.)*.65+pigmentNoise(paper*25.)*.25+pigmentNoise(paper*105.)*.10;
        diffuseColor.rgb *= .91 + wash*.17;`);
  };
  return m;
}

// Analytic two-bone IK: the pole selects the bend plane and avoids frame-to-frame flips.
export function twoBoneJoint(start,target,pole,l1,l2) {
  const direction=target.clone().sub(start),distance=clamp(direction.length(),.0001,l1+l2-.0001);
  direction.normalize();
  const bend=pole.clone().sub(start);bend.addScaledVector(direction,-bend.dot(direction));
  if(bend.lengthSq()<1e-8)bend.copy(Math.abs(direction.y)<.9?UP:X).addScaledVector(direction,-direction.dot(Math.abs(direction.y)<.9?UP:X));
  bend.normalize();
  const along=clamp((l1*l1-l2*l2+distance*distance)/(2*distance),-l1,l1);
  return start.clone().addScaledVector(direction,along).addScaledVector(bend,Math.sqrt(Math.max(0,l1*l1-along*along)));
}

export class InkMacaque {
  constructor(url=new URL('./models/macaque_ink_v2.glb?v=16-fur',import.meta.url)) {
    this.root=new THREE.Group();this.root.name='InkMacaque';this.root.scale.setScalar(.86);
    this.shadow=contactShadow();this.root.add(this.shadow);
    this.bones={};this.rest={};this.grips={};this.disposed=false;this.loaded=false;
    const loader=new GLTFLoader();
    // The local server permits blob images via img-src, but deliberately keeps
    // connect-src restricted to self. Decode embedded GLB images through <img>
    // rather than ImageBitmapLoader's fetch(blob:) path.
    loader.register(parser=>({name:'LOCAL_IMAGE_DECODER',beforeRoot(){
      parser.textureLoader=new THREE.TextureLoader(parser.options.manager).setCrossOrigin('anonymous');
    }}));
    this.ready=loader.loadAsync(String(url)).then(gltf=>{
      if(this.disposed){this.disposeObject(gltf.scene);return;}
      this.model=gltf.scene;this.root.add(this.model);
      const skeletons=new Set();gltf.scene.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});
      for(const skeleton of skeletons)skeleton.pose();
      this.root.updateMatrixWorld(true);
      const materials=new Map();
      gltf.scene.traverse(o=>{
        if(o.isBone){this.bones[o.name]=o;this.rest[o.name]={q:o.quaternion.clone(),p:o.position.clone(),scale:o.scale.clone()};}
        if(o.isMesh){
          o.frustumCulled=false;
          const convert=m=>{const key=m.uuid+!!o.geometry.attributes.color;if(!materials.has(key))materials.set(key,inkMaterial(m,!!o.geometry.attributes.color));return materials.get(key);};
          const old=Array.isArray(o.material)?o.material:[o.material];
          o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);
          old.forEach(m=>m.dispose());
        }
      });
      // Store the painted nose landmark in head space before posing the rig.
      const nose=gltf.scene.getObjectByName('Tiny_brown_nose')??gltf.scene.getObjectByName('Tiny brown nose');
      if(nose){nose.geometry.computeBoundingSphere();this.noseLocal=this.bones.Head.worldToLocal(nose.localToWorld(nose.geometry.boundingSphere.center.clone()));}
      for(const side of ['Left','Right']){
        const grip=new THREE.Group();grip.name=side+'FoodGrip';grip.position.set(0,.16,-.015);
        this.bones[side+'Hand'].add(grip);this.grips[side.toLowerCase()]=grip;
      }
      this.clips=gltf.animations;this.loaded=true;
      if(this.pending)this.pose(...this.pending);
      return this;
    });
  }
  world(local){return this.root.localToWorld(local.clone());}
  point(name){return this.bones[name].getWorldPosition(V());}
  nosePosition(){return this.bones.Head.localToWorld(this.noseLocal?.clone()??V(0,.21,.42));}
  direction(local){return local.clone().applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));}
  reset(){for(const [name,b] of Object.entries(this.bones)){const r=this.rest[name];b.position.copy(r.p);b.quaternion.copy(r.q);b.scale.copy(r.scale);}this.root.updateMatrixWorld(true);}
  aim(name,worldDirection,axis=UP) {
    const bone=this.bones[name];if(!bone)return;
    const parentQ=bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const desired=worldDirection.clone().normalize().applyQuaternion(parentQ.invert());
    const rest=this.rest[name].q,restAxis=axis.clone().applyQuaternion(rest);
    bone.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(restAxis,desired).multiply(rest));
    bone.updateWorldMatrix(false,true);
  }
  solve(upperName,lowerName,endName,target,pole) {
    const start=this.point(upperName),lower=this.point(lowerName),end=this.point(endName);
    const l1=start.distanceTo(lower),l2=lower.distanceTo(end),delta=target.clone().sub(start);
    if(delta.length()>l1+l2-.001)target=start.clone().add(delta.setLength(l1+l2-.001));
    const joint=twoBoneJoint(start,target,pole,l1,l2);
    this.aim(upperName,joint.clone().sub(start));
    this.aim(lowerName,target.clone().sub(this.point(lowerName)));
  }
  positionBone(name,local) {
    const bone=this.bones[name];bone.position.copy(bone.parent.worldToLocal(this.world(local)));bone.updateWorldMatrix(false,true);
  }
  // Each sample is self-contained: replay seeking never depends on animation history.
  pose(character,frame={}) {
    this.pending=[character,frame];if(!this.loaded)return;
    const c=character??{x:((frame.x??.27)-.5)*12,z:3.35,yaw:Math.PI,phase:0,stand:0,speed:0,time:0};
    this.root.position.set(c.x,0,c.z);this.root.rotation.set(0,c.yaw,0);this.reset();
    const a=c.action,progress=a?.progress??0;
    const sniff=a?.kind==='sniff'?smooth(0,.28,progress)*(1-smooth(.76,1,progress)):0;
    const sniffPulse=a?.kind==='sniff'?[.43,.63].reduce((sum,center)=>sum+Math.exp(-Math.pow((progress-center)/.045,2)),0):0;
    const moving=clamp(c.speed/1.5,0,1),phase=c.phase;
    const picking=a?.kind==='pick'&&!a.approaching;
    const contactProgress=.62/1.15;
    const bend=picking?smooth(0,.24,progress)*(1-smooth(.58,1,progress)):0;
    const motion=frame.motion??keyboardMotion(new Set([
      ...(frame.leftArm==='raise'?['leftRaise']:frame.leftArm==='reach'?['leftReach']:[]),
      ...(frame.rightArm==='raise'?['rightRaise']:frame.rightArm==='reach'?['rightReach']:[]),
      ...(frame.crouch?['crouch']:[])]));
    // The torso stays on all fours, including old replay samples with stand=1.
    // Interaction moves one forepaw while the other three limbs support it.
    this.shadow.scale.set(.65,1.05,1);this.shadow.position.z=.12;
    const bob=Math.sin(phase*2)*.025*moving+(Math.sin(c.time*2.1)*.008)*(1-moving);
    const pelvisY=.83-bend*.1+bob;
    this.positionBone('Hips',V(0,pelvisY,-.28));
    const pitch=1.17+bend*.14;
    const roll=Math.sin(phase)*.035*moving;
    const trunk=V(-Math.sin(roll),Math.cos(pitch),Math.sin(pitch)).normalize();
    for(const name of ['Hips','Spine','Chest'])this.aim(name,this.direction(trunk));
    // Keep the face legible while the trunk lowers into a quadruped stance.
    const neck=V(0,Math.cos(pitch*.28),Math.sin(pitch*.28)+sniff*.07+sniffPulse*.025);
    this.aim('Neck',this.direction(neck));this.aim('Head',this.direction(V(0,1,.16)));
    if(sniff){this.bones.Head.rotateX(sniff*.055+sniffPulse*.025);this.bones.Head.updateWorldMatrix(false,true);}
    if(!a){
      this.bones.Head.rotateY(-(motion.headYaw??0));this.bones.Head.rotateX(motion.headPitch??0);
      this.bones.Head.rotateZ(motion.headRoll??0);this.bones.Head.updateWorldMatrix(false,true);
    }
    const stance=.64;
    const stroke=.98*stance/.86;
    const gait=smooth(.01,.18,moving);
    const foot=(offset,baseZ,height=.14)=>{
      const t=((phase/(Math.PI*2)+offset)%1+1)%1;
      let z,y=0;
      if(t<stance)z=stroke/2-stroke*t/stance;
      else {const swing=(t-stance)/(1-stance);z=-stroke/2+stroke*smooth(0,1,swing);y=Math.sin(swing*Math.PI)*.16;}
      return {z:baseZ+z*gait,y:height+y*gait};
    };
    for(const [side,sign,offset] of [['Left',1,0],['Right',-1,.5]]) {
      const f=foot(offset,-.47);
      this.solve(side+'UpperLeg',side+'LowerLeg',side+'Foot',this.world(V(sign*.24,f.y,f.z)),this.world(V(sign*.38,.45,.65)));
      this.aim(side+'Foot',this.direction(V(0,-.12,1)));
    }
    for(const [side,sign,offset] of [['Left',1,.75],['Right',-1,.25]]) {
      const key=side.toLowerCase(),handName=side+'Hand';
      const f=foot(offset,.56,.23);
      const wrist=V(sign*.34,f.y,f.z),pole=V(sign*.6,.6,-.55);
      let palmDirection=V(0,-.72,.69).normalize();
      const holding=frame.heldFood?.hand===key;
      const releasing=a?.hand===key&&(a.kind==='eat'||a.kind==='drop');
      const releaseAt=a?.kind==='eat'?.72/1.15:.46/.8;
      const carry=holding?1:releasing?1-smooth(releaseAt,1,progress):0;
      const carryWrist=V(sign*.28,.68,.72),carryPole=V(sign*.65,.65,-.2);
      const carryPalm=V(-sign*.2,.3,1).normalize();
      wrist.lerp(carryWrist,carry);pole.lerp(carryPole,carry);palmDirection.lerp(carryPalm,carry).normalize();
      if(picking&&a.hand===key) {
        const foodWorld=V(a.target.x,.2,a.target.z),localFood=this.root.worldToLocal(foodWorld);
        const reach=smooth(0,.43,progress),retract=smooth(contactProgress,.98,progress);
        const gripDirection=V(0,-.45,.89).normalize();
        const contactWrist=localFood.clone().addScaledVector(gripDirection,-.16);
        wrist.lerp(contactWrist,reach);wrist.lerp(carryWrist,retract);
        palmDirection.lerp(gripDirection,reach).lerp(carryPalm,retract).normalize();
        pole.lerp(V(sign*.8,.55,-.15),reach).lerp(carryPole,retract);
      }
      if(a?.kind==='eat'&&a.hand===key) {
        const mouth=this.point('Head');const mouthLocal=this.root.worldToLocal(mouth).add(V(0,.14,.34));
        const up=smooth(0,.4,progress)*(1-smooth(.74,1,progress));
        wrist.lerp(mouthLocal.add(V(sign*.04,-.1,-.11)),up);palmDirection.lerp(V(-sign*.2,.8,.3).normalize(),up);
      }
      if(a?.kind==='sniff'&&a.hand===key) {
        const nose=this.root.worldToLocal(this.nosePosition());
        const sniffPalm=V(-sign*.25,.75,.6).normalize();
        const sniffWrist=nose.add(V(sign*.035,-.08,.20)).addScaledVector(sniffPalm,-.16);
        wrist.lerp(sniffWrist,sniff);palmDirection.lerp(sniffPalm,sniff).normalize();
        pole.lerp(V(sign*.65,.8,.25),sniff);
      }
      if(a?.kind==='drop'&&a.hand===key){const reach=smooth(0,.38,progress)*(1-smooth(.65,1,progress));wrist.lerp(V(sign*.38,.65,.62),reach);palmDirection.lerp(V(0,-.6,1).normalize(),reach);}
      this.solve(side+'UpperArm',side+'ForeArm',handName,this.world(wrist),this.world(pole));
      this.aim(handName,this.direction(palmDirection));
      for(const name of ['Thumb','Index','Middle','Ring','Pinky'])for(let i=1;i<=3;i++){
        const bone=this.bones[side+name+i];if(!bone)continue;
        let angle=frame.hands?.[key]?.fingers?.[name.toLowerCase()]?.[i-1]??.12;
        if(!a&&!holding&&!frame.hands?.[key])angle=.08;
        if(holding)angle=name==='Thumb'?.55:.8;
        if(picking&&a.hand===key)angle=mix(.08,name==='Thumb'?.55:.9,smooth(.43,contactProgress+.025,progress));
        if(a?.kind==='drop'&&a.hand===key)angle=mix(.85,.04,smooth(.4,.6,progress));
        bone.rotateX(-clamp(angle,0,1.4));
      }
    }
    for(let i=1;i<=4;i++){
      const tail=this.bones['Tail0'+i];if(!tail)continue;
      tail.rotateZ(Math.sin(c.time*1.5-i*.6)*.045+Math.sin(phase-i*.7)*.07*moving);
      tail.rotateX(-.12);
    }
    this.root.updateMatrixWorld(true);
  }
  handPosition(side){return this.loaded?this.grips[side]?.getWorldPosition(V()):null;}
  disposeObject(object){const materials=new Set(),geometries=new Set(),skeletons=new Set(),textures=new Set();object.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}if(o.isSkinnedMesh)skeletons.add(o.skeleton);});for(const g of geometries)g.dispose();for(const m of materials){if(m.map)textures.add(m.map);if(m.alphaMap)textures.add(m.alphaMap);m.dispose();}for(const t of textures)t.dispose();for(const s of skeletons)s.dispose();}
  dispose(){this.disposed=true;if(this.model)this.disposeObject(this.model);this.shadow.geometry.dispose();this.shadow.material.map.dispose();this.shadow.material.dispose();}
}
