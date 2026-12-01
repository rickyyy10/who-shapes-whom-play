import * as T from './vendor/three.module.js';
import { G, SKY_TOP, HORIZON_HEX, gradMap, toon, toonPart } from './toon-style.js';
import { ROCK_COLLIDERS, TREE_COLLIDERS, GUARDRAILS, treeBranch } from './world-colliders.mjs?v=62';

export function enableWoodlandShadows(renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
}

// Deterministic seeded PRNG so the mountain reserve layout is identical in gameplay and replay
function makeRng(seed0 = 19) {
  let s = seed0 | 0;
  const rand = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    rand,
    range: (a, b) => a + (b - a) * rand(),
    pick: arr => arr[Math.floor(rand() * arr.length)],
  };
}

export function woodland(scene, replay, sunlight) {
  const { rand, range, pick } = makeRng(19);
  const ownedGeos = [], ownedMats = [], swayCrowns = [], clouds = [];

  sunlight.castShadow = true;
  Object.assign(sunlight.shadow.camera, { left: -18, right: 18, top: 15, bottom: -15, near: 0.5, far: 58 });
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.bias = -0.0005;
  sunlight.shadow.normalBias = 0.024;
  scene.add(sunlight.target);

  const hemi = new T.HemisphereLight(0xd8ecff, 0x7f9a62, 0.75);
  scene.add(hemi);

  // ---------- 1. BotW gradient sky dome ----------
  const skyGeo = new T.SphereGeometry(330, 32, 16);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new T.Color(SKY_TOP) },
      hor: { value: new T.Color(HORIZON_HEX) },
      warm: { value: new T.Color(0xfff1d8) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 warm; varying vec3 vP;
      void main(){
        vec3 d = normalize(vP);
        float t = clamp(d.y * 2.4, 0.0, 1.0);
        vec3 c = mix(hor, top, pow(t, 0.75));
        c = mix(c, warm, pow(max(dot(d, normalize(vec3(-0.55, 0.28, 0.65))), 0.0), 6.0) * 0.32);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new T.Mesh(skyGeo, skyMat);
  scene.add(sky);
  ownedGeos.push(skyGeo); ownedMats.push(skyMat);

  // ---------- 2. Low-poly faceted meadow ground (flat across playable [-44,44] area) ----------
  function groundHeight(x, z) {
    const edge = Math.max(Math.abs(x) - 45, Math.abs(z) - 45, 0);
    if (edge <= 0) return -0.018;
    const k = T.MathUtils.smoothstep(edge, 0, 18);
    const wave = Math.sin(x * 0.09) * Math.cos(z * 0.08) * 2.2 + Math.sin(x * 0.04 + z * 0.05) * 3.2 + 2.4;
    return -0.018 + k * wave * (Math.abs(z) < 4.5 ? 0 : 1);
  }
  {
    let g = new T.PlaneGeometry(168, 168, 84, 84);
    g.rotateX(-Math.PI / 2);
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i) + range(-0.25, 0.25), z = pa.getZ(i) + range(-0.25, 0.25);
      pa.setXYZ(i, x, groundHeight(x, z), z);
    }
    g = g.toNonIndexed();
    g.computeVertexNormals();
    const p = g.attributes.position, cols = [];
    const greens = [0x8cbf68, 0x7fb35f, 0x9cc874, 0x76a95c, 0xa7cf7a].map(h => new T.Color(h));
    const dirt = new T.Color(0xcab68c), olive = new T.Color(0x5f8f55), c = new T.Color();
    for (let i = 0; i < p.count; i += 3) {
      const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const dz = Math.abs(cz);
      c.copy(pick(greens)).lerp(olive, T.MathUtils.clamp(cy / 8, 0, 0.55));
      if (dz < 3.25) c.lerp(dirt, 0.86);
      else if (dz < 4.7) c.lerp(dirt, 0.38 * (1 - (dz - 3.25) / 1.45));
      for (let k = 0; k < 3; k++) cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    const ground = new T.Mesh(g, toon(0xffffff, { vertexColors: true, rim: 0 }));
    ground.renderOrder = -3;
    ground.receiveShadow = true;
    scene.add(ground);
    ownedGeos.push(g);
  }

  // ---------- 3. Cel-shaded two-lane mountain road + lane markings ----------
  const roadGeo = new T.PlaneGeometry(168, 3.9);
  roadGeo.rotateX(-Math.PI / 2);
  const road = new T.Mesh(roadGeo, toon(0x8c8980, { rim: 0 }));
  road.position.y = 0.01;
  road.renderOrder = -2;
  road.receiveShadow = true;
  scene.add(road);
  ownedGeos.push(roadGeo);

  const stripeGeo = new T.PlaneGeometry(1, 1);
  stripeGeo.rotateX(-Math.PI / 2);
  ownedGeos.push(stripeGeo);
  const edgeMat = toon(0xf3efe2, { rim: 0 });
  const dashMat = toon(0xf1cf63, { rim: 0 });
  function marking(x, z, len, wid, mat) {
    const s = new T.Mesh(stripeGeo, mat);
    s.position.set(x, 0.016, z);
    s.scale.set(len, 1, wid);
    s.receiveShadow = true;
    s.renderOrder = -1;
    scene.add(s);
  }
  for (const z of [-1.82, 1.82]) marking(0, z, 168, 0.075, edgeMat);
  for (let x = -78; x <= 78; x += 3.2) marking(x, 0, 1.35, 0.08, dashMat);

  // Shared beam dimensions keep the visible top at the playable foot height.
  const railParts=[];
  for(const r of GUARDRAILS) {
    const x=(r.start+r.end)/2,len=r.end-r.start;
    railParts.push([x,r.height-.09,r.z,len,.18,.28,0xa38360],
      [x,.44,r.z,len,.10,.14,0x886a50]);
    const bays=Math.ceil(len/2.2);
    for(let i=0;i<=bays;i++){
      const px=r.start+.10+(len-.20)*i/bays;
      railParts.push([px,.4,r.z,.19,.8,.2,0x735b47]);
      if(i===0||i===bays)railParts.push([px,r.height-.09,r.z,.09,.16,.287,0xf4cd78]);
    }
  }
  const railMesh=new T.InstancedMesh(G.box,toon(0xffffff,{rim:.16}),railParts.length);
  const railPose=new T.Object3D();
  for(const [i,[x,y,z,w,h,d,color]] of railParts.entries()){
    railPose.position.set(x,y,z);railPose.scale.set(w,h,d);railPose.updateMatrix();
    railMesh.setMatrixAt(i,railPose.matrix);railMesh.setColorAt(i,new T.Color(color));
  }
  railMesh.castShadow=railMesh.receiveShadow=true;scene.add(railMesh);

  // Solid low-poly roadside & meadow boulders (1:1 matched with ROCK_COLLIDERS) + tiny flat gravel
  const pebbleGroup = new T.Group();
  scene.add(pebbleGroup);
  for (const rk of ROCK_COLLIDERS) {
    const y0 = groundHeight(rk.x, rk.z);
    toonPart(pebbleGroup, G.ico0, rk.color,
      [rk.x, y0 + rk.r * 0.34, rk.z], [rk.r * 1.12, rk.r * 0.66, rk.r], rk.rot, 0.04, 0.18);
  }
  for (let i = 0; i < 36; i++) {
    const x = range(-48, 48), z = (rand() < 0.5 ? -1 : 1) * range(2.1, 3.6);
    const r = range(0.05, 0.085);
    toonPart(pebbleGroup, G.ico0, pick([0xa6a398, 0x95928a, 0xb5b0a2]),
      [x, r * 0.18, z], [r * 1.1, r * 0.32, r], [0, rand() * 6, 0], 0, 0.1);
  }

  // ---------- 4. BotW curved multi-blade grass tufts + soft flat wildflowers ----------
  const grassWind = { value: 0 };
  {
    const pos = [], nor = [], col = [], idx = [];
    const rootC = new T.Color(0x699e52), tipC = new T.Color(0xc4e684), tmpC = new T.Color();
    const blades = [
      { ang: 0.1, r0: 0.03, h: 0.34, bend: 0.16, w: 0.042 },
      { ang: 1.35, r0: 0.04, h: 0.29, bend: 0.14, w: 0.038 },
      { ang: 2.6, r0: 0.035, h: 0.36, bend: 0.18, w: 0.044 },
      { ang: 3.9, r0: 0.045, h: 0.26, bend: 0.13, w: 0.036 },
      { ang: 5.15, r0: 0.03, h: 0.31, bend: 0.15, w: 0.04 },
    ];
    const SEGS = 3;
    blades.forEach(b => {
      const baseV = pos.length / 3;
      const ca = Math.cos(b.ang), sa = Math.sin(b.ang), tx = -sa, tz = ca;
      const nx = ca * 0.16, ny = 0.987, nz = sa * 0.16;
      for (let j = 0; j <= SEGS; j++) {
        const t = j / SEGS;
        const out = b.r0 + b.bend * t * t;
        const y = b.h * (t - 0.18 * t * t * t);
        const hw = b.w * (1 - 0.78 * t * t);
        tmpC.copy(rootC).lerp(tipC, Math.pow(t, 0.85));
        for (const sgn of [-1, 1]) {
          pos.push(ca * out + tx * hw * sgn, y, sa * out + tz * hw * sgn);
          nor.push(nx, ny, nz);
          col.push(tmpC.r, tmpC.g, tmpC.b);
        }
      }
      for (let j = 0; j < SEGS; j++) {
        const a = baseV + j * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const tuftGeo = new T.BufferGeometry();
    tuftGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    tuftGeo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    tuftGeo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    tuftGeo.setIndex(idx);

    const grassMat = new T.MeshToonMaterial({ color: 0xffffff, gradientMap: gradMap, vertexColors: true, side: T.DoubleSide });
    grassMat.onBeforeCompile = sh => {
      sh.uniforms.uWindTime = grassWind;
      sh.vertexShader = 'uniform float uWindTime;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float hF = clamp(position.y / 0.34, 0.0, 1.0);
         #ifdef USE_INSTANCING
           vec3 wP = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #else
           vec3 wP = vec3(0.0);
         #endif
         float br = sin(uWindTime * 2.0 + wP.x * 0.22 + wP.z * 0.18) + 0.4 * sin(uWindTime * 3.4 + wP.x * 0.5 - wP.z * 0.35);
         transformed.x += br * 0.05 * hF * hF;
         transformed.z += br * 0.025 * hF * hF;`
      );
    };
    grassMat.customProgramCacheKey = () => 'botw-woodland-grass';

    const flGeo = new T.CylinderGeometry(0.075, 0.045, 0.022, 6);
    const N = 2800, NF = 320;
    const grassMesh = new T.InstancedMesh(tuftGeo, grassMat, N);
    const flMesh = new T.InstancedMesh(flGeo, toon(0xffffff, { rim: 0 }), NF);
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), c = new T.Color();
    const tints = [0xf6ffe0, 0xe6f8cb, 0xfffad6, 0xd9f2c2];
    let gi = 0, fi = 0;
    while (gi < N || fi < NF) {
      const x = range(-48, 48), z = range(-45, 45);
      const dz = Math.abs(z);
      if (dz < 3.65) continue;
      const edgeScale = T.MathUtils.smoothstep(dz, 3.6, 5.2) * 0.55 + 0.45;
      const y = groundHeight(x, z);
      if (gi < N) {
        e.set(range(-0.07, 0.07), range(-0.45, 0.45), range(-0.07, 0.07)); q.setFromEuler(e);
        const sc = range(0.8, 1.45) * edgeScale;
        m.compose(new T.Vector3(x, y - 0.01, z), q, new T.Vector3(sc, sc, sc));
        grassMesh.setMatrixAt(gi, m); grassMesh.setColorAt(gi, c.setHex(pick(tints))); gi++;
      } else {
        e.set(range(-0.12, 0.12), rand() * 6, range(-0.12, 0.12)); q.setFromEuler(e);
        const fs = range(0.75, 1.2);
        m.compose(new T.Vector3(x, y + 0.09, z), q, new T.Vector3(fs, 1, fs));
        flMesh.setMatrixAt(fi, m); flMesh.setColorAt(fi, c.setHex(pick([0xfffdf5, 0xffe88c, 0xf8c6d8, 0xcbe6ff]))); fi++;
      }
    }
    scene.add(grassMesh, flMesh);
    ownedGeos.push(tuftGeo, flGeo); ownedMats.push(grassMat);
  }

  // ---------- 5. Low-poly 3D broadleaf & pine trees (1:1 matched with TREE_COLLIDERS) ----------
  const trunks = [], fadedLeaves=new Map();
  const branchGeo=new T.CylinderGeometry(.64,1,1,7);
  ownedGeos.push(branchGeo);
  function limb(group,from,to,radius,color) {
    const axis=new T.Vector3().subVectors(to,from);
    const mid=from.clone().lerp(to,.5);
    const limb=toonPart(group,branchGeo,color,mid.toArray(),[radius,axis.length(),radius],[0,0,0],0,.14);
    limb.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
  }
  function fadeCrown(tree,fade) {
    if(!!tree.faded===fade)return;
    tree.faded=fade;
    tree.crown.traverse(mesh=>{
      if(!mesh.isMesh)return;
      if(!fade){mesh.material=mesh.userData.leaves;return;}
      const original=mesh.material;
      mesh.userData.leaves=original;
      if(!fadedLeaves.has(original)) {
        const mat=original.clone();mat.transparent=true;mat.opacity=.18;mat.depthWrite=false;
        fadedLeaves.set(original,mat);ownedMats.push(mat);
      }
      mesh.material=fadedLeaves.get(original);
    });
  }
  function placeTree(x, z, height, isPine) {
    const g = new T.Group();
    const sc = height / 4.2;
    g.position.set(x, groundHeight(x, z), z);
    g.scale.setScalar(sc);
    scene.add(g);
    const crown = new T.Group();
    if (isPine) {
      toonPart(g, G.cyl6, 0x7b5c42, [0, 0.68, 0], [0.18, 1.36, 0.18], [0, 0, 0], 0.035, 0.08);
      const col = pick([0x3f7a5a, 0x4d8a63, 0x3a6f55]);
      [[1.18, 1.65, 1.92], [0.94, 1.45, 2.86], [0.64, 1.25, 3.7]].forEach(([r, h, y]) =>
        toonPart(crown, G.cone6, col, [0, y, 0], [r, h, r], [0, rand() * 6, 0], 0, 0.22));
    } else {
      toonPart(g, G.cyl6, 0x8a6b4c, [0, 0.9, 0], [0.18, 1.8, 0.18], [0, 0, 0], 0.035, 0.08);
      crown.position.y = 1.6;
      const col = pick([0x5f9a55, 0x6fae5c, 0x80bb64, 0x4f8c52]);
      toonPart(crown, G.ico0, col, [0, 1.15, 0], [1.38, 1.2, 1.38], [rand(), rand(), 0], 0, 0.22);
      toonPart(crown, G.ico0, col, [0.82, 0.72, 0.22], [0.9, 0.82, 0.9], [rand(), rand(), 0], 0, 0.22);
      toonPart(crown, G.ico0, col, [-0.7, 0.65, -0.35], [0.92, 0.85, 0.92], [rand(), rand(), 0], 0, 0.22);
    }
    const branch=treeBranch({z,sc}),length=branch.length/sc,dir=branch.direction;
    limb(g,new T.Vector3(0,.89,0),new T.Vector3(0,1.22,dir*length),.25,0x826347);
    limb(g,new T.Vector3(0,1.06,dir*.84),new T.Vector3(.46,1.54,dir*1.24),.13,0x75593f);
    g.add(crown);
    swayCrowns.push({ o: crown, ph: rand() * 6.28 });
    trunks.push({ group: g, crown, index:trunks.length, width: sc * 2.4 });
  }
  for (const t of TREE_COLLIDERS) {
    placeTree(t.x, t.z, t.height, t.isPine);
  }

  // ---------- 6. Distant hills, faceted snow-capped mountains & drifting clouds ----------
  const backdrop = new T.Group();
  scene.add(backdrop);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + range(-0.08, 0.08), rad = range(62, 86);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (Math.abs(z) < 16) continue;
    toonPart(backdrop, G.ico1, pick([0x6e9d63, 0x5f915c, 0x7aa96a]),
      [x, -2, z], [range(13, 22), range(6, 12), range(12, 20)], [0, rand() * 6, 0], 0, 0.14);
  }
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + range(-0.06, 0.06), rad = range(104, 152);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const r = range(20, 36), h = range(22, 52);
    const mGeo = new T.ConeGeometry(1, 1, 7, 3);
    const pa = mGeo.attributes.position;
    for (let k = 0; k < pa.count; k++) {
      if (pa.getY(k) > -0.49 && pa.getY(k) < 0.49) {
        pa.setXYZ(k, pa.getX(k) * range(0.86, 1.14), pa.getY(k) + range(-0.04, 0.04), pa.getZ(k) * range(0.86, 1.14));
      }
    }
    mGeo.computeVertexNormals();
    ownedGeos.push(mGeo);
    const mtn = new T.Mesh(mGeo, toon(pick([0x7fa79a, 0x6d988c, 0x8db3a5, 0x9bbcae]), { rim: 0.14 }));
    mtn.position.set(x, h / 2 - 3, z);
    mtn.scale.set(r, h, r);
    mtn.rotation.y = rand() * 6;
    backdrop.add(mtn);
    if (h > 38) {
      const capGeo = new T.ConeGeometry(1, 1, 7);
      ownedGeos.push(capGeo);
      const cap = new T.Mesh(capGeo, toon(0xf4f6f1, { rim: 0.1 }));
      cap.position.set(x, h - 3 - h * 0.13, z);
      cap.scale.set(r * 0.27, h * 0.26, r * 0.27);
      cap.rotation.y = mtn.rotation.y;
      backdrop.add(cap);
    }
  }
  for (let i = 0; i < 12; i++) {
    const cg = new T.Group(), a = (i / 12) * Math.PI * 2 + range(-0.15, 0.15), rad = range(145, 210);
    cg.position.set(Math.cos(a) * rad, range(38, 72), Math.sin(a) * rad);
    for (let k = 0; k < 5; k++) {
      const b = new T.Mesh(G.ico1, toon(0xffffff, { rim: 0, fog: false }));
      b.position.set(range(-12, 12), range(-2, 3), range(-4, 4));
      b.scale.set(range(6, 11), range(4, 6.5), range(5, 8));
      cg.add(b);
    }
    cg.lookAt(0, cg.position.y, 0);
    scene.add(cg);
    clouds.push({ g: cg, a0: a, rad });
  }

  function follow(x, z, camera, supportTree) {
    const tSec = (typeof performance !== 'undefined' ? performance.now() : 0) * 0.001;
    grassWind.value = tSec;
    for (const s of swayCrowns) s.o.rotation.z = Math.sin(tSec * 1.2 + s.ph) * 0.024;
    for (const c of clouds) {
      const ang = c.a0 + tSec * 0.0035;
      c.g.position.x = Math.cos(ang) * c.rad;
      c.g.position.z = Math.sin(ang) * c.rad;
    }
    sunlight.position.set(x - 8, 16, z + 10);
    sunlight.target.position.set(x, 0, z);
    if(replay) {
      for(const tree of trunks)fadeCrown(tree,tree.index===supportTree);
      return;
    }
    const dx = camera.position.x - x, dz = camera.position.z - z;
    const length = Math.hypot(dx, dz) || 1;
    for (const t of trunks) {
      const tx = t.group.position.x - x, tz = t.group.position.z - z;
      const along = (tx * dx + tz * dz) / length;
      const across = Math.abs(tx * dz - tz * dx) / length;
      const unobstructed = along < -0.35 || along > length + 1 || across > t.width * 0.52 + 0.55;
      t.group.visible=unobstructed||supportTree===t.index;
      fadeCrown(t,supportTree===t.index&&!unobstructed);
    }
  }

  function dispose() {
    railMesh.dispose();sunlight.shadow.dispose();
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
  }

  return { follow, dispose, treeVisible:index=>trunks[index].group.visible };
}
