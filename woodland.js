import * as T from './vendor/three.module.js';

const loader = new T.TextureLoader();
function painting(name, mirrored = false) {
  const map = loader.load(new URL('./textures/' + name + '.webp', import.meta.url).href);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  if (mirrored) map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
  return map;
}

// Grain is part of the environment materials, including when seen on the phone.
function environmentalGrain(material, fadesAtHorizon = false) {
  material.transparent = fadesAtHorizon;
  material.onBeforeCompile = shader => {
    if (fadesAtHorizon) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundXZ = (modelMatrix * vec4(position,1.)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
        .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          float radius = length(vGroundXZ) + 1.6*sin(dot(vGroundXZ,vec2(.41,-.27)));
          diffuseColor.a *= 1.-smoothstep(13.,37.,radius);`);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))-.5;
      gl_FragColor.rgb += grain * .021;`);
  };
  material.customProgramCacheKey = () => fadesAtHorizon ? 'painted-ground' : 'painted-scenery';
  return material;
}

export function enableWoodlandShadows(renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
}

// The painted horizon sits beyond two rows of freestanding trees. Warping
// each tree's plane gives its crown depth during the roadside camera move.
export function woodland(scene, replay, sunlight) {
  sunlight.castShadow = true;
  Object.assign(sunlight.shadow.camera, {left:-14,right:14,top:12,bottom:-12,near:.3,far:48});
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.mapSize.set(1024,1024);
  sunlight.shadow.bias = -.00035;
  sunlight.shadow.normalBias = .018;
  const skyMap = painting('mountain-light', true);
  skyMap.repeat.x = 4;
  const horizon = new T.Mesh(new T.CylinderGeometry(46,46,35,96,1,true),
    environmentalGrain(new T.MeshBasicMaterial({map:skyMap,side:T.BackSide,fog:false,toneMapped:false})));
  horizon.position.y = 10;
  scene.add(horizon);

  const grass = painting('earth-and-grass', true);
  grass.repeat.set(15,15);
  const ground = new T.Mesh(new T.PlaneGeometry(90,90),
    environmentalGrain(new T.MeshStandardMaterial({map:grass,color:0xf6f3dc,roughness:1}),true));
  ground.renderOrder = -3;
  ground.rotation.x = -Math.PI/2;
  ground.position.y = -.024;
  ground.receiveShadow = true;
  scene.add(ground);

  const treeMap = painting('woodland-oak');
  const canopy = new T.PlaneGeometry(1,1,12,8);
  const pos = canopy.attributes.position;
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i)+.5;
    pos.setXYZ(i,x,y,(.25-1.1*x*x)*Math.sin(y*Math.PI));
  }
  canopy.computeVertexNormals();
  const trees = [0xfff6e3,0xd7dbcc,0xe0dfcc,0xf4e6c9].map(color=>
    environmentalGrain(new T.MeshBasicMaterial({map:treeMap,color,side:T.DoubleSide,alphaTest:.43,alphaToCoverage:true})));
  function tree(x,z,width,height,angle,shade) {
    const mesh = new T.Mesh(canopy,trees[shade]);
    mesh.position.set(x,-.035,z); mesh.scale.set(width,height,Math.abs(width)); mesh.rotation.y=angle;
    mesh.castShadow = true;
    scene.add(mesh);
  }
  // Leave the playable shoulder and the entire route to the passenger window open.
  for (const [z,count] of [[-5.6,10],[-11.3,13],[14,11],[21,12]]) {
    if (!replay && z > 10) continue;
    for(let i=0;i<count;i++) {
      const seed = i*2.399 + z;
      const x = (i-(count-1)/2)*4.9 + Math.sin(seed)*1.55;
      const h = 4.3 + (1+Math.cos(seed*2.1))*1.55;
      tree(x,z+1.5*Math.sin(seed*2),h*(.68+.18*Math.sin(seed))*(i%3===1?-1:1),
        h,Math.sin(seed)*.27,(i+count)%4);
    }
  }
  tree(-10,6.4,4.3,6.5,-.37,1);
  tree(10.6,7.3,-4.2,6,.38,0);

  const pigment = loader.load(new URL('./textures/brushwork.webp',import.meta.url).href);
  pigment.wrapS = pigment.wrapT = T.RepeatWrapping;
  pigment.repeat.set(32,1.45);
  pigment.anisotropy = 8;
  const road = new T.Mesh(new T.PlaneGeometry(86,3.9), environmentalGrain(
    new T.MeshStandardMaterial({color:0x99998b,map:pigment,bumpMap:pigment,bumpScale:.002,roughness:.96}),true));
  road.renderOrder=-2;
  road.rotation.x=-Math.PI/2;
  road.position.y=.012;
  road.receiveShadow=true;
  scene.add(road);
  const stripeGeometry = new T.PlaneGeometry(1,1);
  const stripeMaterial = environmentalGrain(new T.MeshStandardMaterial({color:0xc3bfa9,roughness:1}),true);
  function marking(x,z,length,width) {
    const stripe = new T.Mesh(stripeGeometry,stripeMaterial);
    stripe.rotation.x = -Math.PI/2;
    stripe.position.set(x,.018,z);
    stripe.scale.set(length,width,1);
    stripe.receiveShadow = true;
    stripe.renderOrder = -1;
    scene.add(stripe);
  }
  for (const z of [-1.82,1.82]) marking(0,z,84,.048);
  for (let x=-39;x<=39;x+=3) marking(x,0,1.25,.052);
  return () => {
    stripeGeometry.dispose();
    stripeMaterial.dispose();
    pigment.dispose();
    sunlight.shadow.dispose();
    for (const mat of [...trees,ground.material,horizon.material,road.material]) mat.dispose();
    for (const mesh of [road,ground,horizon]) mesh.geometry.dispose();
    for (const tex of [skyMap,grass,treeMap]) tex.dispose();
    canopy.dispose();
  };
}
