import * as THREE from './vendor/three.module.js';

const sphere=new THREE.SphereGeometry(1,18,12);
const ink=new THREE.MeshBasicMaterial({color:0x263c37,side:THREE.BackSide});
const colors=new Map();
function shape(parent,geometry,color,position=[0,0,0],scale=[1,1,1],outline=true) {
  if(!colors.has(color))colors.set(color,new THREE.MeshToonMaterial({color}));
  const mesh=new THREE.Mesh(geometry,colors.get(color));mesh.position.set(...position);mesh.scale.set(...scale);
  if(outline){const border=new THREE.Mesh(geometry,ink);border.scale.setScalar(1.045);mesh.add(border);}
  parent.add(mesh);return mesh;
}
const ball=(parent,color,position,scale,outline=true)=>shape(parent,sphere,color,position,scale,outline);
const bow=x=>.055*Math.max(0,1-(x/.365)**2);

function sausage(root) {
  // A single rounded casing, slightly curved, with pinched ends and three cuts.
  const casing=new THREE.CapsuleGeometry(.105,.52,8,18);casing.rotateZ(-Math.PI/2);
  const p=casing.attributes.position;
  for(let i=0;i<p.count;i++)p.setZ(i,p.getZ(i)+bow(p.getX(i)));
  casing.computeVertexNormals();
  shape(root,casing,0xc97555).name='Sausage casing';
  for(const sign of [-1,1]) {
    ball(root,0xb46147,[sign*.366,0,0],[.025,.037,.037],false);
    const tip=shape(root,new THREE.ConeGeometry(.045,.065,7),0xd78b68,[sign*.402,0,0]);
    tip.rotation.z=sign*Math.PI/2;
  }
  for(const center of [-.14,0,.14]) {
    const points=[-.8,-.4,0,.4,.8].map(angle=>{
      const x=center+angle*.025;
      return new THREE.Vector3(x,Math.cos(angle)*.107,Math.sin(angle)*.107+bow(x));
    });
    shape(root,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),10,.009,6,false),0x884936,[0,0,0],[1,1,1],false);
  }
}

// Shared by the live scene, held food, replay and character preview.
export function createFood(type) {
  const root=new THREE.Group();root.name=type==='meat'?'Sausage':type;
  if(type==='fruit') {
    ball(root,0xeb9849,[0,0,0],[.22,.23,.22]);
    const leaf=ball(root,0x47774a,[.07,.23,0],[.12,.035,.06]);leaf.rotation.z=.45;
    shape(root,new THREE.BoxGeometry(1,1,1),0x77563c,[0,.24,0],[.035,.12,.035]);
  } else if(type==='peanut') {
    for(const x of [-.11,.11]) {
      ball(root,0xc7975d,[x,0,0],[.16,.12,.13]);
      for(const z of [-.06,.04])ball(root,0xad7e49,[x,.106,z],[.065,.012,.015]);
    }
  } else if(type==='meat')sausage(root);
  return root;
}
