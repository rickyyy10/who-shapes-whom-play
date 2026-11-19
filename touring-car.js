import * as T from './vendor/three.module.js';

// Roadside estate car. Local -X is the nose and +Z is the open passenger window.
export function createCarBody() {
  const root = new T.Group();
  const lacquer = new T.MeshStandardMaterial({color:0x889078,roughness:.63,metalness:.13});
  const roofPaint = new T.MeshStandardMaterial({color:0xbab69e,roughness:.73,metalness:.06});
  const brush = new T.TextureLoader().load(new URL('./textures/brushwork.webp',import.meta.url).href);
  brush.wrapS = brush.wrapT = T.RepeatWrapping;
  brush.anisotropy = 4;
  for (const paint of [lacquer,roofPaint]) {
    paint.onBeforeCompile = shader => {
      shader.uniforms.paintBrush = {value:brush};
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>','#include <common>\nvarying vec3 vEnamel;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvEnamel = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>','#include <common>\nvarying vec3 vEnamel; uniform sampler2D paintBrush;')
        .replace('#include <color_fragment>',`#include <color_fragment>
          vec2 uvPaint = vec2(vEnamel.x + .21*vEnamel.z, vEnamel.y + .79*vEnamel.z);
          float mark = texture2D(paintBrush, uvPaint*.73).r - .5;
          diffuseColor.rgb *= vec3(1.) + mark*vec3(.33,.29,.24);`);
    };
  }
  const surface = (color,roughness=.76,metalness=0) => new T.MeshStandardMaterial({color,roughness,metalness});
  const rubber = surface(0x3b3c36);
  const metal = surface(0xa7a698,.45,.31);
  const interior = surface(0x514d41);
  const leather = surface(0x7d7159);
  const seam = surface(0x585e50);
  const headlamp = surface(0xe0d4aa,.32);
  const taillamp = surface(0x956451,.4);
  const glass = surface(0x718783,.36,.13);
  glass.side = T.DoubleSide;
  const scenery = new T.TextureLoader().load(new URL('./textures/mountain-light.webp',import.meta.url).href);
  scenery.colorSpace = T.SRGBColorSpace;
  scenery.wrapS = T.MirroredRepeatWrapping;
  glass.onBeforeCompile = shader => {
    shader.uniforms.scenery = {value:scenery};
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform sampler2D scenery;')
      .replace('#include <opaque_fragment>',`vec3 reflected = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec2 landscapeUV = vec2(atan(reflected.z,reflected.x)/PI+.5, clamp(.3+.46*reflected.y, .04,.94));
        vec3 landscape = texture2D(scenery,landscapeUV).rgb * vec3(.76,.88,.89);
        outgoingLight = mix(outgoingLight,landscape,.36);
        #include <opaque_fragment>`);
  };

  function mesh(geometry, material, x=0, y=0, z=0, parent=root) {
    const part = new T.Mesh(geometry,material);
    part.position.set(x,y,z);
    part.receiveShadow = true;
    parent.add(part);
    return part;
  }
  function rod(a,b,r,material) {
    const start=new T.Vector3(...a), end=new T.Vector3(...b);
    const delta=end.clone().sub(start);
    const part=mesh(new T.CylinderGeometry(r,r,delta.length(),8),material);
    part.position.copy(start.addScaledVector(delta,.5));
    part.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    return part;
  }
  function extrude(path,depth,bevel,material,x,y,z) {
    return mesh(new T.ExtrudeGeometry(path,{depth,bevelEnabled:true,bevelSize:bevel,
      bevelThickness:bevel,bevelSegments:4,curveSegments:12}),material,x,y,z);
  }
  function roundedRect(length,width,r) {
    const x=length/2,y=width/2,s=new T.Shape();
    s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);
    s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);s.lineTo(-x+r,y);
    s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);
    return s;
  }

  // Both wheel arches are openings in the body silhouette.
  const body = new T.Shape();
  body.moveTo(-1.64,.36);body.quadraticCurveTo(-1.74,.4,-1.70,.62);
  body.quadraticCurveTo(-1.68,.76,-1.46,.80);body.quadraticCurveTo(-1.16,.84,-.90,.84);
  body.quadraticCurveTo(.15,.88,1.41,.85);body.quadraticCurveTo(1.62,.85,1.66,.70);
  body.lineTo(1.66,.48);body.quadraticCurveTo(1.65,.35,1.52,.35);
  for (const axle of [1.06,-1.06]) {
    body.lineTo(axle+.378,.35);
    body.absarc(axle,.35,.378,0,Math.PI,false);
  }
  body.closePath();
  const shell=extrude(body,1.28,.045,lacquer,0,0,-.64);
  shell.castShadow=true;

  const roof=extrude(roundedRect(1.89,1.06,.15),.025,.054,roofPaint,.29,1.39,0);
  roof.rotation.x=-Math.PI/2;
  roof.castShadow=true;

  // Slight curvature in each end window softens its reflection against the roof.
  function windscreen(base,top,bulge) {
    const pts=[],indices=[];
    for(let i=0;i<=8;i++){
      const t=i/8*2-1,curve=bulge*(1-t*t);
      pts.push(base+curve,.855,.628*t,top+curve*.55,1.377,.516*t);
      if(i){const k=i*2;indices.push(k-2,k-1,k,k,k-1,k+1);}
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    g.setIndex(indices);g.computeVertexNormals();mesh(g,glass);
  }
  windscreen(-1.00,-.60,-.047);
  windscreen(1.52,1.19,.039);

  const wheels=[];
  const tireProfile=[[.155,-.073],[.235,-.088],[.288,-.078],[.315,-.050],
    [.318,.045],[.295,.076],[.225,.09],[.155,.074],[.155,-.073]].map(([r,z])=>new T.Vector2(r,z));
  const tire=new T.LatheGeometry(tireProfile,36);
  const rim=new T.CylinderGeometry(.183,.183,.032,32);
  const hub=new T.SphereGeometry(1,20,12);
  const slot=new T.CylinderGeometry(.024,.024,.007,10);
  const seatBack=roundedRect(.17,.38,.065);
  for(const sign of [-1,1]){
    const z=(width)=>sign*width;
    // Low roof rails stay inside the drip edge and follow the long roofline.
    for (const x of [-.36,.91]) rod([x,1.458,z(.403)],[x,1.50,z(.403)],.021,seam);
    rod([-.40,1.50,z(.403)],[.95,1.50,z(.403)],.015,metal);
    // Sloping pillars frame an open front window. The visitor and phone are animated separately.
    for(const [lower,upper,r,mat] of [[-1.00,-.60,.032,lacquer],[.18,.19,.034,seam],[1.52,1.19,.045,lacquer]]) {
      rod([lower,.846,z(.63)],[upper,1.38,z(.523)],r,mat);
    }
    const side=new T.BufferGeometry();
    side.setAttribute('position',new T.Float32BufferAttribute([
      .21,.864,z(.634),1.48,.854,z(.634),1.17,1.366,z(.523),.22,1.366,z(.523)],3));
    side.setIndex([0,1,2,0,2,3]);side.computeVertexNormals();mesh(side,glass);
    rod([.89,.856,z(.636)],[.85,1.368,z(.524)],.014,metal);
    rod([-.97,.86,z(.646)],[1.49,.86,z(.646)],.013,metal);
    rod([.17,.817,z(.686)],[.13,.401,z(.686)],.005,seam);
    for(const x of [-.02,.89])rod([x-.057,.771,z(.697)],[x+.057,.771,z(.697)],.013,metal);
    for (const x of [-.13,.80]) {
      const seat=extrude(seatBack,.30,.037,leather,x,.93,z(.32)-.15);
      seat.rotation.z=-.14;
    }

    for(const x of [-1.06,1.06]){
      const wheel=new T.Group();wheel.position.set(x,.329,z(.648));root.add(wheel);wheels.push(wheel);
      const tread=mesh(tire,rubber,0,0,0,wheel);tread.rotation.x=Math.PI/2;tread.castShadow=true;
      mesh(rim,metal,0,0,z(.078),wheel).rotation.x=Math.PI/2;
      mesh(hub,metal,0,0,z(.1),wheel).scale.set(.097,.097,.03);
      for(let n=0;n<6;n++){
        const a=n*Math.PI/3;
        mesh(slot,seam,.135*Math.cos(a),.135*Math.sin(a),z(.096),wheel).rotation.x=Math.PI/2;
      }
    }
    const lamp=mesh(hub,headlamp,-1.71,.64,z(.46));lamp.scale.set(.037,.09,.134);
    const rear=extrude(roundedRect(.205,.095,.035),.026,.009,taillamp,1.697,.67,z(.505));
    rear.rotation.y=Math.PI/2;
    const mirror=mesh(hub,lacquer,-.78,.94,z(.73));mirror.scale.set(.072,.052,.086);
    rod([-.76,.88,z(.625)],[-.78,.935,z(.727)],.017,seam);
  }
  const grille=extrude(roundedRect(.69,.129,.055),.018,.01,interior,-1.714,.58,0);
  grille.rotation.y=-Math.PI/2;
  for (const y of [.555,.598]) rod([-1.736,y,-.29],[-1.736,y,.29],.008,metal);
  const rearPlate=extrude(roundedRect(.34,.088,.012),.012,.003,roofPaint,1.707,.574,0);
  rearPlate.rotation.y=Math.PI/2;
  for (const x of [-1.723,1.693]) {
    const bumper=extrude(roundedRect(1.26,.072,.032),.046,.018,metal,x,.411,0);
    bumper.rotation.y=x<0?-Math.PI/2:Math.PI/2;
  }
  return {
    root,
    // Derive rotation from vehicle position so a stopped car always has still wheels.
    roll(worldX) {for(const wheel of wheels)wheel.rotation.z=-worldX/.318;},
    dispose() {
      const geometries=new Set(), materials=new Set();
      root.traverse(part=>{if(part.isMesh){geometries.add(part.geometry);materials.add(part.material);}});
      for(const g of geometries)g.dispose();
      for(const m of materials)m.dispose();
      brush.dispose();
      scenery.dispose();
    },
  };
}
