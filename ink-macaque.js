import * as THREE from './vendor/three.module.js';
import { keyboardMotion } from './motion.mjs?v=8';
import { G, glintMat, outlineMat, toon } from './toon-style.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);
const lerp = THREE.MathUtils.lerp;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Exact Q-version / chibi macaque palette & proportions from the approved Zelda preview
const FUR = 0xa87a53, FUR_LIGHT = 0xc99f74, PALE = 0xf3dec0, FACE = 0xf7b9a4;
const MUZZLE = 0xfde0d2, HAND = 0xe6a390, DARK = 0x241814, BLUSH = 0xf58b8e;
const CRUMB_COLORS = {
  fruit: [0xd9483b, 0xffe89e],
  peanut: [0xd8b07a, 0xf5e1ba],
  meat: [0xc96b4b, 0xe69a78],
};

function contactShadow() {
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = (y * 32 + x) * 4, r = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5);
    pixels[i] = 62; pixels[i + 1] = 67; pixels[i + 2] = 51;
    pixels[i + 3] = Math.round(Math.pow(Math.max(0, 1 - r), 2) * 95);
  }
  const map = new THREE.DataTexture(pixels, 32, 32); map.needsUpdate = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.018;
  return mesh;
}

function cute(parent, geo, color, pos, scale, rot = [0, 0, 0], outline = 0, isSmooth = true, rim = 0.25) {
  const useGeo = geo === G.ico2 && isSmooth ? G.smooth : geo;
  const m = new THREE.Mesh(useGeo, color === 0xffffff ? glintMat : toon(color, { rim }));
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  m.castShadow = color !== 0xffffff;
  m.frustumCulled = false;
  if (outline > 0) {
    const o = new THREE.Mesh(useGeo, outlineMat);
    o.scale.setScalar(1 + outline);
    o.frustumCulled = false;
    m.add(o);
  }
  parent.add(m);
  return m;
}

export class InkMacaque {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'InkMacaque';
    this.shadow = contactShadow();
    this.root.add(this.shadow);

    // Exact chibi monkey rig from zelda-lowpoly-preview
    this.model = new THREE.Group();
    this.model.scale.setScalar(1.35);
    this.root.add(this.model);

    const body = new THREE.Group();
    body.position.y = 0.24;
    this.model.add(body);
    this.body = body;

    // Plump pear-shaped sitting torso + fluffy cream tummy + neck ruff + peach bottom
    cute(body, G.ico2, FUR, [0, 0.07, -0.02], [0.24, 0.26, 0.23], [0.18, 0, 0], 0.045, false);
    cute(body, G.ico2, PALE, [0, 0.05, 0.09], [0.175, 0.195, 0.16], [0.14, 0, 0], 0, true, 0.15);
    cute(body, G.ico2, FUR_LIGHT, [0, 0.25, 0.03], [0.205, 0.085, 0.185], [0.1, 0, 0], 0, false);
    cute(body, G.ico2, FACE, [0, -0.09, -0.2], [0.11, 0.085, 0.075], [0, 0, 0], 0, true, 0.15);

    // Articulated hind legs (hips + ankle/foot pivots)
    this.legs = {};
    this.feet = {};
    for (const [name, sx] of [['bl', 1], ['br', -1]]) {
      const hp = new THREE.Group(); hp.position.set(sx * 0.175, -0.06, 0.0); body.add(hp);
      cute(hp, G.ico2, FUR, [0, -0.035, 0.01], [0.112, 0.125, 0.125], [0, 0, 0], 0.045, false);
      cute(hp, G.cyl8, FUR, [0, -0.115, 0.02], [0.062, 0.15, 0.062], [0, 0, 0], 0.05, false);
      const fp = new THREE.Group(); fp.position.set(0, -0.18, 0.035); hp.add(fp);
      cute(fp, G.ico2, HAND, [0, 0, 0.045], [0.082, 0.045, 0.11], [0, 0, 0], 0.06, true);
      for (const tx of [-0.036, 0, 0.036]) {
        cute(fp, G.ico2, HAND, [tx, -0.006, 0.135], [0.024, 0.022, 0.028], [0, 0, 0], 0, true);
      }
      hp.rotation.set(-0.55, sx * 0.25, 0); fp.rotation.set(0.51, 0, 0);
      this.legs[name] = hp;
      this.feet[name] = fp;
    }

    // Articulated front arms with round mitten paws + left/right item sockets
    this.grips = {};
    for (const [name, sideKey, sx] of [['fl', 'left', 1], ['fr', 'right', -1]]) {
      const pv = new THREE.Group(); pv.position.set(sx * 0.19, 0.19, 0.06); body.add(pv);
      cute(pv, G.ico2, FUR, [0, -0.02, 0], [0.078, 0.08, 0.078], [0, 0, 0], 0.045, false);
      cute(pv, G.cyl8, FUR, [0, -0.16, 0], [0.064, 0.275, 0.064], [0, 0, 0], 0.05, false);
      cute(pv, G.ico2, HAND, [0, -0.315, 0.025], [0.074, 0.06, 0.08], [0, 0, 0], 0.065, true);
      cute(pv, G.ico2, HAND, [-sx * 0.054, -0.303, 0.04], [0.028, 0.025, 0.03], [0, 0, 0], 0, true);
      const socket = new THREE.Group();
      socket.name = sideKey + 'FoodGrip';
      socket.position.set(-sx * 0.045, -0.325, 0.065);
      pv.add(socket);
      this.grips[sideKey] = socket;
      this.legs[name] = pv;
    }

    // Bouncy curled question-mark tail
    const tail = new THREE.Group(); tail.position.set(0, -0.05, -0.21); body.add(tail);
    cute(tail, G.cyl8, FUR, [0, 0.08, -0.08], [0.044, 0.2, 0.044], [-0.75, 0, 0], 0.055, false);
    cute(tail, G.cyl8, FUR, [0, 0.23, -0.15], [0.04, 0.18, 0.04], [-0.15, 0, 0], 0.055, false);
    cute(tail, G.cyl8, FUR_LIGHT, [0, 0.36, -0.12], [0.038, 0.14, 0.038], [0.65, 0, 0], 0.055, false);
    cute(tail, G.ico2, FUR_LIGHT, [0, 0.41, -0.06], [0.058, 0.058, 0.058], [0, 0, 0], 0.065, false);
    this.tail = tail;

    // Oversized chibi head (1.3 : 1 head-to-body ratio)
    const head = new THREE.Group(); head.rotation.order = 'YXZ'; head.position.set(0, 0.38, 0.08); body.add(head);
    this.head = head;
    cute(head, G.ico2, FUR, [0, 0.02, -0.02], [0.34, 0.31, 0.29], [0, 0, 0], 0.038, false);
    for (const [x, y, z, s, rz] of [[0, 0.32, 0.01, 0.095, 0], [0.075, 0.3, -0.03, 0.075, -0.35], [-0.07, 0.295, -0.03, 0.07, 0.35]]) {
      cute(head, G.ico0, FUR_LIGHT, [x, y, z], [s * 0.85, s * 1.05, s * 0.85], [0.25, 0, rz], 0, false);
    }
    for (const sx of [-1, 1]) {
      cute(head, G.ico2, FUR_LIGHT, [sx * 0.265, -0.055, 0.055], [0.125, 0.115, 0.115], [0, 0, -sx * 0.2], 0.03, false);
    }
    this.eyes = [];
    this.ears = [];
    for (const sx of [-1, 1]) {
      cute(head, G.ico2, FACE, [sx * 0.09, 0.035, 0.195], [0.135, 0.135, 0.105], [0, 0, 0], 0, true, 0.14);
      const eg = new THREE.Group(); eg.position.set(sx * 0.102, 0.025, 0.292); eg.rotation.y = sx * 0.2; head.add(eg); this.eyes.push(eg);
      cute(eg, G.ico2, DARK, [0, 0, 0], [0.058, 0.068, 0.026], [0, 0, 0], 0, true, 0);
      cute(eg, G.ico2, 0x6e4026, [0, -0.016, 0.016], [0.04, 0.032, 0.014], [0, 0, 0], 0, true, 0);
      cute(eg, G.ico2, 0xffffff, [-0.018, 0.022, 0.025], [0.019, 0.019, 0.008], [0, 0, 0], 0, true, 0);
      cute(eg, G.ico2, 0xffffff, [0.018, -0.02, 0.024], [0.009, 0.009, 0.006], [0, 0, 0], 0, true, 0);
      cute(head, G.ico2, BLUSH, [sx * 0.168, -0.052, 0.278], [0.048, 0.028, 0.014], [0, sx * 0.45, 0], 0, true, 0);
      const ep = new THREE.Group(); ep.position.set(sx * 0.305, 0.03, -0.01); ep.rotation.set(0, -sx * 0.28, sx * 0.1); head.add(ep); this.ears.push(ep);
      cute(ep, G.cyl8, FACE, [sx * 0.055, 0, 0], [0.135, 0.042, 0.135], [Math.PI / 2, 0, 0], 0.065, true, 0.2);
      cute(ep, G.cyl8, 0xe38d82, [sx * 0.055, 0, 0.016], [0.088, 0.022, 0.088], [Math.PI / 2, 0, 0], 0, true, 0);
      cute(head, G.smileArc, 0x4a2a22, [sx * 0.022, -0.102, 0.351], [0.022, 0.018, 0.012], [-0.12, sx * 0.12, Math.PI], 0, true, 0);
    }
    const jaw = new THREE.Group(); jaw.position.set(0, -0.085, 0.215); head.add(jaw);
    this.jaw = jaw;
    cute(jaw, G.ico2, FACE, [0, 0, 0], [0.175, 0.125, 0.115], [0, 0, 0], 0, true, 0.14);
    cute(jaw, G.ico2, MUZZLE, [0, -0.01, 0.06], [0.095, 0.072, 0.075], [0, 0, 0], 0, true, 0.1);
    cute(head, G.ico2, 0x4a2a22, [0, -0.06, 0.345], [0.024, 0.017, 0.016], [0, 0, 0], 0, true, 0);
    this.noseLocal = V(0, -0.06, 0.345);

    this.bones = {
      Body: body, Head: head, Jaw: jaw, Tail: tail,
      LeftArm: this.legs.fl, RightArm: this.legs.fr,
      LeftLeg: this.legs.bl, RightLeg: this.legs.br,
      LeftFoot: this.feet.bl, RightFoot: this.feet.br,
    };

    // Deterministic splashing food crumbs when chewing (works in live play, replay scrubbing & preview)
    this.crumbs = Array.from({ length: 18 }, (_, i) => {
      const m = new THREE.Mesh(G.ico0, toon(0xd9483b, { rim: 0 }));
      m.visible = false;
      m.frustumCulled = false;
      this.root.add(m);
      const a1 = i * 2.39996, h1 = Math.sin(i * 12.9898) * 0.5 + 0.5, h2 = Math.cos(i * 78.233) * 0.5 + 0.5;
      return {
        m,
        t0: 0.14 + (i / 18) * 0.56,
        life: 0.34 + h1 * 0.16,
        size: 0.026 + h2 * 0.022,
        vx: Math.cos(a1) * (0.35 + h1 * 0.65),
        vy: 0.85 + h2 * 1.05,
        vz: 0.25 + Math.abs(Math.sin(a1)) * 0.75,
        alt: i % 2,
      };
    });

    this.disposed = false;
    this.loaded = true;
    this.ready = Promise.resolve(this);
    this.pose(null, {});
  }

  nosePosition() {
    return this.head.localToWorld(this.noseLocal.clone());
  }

  // Self-contained deterministic pose solver driving the exact preview chibi animations from game snapshots
  pose(character, frame = {}) {
    if (!this.loaded) return;
    const c = character ?? { x: ((frame.x ?? 0.27) - 0.5) * 12, z: 3.35, yaw: Math.PI, phase: 0, stand: 0, speed: 0, time: 0 };
    const time = c.time ?? 0;
    this.root.position.set(c.x, c.y??0, c.z);
    this.root.rotation.set(0, c.yaw ?? Math.PI, 0);

    const a = c.action, progress = a?.progress ?? 0;
    const g = smooth(0.04, 0.85, c.speed ?? 0);
    const stepPhase = (c.phase ?? 0) * 1.35;
    const sw = Math.sin(stepPhase);

    const heldSide = frame.heldFood?.hand ?? null;
    const carrying = !!heldSide;
    const flinch = clamp(frame.impact ?? 0, 0, 1);
    const crouchAmt = Math.max(flinch, frame.crouch ? 0.6 : 0, frame.motion?.crouch ?? 0);

    const motion = frame.motion ?? keyboardMotion(new Set([
      ...(frame.leftArm === 'raise' ? ['leftRaise'] : frame.leftArm === 'reach' ? ['leftReach'] : []),
      ...(frame.rightArm === 'raise' ? ['rightRaise'] : frame.rightArm === 'reach' ? ['rightReach'] : []),
      ...(frame.crouch ? ['crouch'] : []),
    ]));

    let poseOverride = null;
    let jumpY = 0;

    // 1) Pick up ground food or trade item (exact preview bend & paw reach)
    if ((a?.kind === 'pick' || a?.kind === 'trade') && !a.approaching) {
      const reachCurve = Math.sin(clamp(progress, 0, 1) * Math.PI);
      const isLeft = a.hand === 'left';
      poseOverride = {
        bodyPitch: 0.06 + reachCurve * 0.68,
        bodyY: 0.24 - reachCurve * 0.05,
        flX: isLeft ? -0.6 - reachCurve * 0.85 : -0.55 + reachCurve * 0.2,
        flZ: isLeft ? -0.22 - reachCurve * 0.28 : -0.22,
        frX: !isLeft ? -0.6 - reachCurve * 0.85 : -0.55 + reachCurve * 0.2,
        frZ: !isLeft ? 0.22 + reachCurve * 0.28 : 0.22,
      };
    }
    // Reach the brim on the higher jump and tuck the item in on the way down.
    else if (a?.kind === 'grab' && !a.approaching) {
      const p = clamp(progress, 0, 1);
      const arc = Math.sin(p * Math.PI);
      jumpY = arc * (a.item?.type === 'hat' ? 0.90 : 0.36);
      const isLeft = a.hand === 'left';
      poseOverride = {
        bodyPitch: -0.18 + p * 0.22,
        bodyY: 0.26,
        flX: isLeft ? (p < 0.56 ? -2.22 : -1.28) : -1.15,
        flZ: isLeft ? (p < 0.56 ? -0.15 : -0.42) : -0.3,
        frX: !isLeft ? (p < 0.56 ? -2.22 : -1.28) : -1.15,
        frZ: !isLeft ? (p < 0.56 ? 0.15 : 0.42) : 0.3,
        blX: lerp(-0.55, 0.35, arc),
        brX: lerp(-0.55, 0.35, arc),
      };
    }
    // 3) Eat food with both paws cradling at mouth + happy squint & jaw chew!
    else if (a?.kind === 'eat') {
      const up = smooth(0, 0.22, progress) * (1 - smooth(0.82, 1, progress));
      const chew = Math.sin(time * 16) * up;
      poseOverride = {
        bodyPitch: lerp(0.05, 0.1 + chew * 0.03, up),
        bodyY: 0.24 + Math.abs(chew) * 0.012,
        frX: lerp(heldSide === 'right' ? -1.28 : -0.58, -1.52 + chew * 0.12, up),
        frZ: lerp(heldSide === 'right' ? 0.42 : 0.22, 0.54, up),
        flX: lerp(heldSide === 'left' ? -1.28 : -0.58, -1.50 + chew * 0.12, up),
        flZ: lerp(heldSide === 'left' ? -0.42 : -0.22, -0.52, up),
        jawChew: Math.max(0, chew) * 0.035,
        happyEyes: up > 0.35,
      };
    }
    // 4) Sniff food held in left or right paw near button nose
    else if (a?.kind === 'sniff') {
      const sn = smooth(0, 0.26, progress) * (1 - smooth(0.76, 1, progress));
      const pulse = [0.43, 0.63].reduce((s, ctr) => s + Math.exp(-Math.pow((progress - ctr) / 0.05, 2)), 0);
      const isLeft = a.hand === 'left';
      poseOverride = {
        bodyPitch: 0.06 + sn * 0.08,
        bodyY: 0.24,
        flX: isLeft ? lerp(-1.28, -1.62 - pulse * 0.06, sn) : -0.58,
        flZ: isLeft ? lerp(-0.42, -0.48, sn) : -0.22,
        frX: !isLeft ? lerp(-1.28, -1.62 - pulse * 0.06, sn) : -0.58,
        frZ: !isLeft ? lerp(0.42, 0.48, sn) : 0.22,
        headExtraPitch: sn * 0.22 + pulse * 0.08,
      };
    }
    // 5) Drop held food / camera onto ground
    else if (a?.kind === 'drop') {
      const bend = smooth(0, 0.38, progress) * (1 - smooth(0.68, 1, progress));
      const isLeft = a.hand === 'left';
      poseOverride = {
        bodyPitch: 0.08 + bend * 0.62,
        bodyY: 0.24 - bend * 0.04,
        flX: isLeft ? -1.2 - bend * 0.28 : -0.6,
        flZ: isLeft ? -0.35 : -0.22,
        frX: !isLeft ? -1.2 - bend * 0.28 : -0.6,
        frZ: !isLeft ? 0.35 : 0.22,
      };
    }

    if(c.jumpBlend>0) {
      const b=c.jumpBlend;
      poseOverride={bodyPitch:.05+.22*b,bodyY:.24+.04*b,
        flX:-.58-.65*b,frX:-.58-.65*b,flZ:-.24,frZ:.24,
        blX:-.55+.72*b,brX:-.55+.72*b};
    }else if(c.climbBlend>0) {
      const b=c.climbBlend,stride=Math.sin(c.climbBeat)*b;
      poseOverride={bodyPitch:.05-.64*b,bodyY:.24+.08*b,
        flX:-.58-.94*b+.44*stride,frX:-.58-.94*b-.44*stride,flZ:-.24,frZ:.24,
        blX:-.55+.33*b-.42*stride,brX:-.55+.33*b+.42*stride};
    }
    this.shadow.visible=!c.support;

    // ---------- Apply body bounce, sitting / scamper pitch, hind legs & front paws ----------
    const bounceWalk = Math.abs(sw) * (carrying ? 0.055 : 0.075) * g;
    const waveLeft = !poseOverride && heldSide !== 'left' && (frame.leftArm === 'raise' || frame.greetingHand === 'left');
    const waveRight = !poseOverride && heldSide !== 'right' && (frame.rightArm === 'raise' || frame.greetingHand === 'right');
    const reachLeft = !poseOverride && heldSide !== 'left' && frame.leftArm === 'reach';
    const reachRight = !poseOverride && heldSide !== 'right' && frame.rightArm === 'reach';

    const baseRestPitch = (waveLeft || waveRight) ? -0.06 : 0.05 + crouchAmt * 0.24 + (motion.leanPitch ?? 0) * 0.35;
    const baseRestY = 0.24 - crouchAmt * 0.05;

    this.body.position.y = (poseOverride?.bodyY ?? lerp(baseRestY, carrying ? 0.28 : 0.29, g)) + bounceWalk + (jumpY / 1.35);
    this.body.rotation.x = poseOverride?.bodyPitch ?? lerp(baseRestPitch, carrying ? 0.26 : 0.76, g);
    this.body.rotation.y = (motion.bodyYaw ?? 0) * 0.3 * (1 - g);
    this.body.rotation.z = sw * 0.06 * g + (motion.leanRoll ?? 0) * 0.25 * (1 - g);
    this.body.scale.y = (1 - crouchAmt * 0.1) + Math.sin(time * 2.5) * 0.018 * (1 - g * 0.5);

    this.shadow.scale.setScalar(0.95 - clamp(jumpY, 0, 0.35) * 0.6);

    // Hind legs
    this.legs.bl.rotation.x = poseOverride?.blX ?? lerp(-0.55, (carrying ? -0.25 : -0.52) - sw * 0.65, g);
    this.legs.br.rotation.x = poseOverride?.brX ?? lerp(-0.55, (carrying ? -0.25 : -0.52) + sw * 0.65, g);
    this.legs.bl.rotation.y = 0.25 * (1 - g * 0.7);
    this.legs.br.rotation.y = -0.25 * (1 - g * 0.7);
    this.feet.bl.rotation.x = lerp(0.51, 0.3 + sw * 0.25, g);
    this.feet.br.rotation.x = lerp(0.51, 0.3 - sw * 0.25, g);

    // Front arms (sitting rest / wave / reach / webcam arm move / tummy carry / scamper)
    let flX, flZ, frX, frZ;
    if (poseOverride) {
      flX = poseOverride.flX; flZ = poseOverride.flZ;
      frX = poseOverride.frX; frZ = poseOverride.frZ;
    } else {
      // Left arm (fl, sx = +1)
      if (heldSide === 'left') {
        flX = -1.28; flZ = frame.heldFood.type === 'hat' ? 0.4 : -0.42;
      } else {
        const restFlX = waveLeft ? -2.32 : reachLeft ? -1.48 : frame.leftArm === 'move' ? -1.05 : -0.58 + Math.sin(time * 2.4) * 0.05;
        const restFlZ = waveLeft ? 0.35 + Math.sin(time * 10) * 0.25 : reachLeft ? -0.1 : -0.22;
        flX = frame.waveLeft ? restFlX : lerp(restFlX, carrying ? -0.68 + sw * 0.58 : -0.78 + sw * 0.68, g);
        flZ = frame.waveLeft ? restFlZ : lerp(restFlZ, carrying ? -0.16 : -0.1, g);
      }
      // Right arm (fr, sx = -1)
      if (heldSide === 'right') {
        frX = -1.28; frZ = frame.heldFood.type === 'hat' ? -0.4 : 0.42;
      } else {
        const restFrX = waveRight ? -2.32 : reachRight ? -1.48 : frame.rightArm === 'move' ? -1.05 : -0.58 - Math.sin(time * 2.4) * 0.05;
        const restFrZ = waveRight ? -0.35 + Math.sin(time * 10) * 0.25 : reachRight ? 0.1 : 0.22;
        frX = frame.waveRight ? restFrX : lerp(restFrX, carrying ? -0.68 - sw * 0.58 : -0.78 - sw * 0.68, g);
        frZ = frame.waveRight ? restFrZ : lerp(restFrZ, carrying ? 0.16 : 0.1, g);
      }
    }
    this.legs.fl.rotation.set(flX, 0, flZ);
    this.legs.fr.rotation.set(frX, 0, frZ);

    // Tail wag & stream
    this.tail.rotation.x = -0.55 * g + Math.sin(time * 1.6) * 0.12;
    this.tail.rotation.z = Math.sin(time * (2.4 + g * 4)) * (0.28 + g * 0.12);

    // Blink + happy eat squint + jaw chew + ear wiggle
    const bl = poseOverride?.happyEyes ? 0.32 : ((time % 3.2) > 3.07 ? 0.1 : 1);
    for (const e of this.eyes) e.scale.y = bl;
    this.jaw.position.y = -0.085 - (poseOverride?.jawChew ?? 0);
    const twitch = Math.pow(Math.max(0, Math.sin(time * 1.9)), 12) * 0.22;
    const earFlop = bounceWalk * 1.8;
    this.ears[0].rotation.z = -0.1 - twitch + earFlop;
    this.ears[1].rotation.z = 0.1 + twitch - earFlop;

    // Head look: counter-lifts when body leans forward during scamper so cute face always looks ahead!
    const counterLift = -(this.body.rotation.x - 0.05) * 0.88;
    this.head.rotation.y = clamp(-(motion.headYaw ?? 0), -1.05, 1.05);
    this.head.rotation.x = clamp(counterLift + (motion.headPitch ?? 0) + (poseOverride?.headExtraPitch ?? 0), -0.98, 0.5);
    this.head.rotation.z = g > 0.2 ? -sw * 0.08 : Math.sin(time * 1.05) * 0.15 + (motion.headRoll ?? 0) * 0.5;

    this.root.updateMatrixWorld(true);

    // Update splashing food crumbs during 'eat' action
    if (a?.kind === 'eat') {
      const foodType = a.item?.type ?? frame.heldFood?.type ?? 'fruit';
      const palette = CRUMB_COLORS[foodType] ?? CRUMB_COLORS.fruit;
      const mouthLocal = this.root.worldToLocal(this.jaw.localToWorld(V(0, -0.02, 0.11)));
      for (const cr of this.crumbs) {
        const age = (progress - cr.t0) * 1.15;
        if (age > 0 && age < cr.life) {
          cr.m.visible = true;
          cr.m.material = toon(palette[cr.alt], { rim: 0 });
          cr.m.position.set(
            mouthLocal.x + cr.vx * age,
            mouthLocal.y + cr.vy * age - 2.6 * age * age,
            mouthLocal.z + cr.vz * age
          );
          const fade = 1 - Math.pow(age / cr.life, 2) * 0.65;
          cr.m.scale.setScalar(cr.size * fade);
          cr.m.rotation.set(age * 9, age * 7, age * 5);
        } else {
          cr.m.visible = false;
        }
      }
      this.root.updateMatrixWorld(true);
    } else if (this.crumbs) {
      for (const cr of this.crumbs) cr.m.visible = false;
    }
  }

  handPosition(side) {
    return this.loaded ? this.grips[side === 'left' ? 'left' : 'right']?.getWorldPosition(V()) : null;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.shadow.geometry.dispose();
    this.shadow.material.map.dispose();
    this.shadow.material.dispose();
  }
}
