import * as THREE from './vendor/three.module.js';
import { G, glintMat, outlineMat, toon, toonPart } from './toon-style.js';

export const ORBIT_SECONDS = 5;
const points = [
  [3.05, 1.47, 4.17], [2.98, 1.60, 3.06], [2.56, 1.73, 2.12], [2.17, 1.68, 1.22],
  [1.82, 1.62, 0.68], [1.29, 1.60, 0.10], [0.60, 1.61, -0.57], [-0.19, 1.64, -1.37],
];
const track = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
const smooth = THREE.MathUtils.smoothstep;

function roundedRect(len, wid, r) {
  const x = len / 2, y = wid / 2, s = new THREE.Shape();
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

function chibiPart(parent, geo, color, pos, scale = [1, 1, 1], rot = [0, 0, 0], outline = 0, isSmooth = true, rim = 0.24) {
  const useGeo = geo === G.ico2 && isSmooth ? G.smooth : geo;
  const m = new THREE.Mesh(useGeo, color === 0xffffff ? glintMat : toon(color, { rim }));
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  m.castShadow = color !== 0xffffff;
  m.receiveShadow = color !== 0xffffff;
  if (outline > 0) {
    const o = new THREE.Mesh(useGeo, outlineMat);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  parent.add(m);
  return m;
}

function buildReplayCabinScene() {
  const root = new THREE.Group();
  const cabin = new THREE.Group();
  cabin.name = 'Cabin';
  root.add(cabin);
  const ownedGeos = [];

  const CREAM = 0xfaf5e6, CORAL = 0xdf6856, ROOF = 0xfffcf2, INTERIOR = 0x38454c;
  const SEAT = 0xc4956a, TRIM = 0x363938, METAL = 0xd6d2c4;
  const SKIN = 0xf6ceb0, BLUSH = 0xf58b8e, HAIR = 0x4d3326, DARK = 0x241814;
  const SWEATER = 0x5b92c4, COLLAR = 0xfaf3df, CLIP = 0xf5c84c;

  // ---------- 1. Spacious Zelda Rounded Safari Minivan Cabin (sealed interior floor & walls; exterior wheels hidden inside cabin!) ----------
  // Solid enclosed cabin floor & inner door trim panels so exterior parts never poke inside
  toonPart(cabin, G.box, INTERIOR, [-0.12, 0.24, -0.6], [4.58, 0.16, 2.54], [0, 0, 0], 0.02, 0.12);
  for (const zInner of [0.58, -1.82]) {
    toonPart(cabin, G.box, 0x455259, [-0.11, 0.62, zInner], [4.56, 0.74, 0.05], [0, 0, 0], 0, 0.1);
  }

  // Passenger (+Z = +0.67) and Driver (-Z = -1.87) rounded lower doors + coral retro beltlines + window sills
  const doorGeo = new THREE.ExtrudeGeometry(roundedRect(4.68, 0.78, 0.14), {
    depth: 0.11, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 3,
  });
  ownedGeos.push(doorGeo);
  for (const zSide of [0.62, -1.92]) {
    chibiPart(cabin, doorGeo, CREAM, [-0.11, 0.58, zSide], [1, 1, 1], [0, 0, 0], 0.02, true, 0.24);
    toonPart(cabin, G.box, CORAL, [-0.11, 0.76, zSide + 0.055], [4.72, 0.15, 0.145], [0, 0, 0], 0, 0.2);
    toonPart(cabin, G.cyl8, METAL, [-0.11, 1.01, zSide + 0.055], [0.042, 4.66, 0.042], [0, 0, Math.PI / 2], 0.03, 0.18);
    // Upper roof side rails
    toonPart(cabin, G.cyl8, CREAM, [-0.11, 2.16, zSide + 0.055], [0.065, 4.62, 0.065], [0, 0, Math.PI / 2], 0.03, 0.22);
  }

  // Front (-X = -2.37) & Rear (+X = +2.21) lower panels + round headlamps/taillamps
  for (const [xEnd, isFront] of [[-2.37, true], [2.21, false]]) {
    toonPart(cabin, G.box, CREAM, [xEnd, 0.6, -0.6], [0.14, 0.64, 2.48], [0, 0, 0], 0.025, 0.22);
    toonPart(cabin, G.box, CORAL, [xEnd + (isFront ? -0.01 : 0.01), 0.76, -0.6], [0.15, 0.15, 2.5], [0, 0, 0], 0, 0.2);
    toonPart(cabin, G.cyl8, METAL, [xEnd + (isFront ? -0.08 : 0.08), 0.36, -0.6], [0.06, 2.42, 0.06], [Math.PI / 2, 0, 0], 0.04, 0.18);
    for (const lz of [-1.45, 0.25]) {
      if (isFront) {
        toonPart(cabin, G.cyl8, METAL, [xEnd - 0.08, 0.62, lz], [0.14, 0.05, 0.14], [0, 0, Math.PI / 2], 0.05, 0.2);
        toonPart(cabin, G.cyl8, 0xfff4bc, [xEnd - 0.1, 0.62, lz], [0.11, 0.03, 0.11], [0, 0, Math.PI / 2], 0, 0);
      } else {
        toonPart(cabin, G.smooth, 0xc94a3e, [xEnd + 0.07, 0.64, lz], [0.05, 0.12, 0.1], [0, 0, 0], 0.06, 0.16);
      }
    }
  }

  // Rounded pillars on both sides (leaves wide-open panorama passenger window x in [-1.65, +1.27], y in [1.02, 2.12]!)
  for (const zP of [0.67, -1.87]) {
    for (const [px, tilt, r] of [[-2.18, -0.22, 0.065], [-1.72, 0, 0.052], [1.34, 0, 0.052], [2.04, 0.22, 0.065]]) {
      toonPart(cabin, G.cyl8, CREAM, [px, 1.56, zP], [r, 1.22, r], [0, 0, tilt], 0.04, 0.22);
    }
  }
  // Cute round coral wing mirror outside the passenger front pillar
  toonPart(cabin, G.cyl8, TRIM, [-1.76, 1.08, 0.78], [0.02, 0.16, 0.02], [-0.6, 0, 0], 0, 0.1);
  toonPart(cabin, G.smooth, CORAL, [-1.76, 1.13, 0.88], [0.085, 0.105, 0.065], [0, 0, 0], 0.06, 0.24);

  // Rounded roof canopy (y = 2.22, safely above camera y = 1.64!)
  const roofGeo = new THREE.ExtrudeGeometry(roundedRect(4.62, 2.56, 0.28), {
    depth: 0.08, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 3,
  });
  roofGeo.rotateX(Math.PI / 2);
  ownedGeos.push(roofGeo);
  chibiPart(cabin, roofGeo, ROOF, [-0.13, 2.24, -0.6], [1, 1, 1], [0, 0, 0], 0.02, true, 0.24);

  // 4 exterior wheels (mounted strictly OUTSIDE the doors & automatically hidden once camera enters cabin!)
  const exteriorWheels = new THREE.Group();
  exteriorWheels.name = 'ExteriorWheels';
  cabin.add(exteriorWheels);
  const tireGeo = new THREE.TorusGeometry(0.21, 0.09, 10, 18);
  ownedGeos.push(tireGeo);
  for (const wx of [-1.58, 1.42]) {
    for (const [wz, sgn] of [[0.78, 1], [-2.02, -1]]) {
      const wg = new THREE.Group(); wg.position.set(wx, 0.29, wz); exteriorWheels.add(wg);
      toonPart(wg, tireGeo, TRIM, [0, 0, 0], [1, 1, 1.05], [0, 0, 0], 0.04, 0.14);
      toonPart(wg, G.cyl8, CREAM, [0, 0, sgn * 0.02], [0.16, 0.13, 0.16], [Math.PI / 2, 0, 0], 0.04, 0.2);
      toonPart(wg, G.smooth, CORAL, [0, 0, sgn * 0.088], [0.07, 0.07, 0.035], [0, 0, 0], 0, 0.2);
    }
  }

  // Cozy rounded cabin seats (driver-side seats + passenger seat under the chibi tourist)
  for (const [sx, sz] of [[-1.53, -1.55], [0.84, -1.55], [-0.56, -0.86]]) {
    toonPart(cabin, G.ico2, SEAT, [sx, 0.62, sz], [0.3, 0.14, 0.28], [0, 0, 0], 0.03, 0.16);
    toonPart(cabin, G.ico2, SEAT, [sx, 1.04, sz - 0.16], [0.27, 0.38, 0.12], [-0.12, 0, 0], 0.03, 0.16);
  }
  // Front dashboard shelf
  toonPart(cabin, G.ico2, 0x4d595e, [-1.95, 0.96, -0.6], [0.32, 0.14, 1.18], [0, 0, 0], 0.025, 0.14);

  // ---------- 2. Q-Version Chibi Car Tourist (framed cleanly to the right of the phone without blocking the screen!) ----------
  const passenger = new THREE.Group();
  cabin.add(passenger);

  // Plump rounded sky-blue sweater torso + cream collar
  const capTorso = new THREE.CapsuleGeometry(0.19, 0.26, 8, 16);
  ownedGeos.push(capTorso);
  chibiPart(passenger, capTorso, SWEATER, [-0.56, 0.96, -0.76], [1.05, 1.0, 0.92], [0.16, 0.36, 0], 0.042, true, 0.22);
  chibiPart(passenger, G.ico2, COLLAR, [-0.54, 1.2, -0.72], [0.16, 0.065, 0.145], [0.18, 0.36, 0], 0.035, true, 0.16);

  // HeadPivot (driven by VisitorShot.render: turns smoothly toward phone/monkey at end of orbit!)
  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(-0.55, 1.37, -0.74);
  headPivot.scale.setScalar(0.84);
  passenger.add(headPivot);

  // Chibi face & sculpted low-poly chestnut bob hair
  chibiPart(headPivot, G.ico2, SKIN, [0, 0, 0], [0.22, 0.215, 0.21], [0, 0, 0], 0.04, true, 0.2);
  // Fluffy rounded bob hair cap + side locks + crown ahoge tuft
  chibiPart(headPivot, G.ico1, HAIR, [0, 0.035, -0.03], [0.238, 0.225, 0.225], [0, 0, 0], 0.04, false, 0.16);
  for (const sx of [-1, 1]) {
    chibiPart(headPivot, G.ico1, HAIR, [sx * 0.19, -0.04, 0.03], [0.095, 0.155, 0.125], [0, 0, -sx * 0.16], 0.038, false, 0.16);
    const ear = chibiPart(headPivot, G.ico2, SKIN, [sx * 0.215, -0.015, 0.02], [0.048, 0.06, 0.038], [0, -sx * 0.2, 0], 0.055, true, 0.18);
    chibiPart(ear, G.ico2, 0xe59f8c, [0, 0, 0.45], [0.55, 0.55, 0.4], [0, 0, 0], 0, true, 0);

    // Signature monkey-style big glossy dark-amber eyes + double white catchlights + rosy blush!
    const eg = new THREE.Group();
    eg.position.set(sx * 0.082, -0.005, 0.195);
    eg.rotation.y = sx * 0.2;
    headPivot.add(eg);
    chibiPart(eg, G.ico2, DARK, [0, 0, 0], [0.038, 0.048, 0.018], [0, 0, 0], 0, true, 0);
    chibiPart(eg, G.ico2, 0x6e4026, [0, -0.011, 0.011], [0.027, 0.022, 0.01], [0, 0, 0], 0, true, 0);
    chibiPart(eg, G.ico2, 0xffffff, [-0.012, 0.015, 0.018], [0.013, 0.013, 0.006], [0, 0, 0], 0, true, 0);
    chibiPart(eg, G.ico2, 0xffffff, [0.012, -0.014, 0.017], [0.006, 0.006, 0.005], [0, 0, 0], 0, true, 0);
    chibiPart(headPivot, G.ico2, BLUSH, [sx * 0.132, -0.055, 0.175], [0.038, 0.022, 0.012], [0, sx * 0.42, 0], 0, true, 0);
  }
  // Cute bangs + top ahoge tuft + bright yellow hairclip on left side (+X, facing replay camera!)
  for (const [bx, by, bz, bs, rz] of [[-0.07, 0.11, 0.17, 0.07, 0.3], [0.02, 0.12, 0.18, 0.075, -0.1], [0.1, 0.1, 0.16, 0.068, -0.35]]) {
    chibiPart(headPivot, G.ico0, HAIR, [bx, by, bz], [bs * 1.1, bs * 0.85, bs * 0.7], [0.2, 0, rz], 0, false, 0.15);
  }
  chibiPart(headPivot, G.ico0, HAIR, [0.02, 0.255, -0.02], [0.045, 0.075, 0.045], [-0.2, 0, -0.35], 0.04, false, 0.18);
  chibiPart(headPivot, G.box, CLIP, [0.185, 0.075, 0.095], [0.022, 0.026, 0.075], [0.2, 0.35, -0.25], 0.05, true, 0.2);
  chibiPart(headPivot, G.ico2, 0xeba88d, [0, -0.03, 0.214], [0.022, 0.019, 0.02], [0, 0, 0], 0, true, 0.12);
  chibiPart(headPivot, G.smileArc, 0x5a342a, [0, -0.074, 0.204], [0.028, 0.02, 0.012], [-0.1, 0, Math.PI], 0, true, 0);

  // ---------- 3. Rounded Smartphone + Live PhoneScreen + Two Bent Chibi Arms Holding It ----------
  const phoneRig = new THREE.Group();
  phoneRig.position.set(0.035, 1.405, -0.04);
  cabin.add(phoneRig);
  // Point PhoneScreen (+Z) squarely at the settled cabin camera [-0.19, 1.64, -1.37] with upright UVs
  phoneRig.lookAt(-0.19, 1.64, -1.37);

  // Cream outer phone case strictly BEHIND z = -0.006 so it never occludes the bezel or PhoneScreen!
  const phoneCaseGeo = new THREE.ExtrudeGeometry(roundedRect(0.8, 0.46, 0.062), {
    depth: 0.022, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.008, bevelSegments: 3,
  });
  phoneCaseGeo.translate(0, 0, -0.036); // z spans [-0.044, -0.006]
  ownedGeos.push(phoneCaseGeo);
  chibiPart(phoneRig, phoneCaseGeo, 0xf4efe0, [0, 0, 0], [1, 1, 1], [0, 0, 0], 0.035, true, 0.22);

  // Sleek dark front glass bezel in front of case (z spans [-0.005, +0.001])
  const bezelGeo = new THREE.ExtrudeGeometry(roundedRect(0.764, 0.432, 0.042), {
    depth: 0.006, bevelEnabled: false,
  });
  bezelGeo.translate(0, 0, -0.005);
  ownedGeos.push(bezelGeo);
  const bezelMesh = new THREE.Mesh(bezelGeo, toon(0x1f2428, { rim: 0.06 }));
  phoneRig.add(bezelMesh);

  // Exterior dual-lens camera bump on the back (-Z, visible from outside during the 5s camera orbit!)
  toonPart(phoneRig, G.box, 0xdad3c0, [0.26, 0.12, -0.048], [0.13, 0.13, 0.016], [0, 0, 0], 0.04, 0.18);
  for (const ly of [0.15, 0.09]) {
    toonPart(phoneRig, G.cyl8, 0x2d3339, [0.26, ly, -0.058], [0.026, 0.012, 0.026], [Math.PI / 2, 0, 0], 0, 0.15);
    toonPart(phoneRig, G.cyl8, 0x7ec8f8, [0.26, ly, -0.065], [0.016, 0.006, 0.016], [Math.PI / 2, 0, 0], 0, 0);
  }

  // Live render-to-texture PhoneScreen mesh strictly IN FRONT of case & bezel at z = +0.006! (exact 16:9 = 0.72 x 0.405)
  const screenGeo = new THREE.PlaneGeometry(0.72, 0.405);
  ownedGeos.push(screenGeo);
  const display = new THREE.Mesh(screenGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  display.name = 'PhoneScreen';
  display.position.z = 0.006;
  phoneRig.add(display);

  // Subtle side speaker/notch pill on the dark bezel edge (outside the 0.725 screen width)
  toonPart(phoneRig, G.box, 0x111417, [-0.372, 0, 0.004], [0.008, 0.09, 0.004], [0, 0, 0], 0, 0);

  // Cute round mitten hands gripping left & right outer edges of the phone (outside the live screen!)
  for (const sx of [-1, 1]) {
    chibiPart(phoneRig, G.ico2, SKIN, [sx * 0.428, -0.045, -0.012], [0.066, 0.092, 0.062], [0, 0, sx * 0.14], 0.06, true, 0.2);
    chibiPart(phoneRig, G.ico2, SKIN, [sx * 0.396, -0.088, 0.012], [0.022, 0.042, 0.022], [0, 0, -sx * 0.32], 0.05, true, 0.18);
  }

  // Bent 2-segment chibi sleeves (shoulder -> low elbow below phone -> wrist) so arms NEVER cross the screen!
  function addSleeveSegment(a, b, radius = 0.056) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const delta = end.clone().sub(start), len = delta.length();
    const sGeo = new THREE.CapsuleGeometry(radius, Math.max(0.04, len - radius * 1.6), 6, 12);
    ownedGeos.push(sGeo);
    const m = chibiPart(cabin, sGeo, SWEATER, start.clone().addScaledVector(delta, 0.5).toArray(), [1, 1, 1], [0, 0, 0], 0.045, true, 0.22);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  }
  phoneRig.updateMatrixWorld(true);
  const leftWrist = phoneRig.localToWorld(new THREE.Vector3(-0.43, -0.065, -0.016)).toArray();
  const rightWrist = phoneRig.localToWorld(new THREE.Vector3(0.43, -0.065, -0.016)).toArray();
  const leftElbow = [0.42, 0.95, -0.26];
  const rightElbow = [-0.64, 0.95, -0.42];
  addSleeveSegment([-0.38, 1.08, -0.70], leftElbow, 0.058);
  addSleeveSegment(leftElbow, leftWrist, 0.054);
  addSleeveSegment([-0.70, 1.08, -0.74], rightElbow, 0.058);
  addSleeveSegment(rightElbow, rightWrist, 0.054);

  return { root, cabin, exteriorWheels, headPivot, display, ownedGeos };
}

export async function loadVisitorShot() {
  return new VisitorShot(buildReplayCabinScene());
}

class VisitorShot {
  constructor({ root, cabin, exteriorWheels, headPivot, display, ownedGeos }) {
    this.root = root;
    this.cabin = cabin;
    this.exteriorWheels = exteriorWheels;
    this.head = headPivot;
    this.head.rotation.reorder('YXZ');
    this.display = display;
    this.ownedGeos = ownedGeos;
    this.target = new THREE.WebGLRenderTarget(960, 540, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.display.material.map = this.target.texture;
    this.display.material.toneMapped = false;
    this.display.material.needsUpdate = true;
    this.camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.018, 420);
    this.lens = new THREE.PerspectiveCamera(44, 16 / 9, 0.04, 420);
    this.gaze = new THREE.Vector3();
    this.phoneCenter = new THREE.Vector3();
    this.screenWorldPos = new THREE.Vector3();
    this.screenNormal = new THREE.Vector3();
    this.screenQuat = new THREE.Quaternion();
    this.anchorX = 0;
    this.returnPositions = new Map();
  }

  render(renderer, scene, frame, exteriorCar) {
    const progress = frame.orbitProgress ?? 1;
    // Complete cabin fly-in by 0.78, then smoothly push straight into PhoneScreen over 0.76 -> 1.0!
    const pathTime = smooth(progress, 0.04, 0.78);
    const enterCabin = smooth(pathTime, 0.52, 1);
    const zoomIntoPhone = smooth(progress, 0.76, 1.0);
    const x = frame.character?.x ?? ((frame.x ?? 0.27) - 0.5) * 12;
    const z = frame.character?.z ?? 3.35;

    const car = frame.car;
    const passX = this.returnPositions.get(car?.id);
    const backingUp = car && (car.phase === 'braking' || car.phase === 'reversing'
      || (car.phase === 'leaving' && !car.attention));
    const anchor = Number.isFinite(car?.laneZ) ? (car.x - 0.5) * 12
      : this.anchorX + (backingUp && Number.isFinite(passX) ? Math.min(0, car.x - passX) * 12 : 0);
    // Align cabin outer passenger door (local z = +0.67) with actual road lane door (0.82 + 0.79 = 1.61)
    // so roadside monkeys never clip inside the cabin sill; also keep clear if monkey crossed an empty road!
    const baseLaneZ = Number.isFinite(car?.laneZ) ? car.laneZ : 0.82;
    let windowZ = baseLaneZ + 0.12;
    if (!car && Math.abs(x - anchor) < 2.65 && z < windowZ + 1.18) {
      windowZ = z - 1.18;
    }
    this.cabin.position.x = anchor;
    this.cabin.position.z = windowZ;
    // Never show exterior wheels once the camera flies into the cabin interior view
    this.exteriorWheels.visible = enterCabin < 0.35;
    this.head.rotation.y = -0.37 + 0.65 * smooth(progress, 0.62, 0.80);
    this.gaze.set(x, (frame.character?.y??0)+0.74, z);
    // A passenger leans out of the open window to film the monkey on the roof.
    const roof=frame.character?.support==='car';
    const lift=roof?smooth(frame.character.y??0,0,1.48):0;
    this.lens.position.set(anchor + .03-1.7*lift, 1.38+.55*lift, windowZ + .42+2.05*lift);
    this.lens.lookAt(this.gaze);
    const { width, height } = renderer.domElement;
    const aspect = width / Math.max(1, height);

    // Render the monkey and its actual held/ground meshes directly when showing only the phone screen!
    this.cabin.visible = false;
    if(exteriorCar)exteriorCar.visible=roof;
    if (frame.viewpoint === 'phone') {
      this.lens.aspect = aspect;
      this.lens.updateProjectionMatrix();
      try { renderer.render(scene, this.lens); } finally { this.cabin.visible = true;if(exteriorCar)exteriorCar.visible=false; }
      return;
    }
    this.lens.aspect = 16 / 9;
    this.lens.updateProjectionMatrix();
    const priorTarget = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.lens);
    } finally {
      this.cabin.visible = true;
      if(exteriorCar)exteriorCar.visible=false;
      renderer.setRenderTarget(priorTarget);
    }
    track.getPointAt(pathTime, this.camera.position);
    this.camera.position.x += THREE.MathUtils.lerp(x, anchor, enterCabin);
    this.camera.position.y += (frame.character?.y??0)*(1-enterCabin);
    this.camera.position.z += THREE.MathUtils.lerp(z - 3.35, windowZ, enterCabin);
    this.phoneCenter.set(anchor + 0.072, 1.397, windowZ - 0.035);
    this.gaze.lerp(this.phoneCenter, smooth(pathTime, 0.64, 1));

    // Final stage of orbit transition: push camera right into PhoneScreen until the screen fills 100% of frame!
    if (zoomIntoPhone > 0) {
      this.cabin.updateMatrixWorld(true);
      this.display.getWorldPosition(this.screenWorldPos);
      this.display.getWorldQuaternion(this.screenQuat);
      this.screenNormal.set(0, 0, 1).applyQuaternion(this.screenQuat).normalize();
      const baseFillDist = (0.405 / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const fillDist = aspect > 16 / 9 ? baseFillDist * ((16 / 9) / aspect) : baseFillDist;
      const fillCamPos = this.screenWorldPos.clone().addScaledVector(this.screenNormal, fillDist);
      this.camera.position.lerp(fillCamPos, zoomIntoPhone);
      this.gaze.lerp(this.screenWorldPos, zoomIntoPhone);
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.gaze);
    renderer.render(scene, this.camera);
  }

  dispose() {
    this.root.removeFromParent();
    for (const g of this.ownedGeos) g.dispose();
    this.display.material.dispose();
    this.target.dispose();
  }
}
