import { createFood } from './food-models.mjs?v=50';
import * as T from './vendor/three.module.js';
import { G, glintMat, outlineMat, toon, toonPart } from './toon-style.js';

// Same Q-version chibi helper as InkMacaque: smooth rounded skin/cloth + faceted hair/hat accents + thin outline
function chibi(parent, geo, color, pos, scale = [1, 1, 1], rot = [0, 0, 0], outline = 0, isSmooth = true, rim = 0.24) {
  const useGeo = geo === G.ico2 && isSmooth ? G.smooth : geo;
  const m = new T.Mesh(useGeo, color === 0xffffff ? glintMat : toon(color, { rim }));
  m.position.set(...pos);
  m.scale.set(...scale);
  m.rotation.set(...rot);
  m.castShadow = color !== 0xffffff;
  m.receiveShadow = color !== 0xffffff;
  if (outline > 0) {
    const o = new T.Mesh(useGeo, outlineMat);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  parent.add(m);
  return m;
}

function joint(parent, x, y, z) {
  const group = new T.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

const capTorso = new T.CapsuleGeometry(0.22, 0.24, 8, 16);
const capLimb = new T.CapsuleGeometry(0.075, 0.22, 6, 12);
const capArm = new T.CapsuleGeometry(0.062, 0.2, 6, 12);
const camBodyGeo = (() => {
  const s = new T.Shape();
  const w = 0.16, h = 0.105, r = 0.032;
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h);
  s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  const g = new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: 3 });
  g.center();
  return g;
})();

export function createCamera() {
  const root = new T.Group();
  // Cute chunky rounded retro mirrorless camera
  chibi(root, camBodyGeo, 0x2d3238, [0, 0, 0], [1, 1, 1], [0, 0, 0], 0.06, true, 0.22);
  chibi(root, G.cyl8, 0xe8dfc8, [0, 0.088, 0], [0.155, 0.036, 0.062], [0, 0, 0], 0.04, true, 0.18);
  // Red shutter button + flash window
  chibi(root, G.cyl8, 0xe8524a, [-0.095, 0.116, 0.01], [0.028, 0.025, 0.028], [0, 0, 0], 0.05, true, 0.15);
  chibi(root, G.box, 0xfff5cc, [0.095, 0.072, 0.058], [0.055, 0.028, 0.015], [0, 0, 0], 0, true, 0);
  // Chunky round lens barrel + glossy sky-blue glass + white catchlight dot
  chibi(root, G.cyl8, 0x464c56, [0.015, -0.008, 0.082], [0.084, 0.085, 0.084], [Math.PI / 2, 0, 0], 0.06, true, 0.22);
  chibi(root, G.cyl8, 0xd8cdb4, [0.015, -0.008, 0.112], [0.087, 0.018, 0.087], [Math.PI / 2, 0, 0], 0, true, 0.18);
  chibi(root, G.cyl8, 0x7ec8f8, [0.015, -0.008, 0.126], [0.064, 0.012, 0.064], [Math.PI / 2, 0, 0], 0, true, 0);
  chibi(root, G.ico2, 0xffffff, [-0.008, 0.016, 0.136], [0.018, 0.018, 0.006], [0, 0, 0], 0, true, 0);
  return root;
}

export function createPhone() {
  const phone=new T.Group();
  toonPart(phone, G.box, 0xf4efe0, [0, 0, 0], [0.34, 0.2, 0.032], [0, 0, 0], 0.05, 0.22);
  toonPart(phone, G.box, 0x9fd8ff, [0, 0, -0.018], [0.29, 0.165, 0.008], [0, 0, 0], 0, 0);
  toonPart(phone, G.smooth, 0xe8524a, [-0.1, 0.055, -0.024], [0.018, 0.018, 0.008], [0, 0, 0], 0, 0);
  // Dual camera bump facing the monkey (+Z)
  toonPart(phone, G.box, 0xdad3c0, [0.1, 0.04, 0.02], [0.065, 0.065, 0.012], [0, 0, 0], 0.04, 0.18);
  toonPart(phone, G.cyl8, 0x2d3339, [0.1, 0.055, 0.028], [0.015, 0.008, 0.015], [Math.PI / 2, 0, 0], 0, 0);
  toonPart(phone, G.cyl8, 0x2d3339, [0.1, 0.025, 0.028], [0.015, 0.008, 0.015], [Math.PI / 2, 0, 0], 0, 0);
  return phone;
}

export function createBottle() {
  const bottle=new T.Group();
  toonPart(bottle,G.cyl8,0x278d91,[0,0,0],[.079,.25,.079]);
  toonPart(bottle,G.cyl8,0xecc66d,[0,.15,0],[.056,.05,.056]);
  toonPart(bottle,G.cyl8,0xf5eed7,[0,-.015,0],[.082,.052,.082]);
  return bottle;
}

export function createHat() {
  const hat = new T.Group();
  const HAT = 0xf0dfa6, RIBBON = 0x4b7a52;
  chibi(hat, G.cyl8, HAT, [0, 0, 0], [0.39, 0.028, 0.38], [0, 0, 0], 0.04, true, 0.22);
  chibi(hat, G.ico2, HAT, [0, 0.085, 0], [0.24, 0.135, 0.235], [0, 0, 0], 0.04, true, 0.22);
  chibi(hat, G.cyl8, RIBBON, [0, 0.032, 0], [0.244, 0.028, 0.239], [0, 0, 0], 0, true, 0.14);
  return hat;
}

export function createWalkingVisitor() {
  const root = new T.Group();
  const body = joint(root, 0, 0, 0);

  const SKIN = 0xf6ceb0, BLUSH = 0xf58b8e, HAIR = 0x593a2b, DARK = 0x241814;
  const JACKET = 0xe38452, COLLAR = 0xf7ebd2, PANTS = 0x415874, BOOT = 0x664936, SOLE = 0xdad0bc;
  const PACK = 0x5c8755, FLAP = 0xb88456;

  // Plump pear/capsule chibi torso + cream collar + pocket details
  chibi(body, capTorso, JACKET, [0, 1.18, 0], [1.08, 1.0, 0.88], [0, 0, 0], 0.042, true, 0.25);
  chibi(body, G.ico2, COLLAR, [0, 1.44, 0.04], [0.19, 0.075, 0.17], [0.15, 0, 0], 0.035, true, 0.16);
  for (const vy of [1.26, 1.12, 0.98]) {
    chibi(body, G.ico2, COLLAR, [0, vy, 0.205], [0.022, 0.022, 0.014], [0, 0, 0], 0, true, 0.1);
  }

  // Cute rounded hiking backpack + leather flap + brass buckle + shoulder straps
  chibi(body, capTorso, PACK, [0, 1.2, -0.22], [0.82, 0.78, 0.62], [0, 0, 0], 0.045, true, 0.22);
  chibi(body, G.ico2, FLAP, [0, 1.36, -0.22], [0.185, 0.085, 0.145], [-0.15, 0, 0], 0.04, false, 0.2);
  chibi(body, G.box, 0xf0c869, [0, 1.28, -0.355], [0.048, 0.055, 0.02], [0, 0, 0], 0, true, 0.1);
  for (const side of [-1, 1]) {
    chibi(body, G.cyl8, FLAP, [side * 0.155, 1.24, 0.165], [0.026, 0.42, 0.022], [0.12, 0, -side * 0.06], 0, true, 0.14);
  }

  // Oversized cute chibi head (matches monkey's signature glossy double-catchlight eyes, blush & ω/smile!)
  const head = joint(body, 0, 1.71, 0.01);
  chibi(head, G.ico2, SKIN, [0, 0, 0], [0.245, 0.235, 0.225], [0, 0, 0], 0.04, true, 0.2);
  // Sculpted low-poly chestnut hair back & bangs peeking under the sun hat
  chibi(head, G.ico1, HAIR, [0, 0.03, -0.045], [0.255, 0.22, 0.22], [0, 0, 0], 0.035, false, 0.16);
  for (const [bx, by, bz, bs, rz] of [[-0.08, 0.11, 0.185, 0.075, 0.35], [0.02, 0.12, 0.195, 0.08, -0.1], [0.11, 0.105, 0.175, 0.07, -0.4]]) {
    chibi(head, G.ico0, HAIR, [bx, by, bz], [bs * 1.1, bs * 0.85, bs * 0.7], [0.2, 0, rz], 0, false, 0.15);
  }
  // Cute round ears, big glossy dark-amber eyes + double white catchlights, rosy blush & little nose
  for (const sx of [-1, 1]) {
    const ear = chibi(head, G.ico2, SKIN, [sx * 0.24, -0.01, 0.01], [0.055, 0.068, 0.04], [0, -sx * 0.2, 0], 0.06, true, 0.18);
    chibi(ear, G.ico2, 0xe59f8c, [0, 0, 0.45], [0.55, 0.55, 0.4], [0, 0, 0], 0, true, 0);

    const eg = joint(head, sx * 0.088, -0.005, 0.212);
    eg.rotation.y = sx * 0.18;
    chibi(eg, G.ico2, DARK, [0, 0, 0], [0.042, 0.052, 0.02], [0, 0, 0], 0, true, 0);
    chibi(eg, G.ico2, 0x6e4026, [0, -0.012, 0.012], [0.03, 0.024, 0.01], [0, 0, 0], 0, true, 0);
    chibi(eg, G.ico2, 0xffffff, [-0.013, 0.017, 0.019], [0.014, 0.014, 0.006], [0, 0, 0], 0, true, 0);
    chibi(eg, G.ico2, 0xffffff, [0.013, -0.015, 0.018], [0.007, 0.007, 0.005], [0, 0, 0], 0, true, 0);
    // Soft eyebrow
    chibi(head, G.box, HAIR, [sx * 0.088, 0.068, 0.208], [0.052, 0.014, 0.014], [0, sx * 0.18, -sx * 0.08], 0, true, 0);
    // Rosy pink blush
    chibi(head, G.ico2, BLUSH, [sx * 0.142, -0.058, 0.19], [0.04, 0.024, 0.012], [0, sx * 0.42, 0], 0, true, 0);
  }
  chibi(head, G.ico2, 0xeba88d, [0, -0.032, 0.232], [0.026, 0.022, 0.024], [0, 0, 0], 0, true, 0.12);
  chibi(head, G.smileArc, 0x5a342a, [0, -0.078, 0.222], [0.032, 0.022, 0.012], [-0.1, 0, Math.PI], 0, true, 0);

  const hat = createHat();
  hat.position.set(0, 0.135, -0.01);
  hat.rotation.x = -0.08;
  head.add(hat);

  // Chubby capsule legs + rounded boots + mitten-paw hands
  const legs = [], arms = [];
  for (const side of [-1, 1]) {
    const leg = joint(body, side * 0.13, 0.92, 0);
    chibi(leg, capLimb, PANTS, [0, -0.2, 0], [1.15, 0.95, 1.15], [0, 0, 0], 0.045, true, 0.2);
    const knee = joint(leg, 0, -0.42, 0);
    chibi(knee, capLimb, PANTS, [0, -0.18, 0], [1.0, 0.88, 1.0], [0, 0, 0], 0.045, true, 0.2);
    // Rounded chibi hiking boot + chunky cream sole
    chibi(knee, G.ico2, BOOT, [0, -0.41, 0.045], [0.098, 0.072, 0.145], [0, 0, 0], 0.055, true, 0.2);
    chibi(knee, G.cyl8, SOLE, [0, -0.455, 0.045], [0.098, 0.026, 0.146], [0, 0, 0], 0.04, true, 0.12);
    legs.push({ leg, knee });

    const arm = joint(body, side * 0.295, 1.4, 0);
    chibi(arm, capArm, JACKET, [0, -0.14, 0], [1.12, 0.82, 1.12], [0, 0, 0], 0.045, true, 0.22);
    chibi(arm, capArm, SKIN, [0, -0.39, 0.07], [0.85, 0.78, 0.85], [-0.42, 0, 0], 0.048, true, 0.2);
    // Cute round mitten hand + thumb nub (matching monkey's paw style!)
    chibi(arm, G.ico2, SKIN, [0, -0.545, 0.152], [0.072, 0.068, 0.075], [0, 0, 0], 0.06, true, 0.2);
    chibi(arm, G.ico2, SKIN, [-side * 0.052, -0.535, 0.168], [0.028, 0.025, 0.03], [0, 0, 0], 0, true, 0.18);
    arms.push(arm);
  }

  const bottle=createBottle();
  bottle.position.set(.26,1.13,-.18);
  body.add(bottle);
  const phone=createPhone();
  phone.position.set(0,-.56,.20);
  arms[0].add(phone);
  const camera = createCamera();
  camera.position.set(0, -0.58, 0.19);
  arms[1].add(camera);
  const offers = ['fruit', 'peanut'].map(type => {
    const mesh = createFood(type);
    mesh.position.copy(camera.position);
    mesh.scale.setScalar(0.78);
    arms[1].add(mesh);
    return { type, mesh };
  });

  function pose(visitor) {
    root.visible = !!visitor;
    if (!visitor) return;
    const { phase, stride, direction } = visitor;
    const facingMonkey = ['feeding', 'watching', 'filming', 'reaching', 'startled', 'reclaiming', 'collecting', 'recovered'].includes(phase);
    const swing = facingMonkey ? 0 : Math.sin(stride);
    root.position.set((visitor.x - 0.5) * 12, 0, visitor.z);
    root.rotation.y = visitor.yaw;
    body.position.y = Math.abs(swing) * 0.032;
    body.rotation.z = swing * 0.035;
    head.rotation.y = phase === 'guarding' || phase === 'avoiding' ? -direction * 0.75 : 0;
    head.rotation.z = phase === 'watching' ? Math.sin(visitor.wave * 2 || 0) * 0.06 : 0;
    legs.forEach(({ leg, knee }, index) => {
      const step = swing * (index ? 1 : -1);
      leg.rotation.x = step * 0.53;
      knee.rotation.x = Math.max(0, -step) * 0.55;
      arms[index].rotation.x = -step * 0.40;
    });
    arms[0].rotation.z = phase === 'watching' && (visitor.wavedBack ?? true) ? -2.18 + visitor.wave * 0.24 : phase === 'startled' ? -0.85 : -0.05;
    arms[1].rotation.x = phase === 'guarding' || phase === 'avoiding' || (phase === 'escaping' && visitor.hasCamera) ? -1.15 : arms[1].rotation.x;
    if (phase === 'offering') arms[visitor.hasCamera ? 0 : 1].rotation.x = -0.68;
    if (phase === 'reclaiming') arms[1].rotation.x = -1.24;
    body.rotation.x = phase === 'collecting' ? 0.5 : 0;
    if (phase === 'collecting') body.position.y = -0.24;
    if (phase === 'recovered') arms[1].rotation.x = -1.05;
    if (phase === 'feeding') {
      arms[0].rotation.z = 0;
      arms[0].rotation.x = -(visitor.feedLift ?? 0) * 1.08;
    }
    for (const { type, mesh } of offers) {
      const arm = visitor.snack || visitor.hasCamera ? arms[0] : arms[1];
      if (mesh.parent !== arm) arm.add(mesh);
      mesh.visible = visitor.offer === type || visitor.snack === type;
    }
    const lift=visitor.phoneLift??0;
    const filming=phase==='filming'&&lift>0;
    const mount=filming?arms[0]:body;
    if(phone.parent!==mount)mount.add(phone);
    if(filming)phone.position.set(0,-.56,.20);
    else phone.position.set(-.24,.98,.16);
    phone.rotation.x=0;
    phone.rotation.z=filming?0:Math.PI/2;
    phone.visible=visitor.hasPhone!==false;
    bottle.visible=visitor.hasBottle!==false;
    if(filming && phone.visible) {
      arms[0].rotation.z=0;
      arms[0].rotation.x=-2.05*lift;
      phone.rotation.x=-arms[0].rotation.x;
    }
    camera.visible = visitor.hasCamera;
    hat.visible = visitor.hasHat !== false;
  }
  pose(null);
  function offerPosition() {
    const offer = offers.find(({ mesh }) => mesh.visible);
    return root.visible && offer ? offer.mesh.getWorldPosition(new T.Vector3()) : null;
  }
  return { root, pose, camera, hat, phone, bottle, offerPosition };
}
