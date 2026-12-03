import { createWalkingVisitor, createCamera, createHat, createBottle, createPhone } from './visitor-model.js?v=80';
import { createCarBody } from './touring-car.js?v=55';
import { woodland, enableWoodlandShadows } from './woodland.js?v=78';
import { createFood } from './food-models.mjs?v=50';
import { InkMacaque } from './ink-macaque.js?v=72';
import * as THREE from './vendor/three.module.js';
import { neutralMotion, keyboardMotion } from './motion.mjs?v=8';
import { frameScene, aimAroundMonkey } from './framing.mjs?v=62';
import { G, HORIZON_HEX, OUTLINE_HEX, glintMat, toon, toonPart } from './toon-style.js';

const COLORS = { fur: 0xa87a53, pale: 0xf3dec0, face: 0xf7b9a4 };
const ink = new THREE.MeshBasicMaterial({ color: OUTLINE_HEX, side: THREE.BackSide });

function shape(parent, geometry, color, position, scale = [1, 1, 1], outline = true) {
  const mesh = new THREE.Mesh(geometry, toon(color));
  mesh.position.set(...position); mesh.scale.set(...scale);
  if (outline) {
    const border = new THREE.Mesh(geometry, ink);
    border.scale.setScalar(1.045); mesh.add(border);
  }
  parent.add(mesh); return mesh;
}
function ball(parent, color, position, scale) { return shape(parent, G.smooth, color, position, scale); }
function box(parent, color, position, scale, outline = true) { return shape(parent, G.box, color, position, scale, outline); }
function tube(parent, points, radius, color) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return shape(parent, new THREE.TubeGeometry(curve, 16, radius, 6, false), color, [0, 0, 0]);
}

// Synchronous fallback rig (kept for compatibility; InkMacaque now resolves synchronously at frame 0)
function createMonkey() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  ball(body, COLORS.fur, [0, 0.75, 0], [0.43, 0.57, 0.36]);
  ball(body, COLORS.pale, [0, 0.75, -0.29], [0.31, 0.4, 0.11]);
  const head = new THREE.Group(); head.position.set(0, 1.37, -0.1); body.add(head);
  ball(head, COLORS.fur, [0, 0, 0], [0.37, 0.36, 0.32]);
  ball(head, COLORS.face, [0, -0.025, -0.265], [0.275, 0.26, 0.105]);
  const elbows = [], hands = [], fingers = [];
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group(); arm.position.set(side * 0.35, 1.04, 0); body.add(arm);
    const elbow = new THREE.Group(); elbow.position.y = -0.35; arm.add(elbow);
    const hand = new THREE.Group(); hand.position.y = -0.4; elbow.add(hand);
    const handFingers = {};
    for (const name of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
      const joints = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
      hand.add(joints[0]); joints[0].add(joints[1]); joints[1].add(joints[2]);
      handFingers[name] = joints;
    }
    fingers.push(handFingers); elbows.push(elbow); hands.push(hand); return arm;
  });
  const tail = new THREE.Group(); tail.position.set(0, 0.35, 0.26); body.add(tail);
  tube(tail, [[0, 0, 0], [0.18, -0.11, 0.26], [0.54, -0.17, 0.46]], 0.06, COLORS.fur);
  return { root, body, head, arms, elbows, hands, fingers, tail };
}

function createItem(type) {
  if (type === 'hat') return createHat();
  if (type === 'phone') return createPhone();
  if (type === 'bottle') return createBottle();
  return type === 'camera' ? createCamera() : createFood(type);
}

function createCar() {
  const root = new THREE.Group();
  const body = createCarBody(); root.add(body.root);

  // Q-version chibi car passenger (matches replay cabin passenger & monkey's eye/blush style!)
  const SKIN = 0xf6ceb0, HAIR = 0x4d3326, SWEATER = 0x5b92c4, COLLAR = 0xfaf3df, BLUSH = 0xf58b8e, DARK = 0x241814;

  const passenger=new THREE.Group();root.add(passenger);
  // Rounded sky-blue sweater shoulders & cream collar inside the open +Z window
  toonPart(passenger, G.smooth, SWEATER, [-0.38, 0.88, 0.56], [0.22, 0.2, 0.18], [0, 0, 0], 0.04, 0.22);
  toonPart(passenger, G.smooth, COLLAR, [-0.38, 1.01, 0.58], [0.14, 0.055, 0.13], [0, 0, 0], 0.03, 0.16);

  const head = new THREE.Group();
  head.position.set(-0.38, 1.18, 0.66);
  passenger.add(head);
  toonPart(head, G.smooth, SKIN, [0, 0, 0], [0.175, 0.175, 0.168], [0, 0, 0], 0.045, 0.2);
  // Fluffy low-poly bob hair + side locks + yellow hairclip + ahoge tuft
  toonPart(head, G.ico1, HAIR, [0, 0.03, -0.025], [0.19, 0.18, 0.18], [0, 0, 0], 0.04, 0.16);
  toonPart(head, G.ico0, HAIR, [0.02, 0.2, -0.01], [0.038, 0.06, 0.038], [-0.2, 0, -0.35], 0.04, 0.18);
  toonPart(head, G.box, 0xf5c84c, [0.15, 0.06, 0.075], [0.018, 0.022, 0.06], [0.2, 0.35, -0.25], 0.05, 0.2);
  for (const sx of [-1, 1]) {
    toonPart(head, G.ico1, HAIR, [sx * 0.15, -0.03, 0.02], [0.075, 0.125, 0.1], [0, 0, -sx * 0.15], 0.035, 0.16);
    // Big glossy dark-amber eyes + double white catchlights + rosy blush
    const eg = new THREE.Group();
    eg.position.set(sx * 0.066, -0.005, 0.156);
    eg.rotation.y = sx * 0.2;
    head.add(eg);
    toonPart(eg, G.smooth, DARK, [0, 0, 0], [0.032, 0.04, 0.015], [0, 0, 0], 0, 0);
    toonPart(eg, G.smooth, 0x6e4026, [0, -0.009, 0.009], [0.022, 0.018, 0.008], [0, 0, 0], 0, 0);
    const g1 = new THREE.Mesh(G.smooth, glintMat); g1.position.set(-0.01, 0.012, 0.015); g1.scale.set(0.011, 0.011, 0.005); eg.add(g1);
    const g2 = new THREE.Mesh(G.smooth, glintMat); g2.position.set(0.01, -0.011, 0.014); g2.scale.set(0.005, 0.005, 0.004); eg.add(g2);
    toonPart(head, G.smooth, BLUSH, [sx * 0.108, -0.044, 0.14], [0.032, 0.019, 0.01], [0, sx * 0.42, 0], 0, 0);
  }
  for (const [bx, by, bz, bs, rz] of [[-0.055, 0.09, 0.138, 0.056, 0.3], [0.015, 0.098, 0.145, 0.06, -0.1], [0.08, 0.082, 0.13, 0.054, -0.35]]) {
    toonPart(head, G.ico0, HAIR, [bx, by, bz], [bs * 1.1, bs * 0.85, bs * 0.7], [0.2, 0, rz], 0, 0.15);
  }
  toonPart(head, G.smileArc, 0x5a342a, [0, -0.058, 0.164], [0.024, 0.017, 0.01], [-0.1, 0, Math.PI], 0, 0);

  // Cute round mitten hand + sleeve cuff reaching out the window
  const hand = new THREE.Group();
  hand.position.set(-0.44, 0.94, 0.96);
  passenger.add(hand);
  toonPart(hand, G.cyl8, SWEATER, [0, 0.02, -0.12], [0.055, 0.18, 0.055], [Math.PI / 2 - 0.25, 0, 0], 0.05, 0.22);
  toonPart(hand, G.smooth, SKIN, [0, 0, 0], [0.075, 0.068, 0.078], [0, 0, 0], 0.06, 0.2);
  toonPart(hand, G.smooth, SKIN, [0.05, 0.01, 0.015], [0.028, 0.025, 0.03], [0, 0, 0], 0, 0.18);

  const food = createFood('fruit');
  food.position.set(-0.43, 0.99, 1.1);
  food.scale.setScalar(0.55);
  passenger.add(food);

  const phone = createPhone();
  phone.position.set(-0.6, 1.18, 1.08);
  passenger.add(phone);

  const reverseLights = new THREE.Group(); root.add(reverseLights);
  for (const side of [-1, 1]) {
    toonPart(reverseLights, G.smooth, 0xfff8d4, [1.73, 0.63, side * 0.48], [0.03, 0.045, 0.055], [0, 0, 0], 0, 0);
  }
  return { root, body, passenger, head, hand, food, phone, reverseLights };
}

export class ComicWorld {
  constructor(canvas, replay = false) {
    this.canvas = canvas; this.replay = replay;
    this.recoveryAttempts = 0;
    this.orbitOffset = 0;
    this.freeAzimuth = null;
    this.draggingView = false;
    this.elevation = 0.59;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearColor(HORIZON_HEX);
    enableWoodlandShadows(this.renderer);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(HORIZON_HEX, 30, 155);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.82));
    const light = new THREE.DirectionalLight(0xfff1d4, 2.2);
    light.position.set(-8, 16, 10);
    this.scene.add(light);
    this.camera = replay
      ? new THREE.PerspectiveCamera(53, 1, 0.08, 420)
      : new THREE.OrthographicCamera(-9, 9, 6, -6, 0.1, 420);
    this.woodland = woodland(this.scene, replay, light);
    this.monkey = createMonkey(); this.monkey.root.position.set(-2, 0, 3.15);
    this.monkey.root.visible = false;
    this.scene.add(this.monkey.root);
    this.car = createCar(); this.scene.add(this.car.root); this.car.root.visible = false;
    this.walker = createWalkingVisitor(); this.scene.add(this.walker.root);
    this.foodMeshes = new Map();
    this.heldFoods = new Map(['left', 'right'].flatMap((side, index) => ['fruit', 'peanut', 'meat', 'camera', 'hat', 'phone', 'bottle'].map(type => {
      const food = createItem(type); food.position.set(0, -0.12, -0.09); food.visible = false;
      this.monkey.hands[index].add(food); return [`${side}:${type}`, food];
    })));
    this.inkMonkey = new InkMacaque(); this.scene.add(this.inkMonkey.root);
    this.characterReady = this.inkMonkey.ready.then(() => {
      if (this.disposed) return;
      this.monkey.root.visible = false;
      for (const [key, food] of this.heldFoods) {
        const [side,type] = key.split(':');
        this.inkMonkey.grips[side].add(food);
        // Hold the hat by its brim, out beside the body.
        food.position.set(type === 'hat' ? (side === 'left' ? 0.22 : -0.22) : 0, 0, 0);
        if (type === 'hat') food.rotation.x = 1.05;
        food.scale.setScalar(0.72);
      }
      this.canvas.dataset.character = 'ink-ready';
      if (this.lastFrame) this.render({ ...this.lastFrame, snap: true }, this.lastTime);
    }).catch(error => { this.canvas.dataset.character = 'load-failed'; console.error('Ink macaque model failed to load', error); });
    if (!this.replay) frameScene(this.camera, 16 / 10);
    this.resize();
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas);
    this.watchContext();
  }
  watchContext() {
    this.onContextLost = event => {
      if (this.disposed) return;
      event.preventDefault();
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = setTimeout(() => this.recoverContext(), 200);
    };
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
  }
  recoverContext() {
    if (this.disposed || !this.renderer.getContext().isContextLost()) return;
    if (this.recoveryAttempts++ >= 2) {
      const error = document.querySelector('#sceneError');
      error.hidden = false; error.textContent = '绘图资源不可用，请重新加载页面。'; return;
    }
    const previous = this.canvas;
    const canvas = previous.cloneNode(false);
    previous.removeEventListener('webglcontextlost', this.onContextLost);
    this.observer.unobserve(previous); previous.replaceWith(canvas);
    this.renderer.dispose(); this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(HORIZON_HEX);
    enableWoodlandShadows(this.renderer);
    this.observer.observe(canvas); this.watchContext(); this.resize();
    if (this.lastFrame) this.render({ ...this.lastFrame, snap: true }, this.lastTime);
  }
  rotateView(yaw, pitch = 0) {
    const angle=(this.freeAzimuth??this.orbitOffset)+yaw;
    const wrapped=Math.atan2(Math.sin(angle),Math.cos(angle));
    if(this.freeAzimuth===null)this.orbitOffset=wrapped;
    else this.freeAzimuth=wrapped;
    this.elevation = Math.max(0.42, Math.min(1.12, this.elevation + pitch));
  }
  followCharacter(character) {
    const behind=(character.yaw??Math.PI)+Math.PI;
    aimAroundMonkey(this.camera,character,this.freeAzimuth??(behind+this.orbitOffset),this.elevation);
  }
  resize() {
    if (this.disposed) return;
    const { width, height } = this.canvas.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    this.renderer.setSize(width, height, false);
    if (this.replay) this.camera.aspect = width / height;
    else {
      frameScene(this.camera, width / height);
      if (this.lastFrame?.character) this.followCharacter(this.lastFrame.character);
    }
    this.camera.updateProjectionMatrix();
    if (this.lastFrame) {
      if (this.visitorShot) this.visitorShot.render(this.renderer, this.scene, this.lastFrame,this.car.root);
      else this.renderer.render(this.scene, this.camera);
    }
  }
  render(frame, time = 0) {
    if (this.disposed) return;
    if (!Number.isFinite(time)) time = Number.isFinite(this.lastTime) ? this.lastTime : 0;
    this.lastFrame = frame;
    const lastTime = Number.isFinite(this.lastTime) ? this.lastTime : time - 16;
    const blend = frame.snap ? 1 : 1 - Math.exp(-Math.min(0.08, Math.max(0, (time - lastTime) / 1000)) * 18);
    this.lastTime = time;
    const playerX = Number.isFinite(frame.x) ? frame.x : 0.27;
    const x = frame.character?.x ?? (playerX - 0.5) * 12;
    if (!this.replay && frame.character) {
      if (!this.draggingView) this.orbitOffset *= Math.exp(-Math.max(0,time-lastTime)*.006);
      this.followCharacter(frame.character);
    }
    const motion = frame.motion || neutralMotion();
    const approaching = !!frame.approach;
    const distance = Number.isFinite(frame.roadDistance) ? Math.max(-1, Math.min(1, frame.roadDistance)) : frame.retreat ? -1 : approaching ? 1 : 0;
    const targetZ = frame.character?.z ?? (3.35 - distance * (distance > 0 ? 1.1 : 0.95));
    this.woodland.follow(x, targetZ, this.camera,frame.character?.supportTree);
    if (this.inkMonkey.loaded) {
      this.inkMonkey.pose(frame.character, frame);
    } else {
      this.monkey.root.rotation.y = (frame.character?.yaw ?? Math.PI) - Math.PI;
      this.monkey.root.position.x = x;this.monkey.root.position.y=frame.character?.y??0;
      this.monkey.root.position.z += (targetZ - this.monkey.root.position.z) * (frame.snap ? 1 : blend);
      const crouch = Math.max(frame.impact ?? 0, frame.crouch ? 0.65 : 0, motion.crouch);
      this.monkey.body.scale.y += ((1 - crouch * 0.28) - this.monkey.body.scale.y) * (frame.snap ? 1 : blend);
      this.monkey.body.position.y = frame.still ? 0 : Math.sin(time * 0.003) * 0.018;
      const ease = frame.snap ? 1 : blend;
      for (const [axis, value] of [['x', motion.leanPitch], ['y', motion.bodyYaw], ['z', motion.leanRoll]]) this.monkey.body.rotation[axis] += (value - this.monkey.body.rotation[axis]) * ease;
      for (const [axis, value] of [['x', motion.headPitch + crouch * 0.15], ['y', motion.headYaw], ['z', motion.headRoll]]) this.monkey.head.rotation[axis] += (value - this.monkey.head.rotation[axis]) * ease;
      this.monkey.tail.rotation.y += (motion.leanRoll * 0.7 + motion.bodyYaw * 0.3 - this.monkey.tail.rotation.y) * ease;
      this.monkey.tail.rotation.x += (-crouch * 0.25 - this.monkey.tail.rotation.x) * ease;
      const armPoses = [frame.leftArm ?? (frame.reach ? 'reach' : 'rest'), frame.rightArm ?? (frame.reach ? 'reach' : 'rest')];
      const down = new THREE.Vector3(0, -1, 0);
      const bodyInverse = this.monkey.body.quaternion.clone().invert();
      armPoses.forEach((pose, index) => {
        const name = index === 0 ? 'left' : 'right';
        const joint = frame.motion?.[name] || keyboardMotion(new Set(pose === 'raise' ? [name + 'Raise'] : pose === 'reach' ? [name + 'Reach'] : pose === 'move' ? [name + 'Bend'] : []))[name];
        const arm = this.monkey.arms[index], elbow = this.monkey.elbows[index], hand = this.monkey.hands[index];
        const upper = new THREE.Vector3(...joint.upper).applyQuaternion(bodyInverse).normalize();
        const upperTarget = new THREE.Quaternion().setFromUnitVectors(down, upper);
        arm.quaternion.slerp(upperTarget, ease);
        const upperInverse = upperTarget.clone().invert();
        const fore = new THREE.Vector3(...joint.fore).applyQuaternion(bodyInverse).applyQuaternion(upperInverse).normalize();
        const foreTarget = new THREE.Quaternion().setFromUnitVectors(down, fore);
        elbow.quaternion.slerp(foreTarget, ease);
        const palm = new THREE.Vector3(...joint.palm).applyQuaternion(bodyInverse).applyQuaternion(upperInverse).applyQuaternion(foreTarget.clone().invert()).normalize();
        hand.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(down, palm), ease);
        for (const [finger, joints] of Object.entries(this.monkey.fingers[index])) joints.forEach((joint, j) => {
          const angle = frame.hands?.[name]?.fingers[finger]?.[j] ?? 0.12;
          joint.rotation.x += (angle - joint.rotation.x) * ease;
        });
      });
    }
    this.walker.pose(frame.walker);
    this.car.root.visible = !!frame.car;
    if (frame.car) {
      this.car.root.position.set((frame.car.x - 0.5) * 12, 0, frame.car.laneZ ?? -0.1);
      this.car.body.roll(this.car.root.position.x);
      const yielding = ['避让', '碰撞'].includes(frame.car.response) || ['reacting', 'braking', 'waiting', 'impact'].includes(frame.car.traffic);
      this.car.body.setBraking(['braking', 'waiting', 'impact'].includes(frame.car.traffic) || ['stopped', 'braking', 'observing'].includes(frame.car.phase));
      this.car.reverseLights.visible = frame.car.phase === 'reversing';
      this.car.passenger.visible=!frame.car.passengerOutside;
      this.car.head.rotation.y = frame.car.attention ? 0.15 : -1.0;
      this.car.food.visible = !yielding && !!frame.car.hasFood && !frame.car.attention;
      this.car.phone.visible = frame.car.filming ?? (frame.car.response === '拍摄');
      this.car.hand.position.set(this.car.phone.visible ? -0.64 : -0.44, this.car.phone.visible ? 1.08 : 0.94, this.car.phone.visible ? 1.16 : 0.96);
      this.car.hand.visible = !yielding && (frame.car.attention || !!frame.car.response);
    }
    for (const { root } of this.foodMeshes.values()) root.visible = false;
    for (const item of frame.foods ?? []) {
      if (!this.foodMeshes.has(item.id)) {
        const root = new THREE.Group(), food = createItem(item.type); root.add(food);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 32), new THREE.MeshBasicMaterial({ color: 0xffe885, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
        ring.renderOrder = 3;
        ring.rotation.x = -Math.PI / 2; ring.position.y = item.type === 'hat' ? -0.015 : -0.17; root.add(ring); this.scene.add(root);
        this.foodMeshes.set(item.id, { root, ring });
      }
      const { root, ring } = this.foodMeshes.get(item.id), t = item.flight ?? 1;
      root.visible = item.treeIndex==null || this.woodland.treeVisible(item.treeIndex); ring.visible = !this.visitorShot && frame.nearFoodID === item.id && t >= 1 && !frame.heldFood;
      ring.scale.setScalar(1 + (frame.foodProgress ?? 0) * 0.22);
      ring.material.color.setHex(frame.foodProgress > 0 ? 0xf2a93b : 0xffe885);
      root.position.set(((item.fromX ?? item.x) * (1 - t) + item.x * t - 0.5) * 12,
        (item.fromY ?? 0.95) * (1 - t) + (item.y ?? (item.type === 'hat' ? 0.025 : 0.2)) * t + Math.sin(Math.PI * t) * (item.arcHeight ?? (item.fromY != null ? 0.16 : 0.8)), (item.fromZ ?? 1.02) * (1 - t) + item.z * t);
      root.rotation.y = item.id * 0.8;
    }
    const eatShrink = frame.character?.action?.kind === 'eat'
      ? 1 - THREE.MathUtils.smoothstep(frame.character.action.progress ?? 0, 0.14, 0.62) * 0.72
      : 1;
    for (const [key, food] of this.heldFoods) {
      const vis = key === `${frame.heldFood?.hand ?? 'right'}:${frame.heldFood?.type}`;
      food.visible = vis;
      if (vis) food.scale.setScalar(0.72 * eatShrink);
    }
    if (this.visitorShot) {
      this.car.root.visible = false;
      this.visitorShot.render(this.renderer, this.scene, frame,this.car.root);
      return;
    }
    if (this.replay) {
      const progress = Math.min(1, Math.max(0, frame.viewProgress ?? 0.5));
      const phone = frame.viewpoint === 'phone';
      const offset = phone ? 2.1 - progress * 4.2 : frame.continuousReplay ? 4.2 - progress * 8.4 : frame.car ? Math.min(9, Math.max(-6.5, (frame.car.x - (frame.x ?? 0.27)) * 12)) : 9;
      this.camera.position.set(x + offset, phone ? 1.75 : 1.9, phone ? -0.7 : -1.3);
      this.camera.lookAt(x, 0.95+(frame.character?.y??0), frame.character?.z ?? this.monkey.root.position.z);
      this.car.root.visible = false;
      if(frame.walker?.phase==='filming') {
        const w=frame.walker;
        this.car.root.visible=!!frame.car && w.fromCarID===frame.car.id;
        this.walker.root.visible=false;
        this.camera.position.set((w.x-.5)*12,1.65,w.z);
        this.camera.lookAt(x,.68+(frame.character?.y??0),targetZ);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }
  handWorldPosition(side) {
    return this.inkMonkey.handPosition(side) ?? this.monkey.hands[side === 'left' ? 0 : 1].getWorldPosition(new THREE.Vector3());
  }
  visitorScreenPosition(type) {
    if (!this.walker.root.visible) return null;
    const target = this.walker[type];
    const p = target.getWorldPosition(new THREE.Vector3()); p.y += type === 'hat' ? 0.34 : 0.28; p.project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }
  foodScreenPosition(id) {
    const mesh = this.foodMeshes.get(id);
    if (!mesh?.root.visible) return null;
    const p = mesh.root.position.clone(); p.y += 0.5; p.project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.recoveryTimer); this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.visitorShot?.dispose();
    this.woodland.dispose();
    this.car.body.dispose();
    this.inkMonkey.dispose(); this.observer.disconnect(); this.renderer.dispose(); this.renderer.forceContextLoss();
  }
}
