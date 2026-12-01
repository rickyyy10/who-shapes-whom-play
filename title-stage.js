import * as THREE from './vendor/three.module.js';
import { woodland, enableWoodlandShadows } from './woodland.js?v=58';
import { InkMacaque } from './ink-macaque.js?v=50';
import { createCarBody } from './touring-car.js?v=55';
import { createWalkingVisitor } from './visitor-model.js?v=55';
import { createFood } from './food-models.mjs?v=50';
import { G, HORIZON_HEX, glintMat, toon, toonPart } from './toon-style.js';

function makeMoteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255, 252, 232, 1)');
  grad.addColorStop(0.45, 'rgba(255, 238, 176, 0.72)');
  grad.addColorStop(1, 'rgba(255, 238, 176, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addCarPassenger(carRoot) {
  const SKIN = 0xf6ceb0, HAIR = 0x4d3326, SWEATER = 0x5b92c4, COLLAR = 0xfaf3df, BLUSH = 0xf58b8e, DARK = 0x241814;
  toonPart(carRoot, G.smooth, SWEATER, [-0.38, 0.88, 0.56], [0.22, 0.2, 0.18], [0, 0, 0], 0.04, 0.22);
  toonPart(carRoot, G.smooth, COLLAR, [-0.38, 1.01, 0.58], [0.14, 0.055, 0.13], [0, 0, 0], 0.03, 0.16);
  const head = new THREE.Group();
  head.position.set(-0.38, 1.18, 0.66);
  head.rotation.y = 0.18;
  carRoot.add(head);
  toonPart(head, G.smooth, SKIN, [0, 0, 0], [0.175, 0.175, 0.168], [0, 0, 0], 0.045, 0.2);
  toonPart(head, G.ico1, HAIR, [0, 0.03, -0.025], [0.19, 0.18, 0.18], [0, 0, 0], 0.04, 0.16);
  toonPart(head, G.ico0, HAIR, [0.02, 0.2, -0.01], [0.038, 0.06, 0.038], [-0.2, 0, -0.35], 0.04, 0.18);
  toonPart(head, G.box, 0xf5c84c, [0.15, 0.06, 0.075], [0.018, 0.022, 0.06], [0.2, 0.35, -0.25], 0.05, 0.2);
  for (const sx of [-1, 1]) {
    toonPart(head, G.ico1, HAIR, [sx * 0.15, -0.03, 0.02], [0.075, 0.125, 0.1], [0, 0, -sx * 0.15], 0.035, 0.16);
    const eg = new THREE.Group();
    eg.position.set(sx * 0.066, -0.005, 0.156);
    eg.rotation.y = sx * 0.2;
    head.add(eg);
    toonPart(eg, G.smooth, DARK, [0, 0, 0], [0.032, 0.04, 0.015], [0, 0, 0], 0, 0);
    const g1 = new THREE.Mesh(G.smooth, glintMat);
    g1.position.set(-0.01, 0.012, 0.015);
    g1.scale.set(0.011, 0.011, 0.005);
    eg.add(g1);
    toonPart(head, G.smooth, BLUSH, [sx * 0.108, -0.044, 0.14], [0.032, 0.019, 0.01], [0, sx * 0.42, 0], 0, 0);
  }
  return head;
}

export function mountTitleStage() {
  if (typeof document === 'undefined') return null;
  const entry = document.querySelector('#entryScreen');
  const canvas = document.querySelector('#titleCanvas');
  if (!entry || !canvas || entry.hidden) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(HORIZON_HEX, 1);
  enableWoodlandShadows(renderer);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HORIZON_HEX, 28, 152);
  scene.add(new THREE.AmbientLight(0xf6faff, 0.88));
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.28);
  sun.position.set(-9, 15, 11);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 420);
  const env = woodland(scene, true, sun);

  // Foreground chibi macaque holding a red fruit on the sunlit meadow
  const monkey = new InkMacaque();
  scene.add(monkey.root);
  const heldFruit = createFood('fruit');
  heldFruit.scale.setScalar(0.74);
  monkey.grips.right.add(heldFruit);

  // Scattered roadside treats near the monkey for narrative storytelling
  const groundProps = new THREE.Group();
  scene.add(groundProps);
  const propPeanut = createFood('peanut');
  propPeanut.position.set(0.32, 0.15, 3.38);
  propPeanut.rotation.set(0.12, 0.8, -0.1);
  propPeanut.scale.setScalar(0.88);
  groundProps.add(propPeanut);

  const propFruit = createFood('fruit');
  propFruit.position.set(1.58, 0.17, 3.22);
  propFruit.rotation.set(-0.08, -0.5, 0.06);
  propFruit.scale.setScalar(0.82);
  groundProps.add(propFruit);

  // Straw-hatted Q-version hiker across the clearing quietly observing
  const walker = createWalkingVisitor();
  scene.add(walker.root);

  // Retro cream-and-coral safari minivan cruising gently along the woodland road
  const carGroup = new THREE.Group();
  const carBody = createCarBody();
  carGroup.add(carBody.root);
  const passengerHead = addCarPassenger(carGroup);
  scene.add(carGroup);

  // Floating sunlit pollen / dandelion motes (BotW golden-hour atmosphere)
  const moteCount = 52;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 11;
    motePos[i * 3 + 1] = 0.25 + Math.random() * 2.8;
    motePos[i * 3 + 2] = -1.5 + Math.random() * 7.2;
    moteSeeds[i] = Math.random() * Math.PI * 2;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteTex = makeMoteTexture();
  const moteMat = new THREE.PointsMaterial({
    size: 0.13,
    map: moteTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  let disposed = false;
  let rafId = 0;
  let pointerX = 0, pointerY = 0;
  let smoothX = 0, smoothY = 0;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  const startAt = performance.now();

  function resize() {
    if (disposed) return;
    const rect = entry.getBoundingClientRect();
    const w = Math.max(2, rect.width || window.innerWidth);
    const h = Math.max(2, rect.height || window.innerHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function onPointerMove(e) {
    if (reducedMotion) return;
    pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  }

  function renderFrame(now) {
    if (disposed) return;
    if (entry.hidden) {
      dispose();
      return;
    }
    const t = reducedMotion ? 1.8 : (now - startAt) * 0.001;
    smoothX += (pointerX - smoothX) * 0.045;
    smoothY += (pointerY - smoothY) * 0.045;

    // Aspect-adaptive framing: keeps upper 46% airy sky for typography & fits both monkey and hiker in portrait or 16:9
    const aspect = camera.aspect || 1;
    const camZ = 7.85 + Math.max(0, 1.18 - aspect) * 2.75;
    const camY = 1.24 + Math.max(0, 1.1 - aspect) * 0.16;
    camera.position.set(smoothX * 0.24, camY - smoothY * 0.1, camZ);
    camera.lookAt(smoothX * 0.08, 1.06 - smoothY * 0.04, 0);

    env.follow(0, 2.2, camera);

    // Expressive 11.5s loop for the chibi macaque: curious gaze -> gentle wave -> sniff fruit -> happy nibble!
    const cycle = t % 11.5;
    let action = null;
    let leftArm = 'rest';
    let headYaw = Math.sin(t * 0.85) * 0.24;
    if (cycle > 2.0 && cycle < 3.9) {
      leftArm = 'raise';
      headYaw = -0.22;
    } else if (cycle >= 4.5 && cycle < 6.1) {
      action = { kind: 'sniff', hand: 'right', progress: (cycle - 4.5) / 1.6 };
    } else if (cycle >= 6.4 && cycle < 8.8) {
      action = { kind: 'eat', hand: 'right', progress: (cycle - 6.4) / 2.4 };
    }
    const eatShrink = action?.kind === 'eat'
      ? 1 - THREE.MathUtils.smoothstep(action.progress, 0.16, 0.72) * 0.55
      : 1;
    heldFruit.scale.setScalar(0.74 * eatShrink);

    monkey.pose(
      { x: 0.96, z: 2.95, yaw: -0.56, phase: 0, stand: 0, speed: 0, time: t, action },
      {
        heldFood: { hand: 'right', type: 'fruit' },
        leftArm,
        motion: {
          crouch: 0,
          leanPitch: 0,
          bodyYaw: Math.sin(t * 0.5) * 0.06,
          leanRoll: 0,
          headPitch: Math.sin(t * 1.1) * 0.05,
          headYaw,
          headRoll: Math.sin(t * 0.7) * 0.06,
        },
      }
    );

    // Hiker watches warmly and waves back when the monkey waves
    const waving = cycle > 2.2 && cycle < 4.2;
    walker.pose({
      x: 0.5 - 1.38 / 12,
      z: 2.08,
      yaw: 0.62,
      stride: 0,
      direction: 1,
      phase: 'watching',
      wavedBack: waving,
      wave: Math.sin(t * 5.2),
      hasCamera: true,
      offer: null,
      snack: null,
    });

    // Safari minivan smoothly cruises along the road, gently slowing near the center clearing
    const loop = ((t * 0.052 + 0.36) % 1);
    const eased = loop + Math.sin(loop * Math.PI * 2) * 0.055;
    const carX = 15.5 - eased * 31.0;
    const slowing = Math.abs(carX + 0.3) < 2.6;
    carGroup.position.set(carX, 0, -0.22);
    carBody.roll(carX);
    carBody.setBraking(slowing);
    passengerHead.rotation.y = slowing ? 0.25 : -0.35;

    // Drift golden pollen motes
    const posAttr = moteGeo.attributes.position;
    for (let i = 0; i < moteCount; i++) {
      const seed = moteSeeds[i];
      posAttr.setY(i, 0.25 + ((motePos[i * 3 + 1] + t * 0.11 + seed) % 2.75));
      posAttr.setX(i, motePos[i * 3] + Math.sin(t * 0.45 + seed) * 0.28);
    }
    posAttr.needsUpdate = true;

    renderer.render(scene, camera);
    if (!canvas.dataset.ready) canvas.dataset.ready = 'true';

    if (!reducedMotion) rafId = requestAnimationFrame(renderFrame);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pagehide', dispose);
    attrObserver.disconnect();
    env.dispose();
    carBody.dispose();
    monkey.dispose();
    moteGeo.dispose();
    moteTex.dispose();
    moteMat.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
  }

  const attrObserver = new MutationObserver(() => {
    if (entry.hidden) dispose();
  });
  attrObserver.observe(entry, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pagehide', dispose);

  resize();
  renderFrame(startAt);
  return { dispose };
}

mountTitleStage();
