import { LANE_Z, MAP_LIMIT, onMap, roadX, worldX } from './terrain.mjs';
import { outsideParkedCar } from './road-traffic.mjs';

export const MONKEY_RADIUS = 0.36;
export const WALKER_RADIUS = 0.30;

function makeDeterministicRng(seed0 = 109) {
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

// 1. Exact deterministic woodland tree table shared 1:1 with woodland.js
export const TREE_COLLIDERS = (() => {
  const list = [];
  function addTree(x, z, height, isPine) {
    const sc = height / 4.2;
    list.push({
      x,
      z,
      height,
      sc,
      isPine,
      // Solid trunk + root flare / low pine skirt radius
      radius: (isPine ? 0.36 : 0.25) * sc,
    });
  }
  for (const [z, count] of [[-43, 18], [-34, 17], [-24, 19], [-14, 19], [-6.8, 17], [12, 17], [23, 19], [33, 18], [44, 18]]) {
    for (let i = 0; i < count; i++) {
      const seed = i * 2.399 + z;
      const x = (i - (count - 1) / 2) * 4.9 + Math.sin(seed) * 1.55;
      const h = 4.3 + (1 + Math.cos(seed * 2.1)) * 1.45;
      addTree(x, z + 1.4 * Math.sin(seed * 2), h, (i + Math.abs(Math.round(z))) % 3 === 0);
    }
  }
  addTree(-10, 6.4, 5.8, false);
  addTree(10.6, 7.3, 5.5, true);
  return Object.freeze(list);
})();

// Short runs leave gaps at crossings, the starting clearing and feeding spots.
export const GUARDRAILS = [
  ...[[-38,-30],[-23,-16],[-10,-4.1],[4.2,11],[18,25],[31,38]].map(([start,end])=>({start,end,z:3.12})),
  ...[[-36,-27],[-19,-12],[-5,2],[10,17],[25,34]].map(([start,end])=>({start,end,z:-2.75})),
].map(rail=>({...rail,height:.93,radius:.14}));

export function treeBranch(tree) {
  return {direction:tree.z>0?-1:1, length:1.72*tree.sc, height:1.35*tree.sc-.018};
}

function closestRailX(rail,x) {return Math.max(rail.start,Math.min(rail.end,x));}

// 2. Deterministic roadside & meadow boulders/rocks shared 1:1 with woodland.js
export const ROCK_COLLIDERS = (() => {
  const { rand, range, pick } = makeDeterministicRng(307);
  const colors = [0xa6a398, 0x939088, 0xb5b0a2, 0x8b8a82];
  const rocks = [];
  let attempts = 0;
  while (rocks.length < 40 && attempts < 600) {
    attempts++;
    const x = range(-41, 41);
    const side = rand() < 0.5 ? -1 : 1;
    // Keep asphalt road (|z|<=1.95) and pedestrian footpath (z in [1.55, 2.55]) completely clear
    const z = side > 0 ? range(2.85, 38) : range(-38, -2.65);
    const r = range(0.24, 0.52);
    // Keep initial monkey spawn (-2.76, 3.35) & nearby central clearing comfortable
    if (Math.hypot(x + 2.76, z - 3.35) < 2.2) continue;
    if (Math.abs(x) < 4.5 && z > 2.5 && z < 5.2) continue;
    const radius = r * 1.08;
    if (TREE_COLLIDERS.some(t => Math.hypot(t.x - x, t.z - z) < t.radius + radius + 0.55)) continue;
    if (rocks.some(o => Math.hypot(o.x - x, o.z - z) < o.radius + radius + 0.7)) continue;
    rocks.push({
      x,
      z,
      r,
      radius,
      color: pick(colors),
      rot: [rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5],
    });
  }
  return Object.freeze(rocks);
})();

export function overlapsStaticObstacle(x, z, actorRadius = 0.25) {
  if(GUARDRAILS.some(r=>Math.hypot(x-closestRailX(r,x),z-r.z)<actorRadius+r.radius))return true;
  for (const t of TREE_COLLIDERS) {
    const minD = t.radius + actorRadius;
    if (Math.abs(x - t.x) < minD && Math.abs(z - t.z) < minD && Math.hypot(x - t.x, z - t.z) < minD) return true;
  }
  for (const rk of ROCK_COLLIDERS) {
    const minD = rk.radius + actorRadius;
    if (Math.abs(x - rk.x) < minD && Math.abs(z - rk.z) < minD && Math.hypot(x - rk.x, z - rk.z) < minD) return true;
  }
  return false;
}

export function resolveCircleObstacles(x, z, actorRadius, extraCircles = []) {
  let px = onMap(x), pz = onMap(z);
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const list of [extraCircles, ROCK_COLLIDERS, TREE_COLLIDERS]) {
      for (const obs of list) {
        const minD = obs.radius + actorRadius;
        const dx = px - obs.x, dz = pz - obs.z;
        if (Math.abs(dx) >= minD || Math.abs(dz) >= minD) continue;
        const d = Math.hypot(dx, dz);
        if (d >= minD) continue;
        if (d > 1e-6) {
          const push = (minD - d) + 1e-4;
          px += (dx / d) * push;
          pz += (dz / d) * push;
        } else {
          pz += minD + 1e-3;
        }
        moved = true;
      }
    }
    for(const rail of GUARDRAILS) {
      const dx=px-closestRailX(rail,px),dz=pz-rail.z;
      const d=Math.hypot(dx,dz),clearance=actorRadius+rail.radius;
      if(d>=clearance)continue;
      if(d>.0001){px+=dx*(clearance/d-1);pz+=dz*(clearance/d-1);}
      else pz+=clearance;
      moved=true;
    }
    px = onMap(px);
    pz = onMap(pz);
    if (!moved) break;
  }
  return { x: px, z: pz };
}

function depenetrateBox(px, pz, cx, cz, halfX, halfZ) {
  const dx = px - cx, dz = pz - cz;
  if (Math.abs(dx) >= halfX || Math.abs(dz) >= halfZ) return { x: px, z: pz };
  const penX = halfX - Math.abs(dx);
  const penZ = halfZ - Math.abs(dz);
  if (penX < penZ) {
    return { x: cx + (dx >= 0 ? 1 : -1) * (halfX + 0.004), z: pz };
  }
  return { x: px, z: cz + (dz >= 0 ? 1 : -1) * (halfZ + 0.004) };
}

function carShouldBlockMonkey(from, car) {
  if (!car) return false;
  if (car.stationary?.()) return true;
  const vel = Math.abs(car.traffic?.velocity ?? 0);
  if (vel < 1.5) return true;
  // Also block walking sideways into the door/flank of a passing, braking, reversing, or leaving car
  const carWorldX = worldX(car.x);
  return Math.abs(from.x - carWorldX) < 2.12 && Math.abs(from.z - (car.laneZ ?? LANE_Z)) >= 1.05;
}

export function resolveMonkeyCollisions(from, to, yaw = 0, { car = null, walker = null } = {}) {
  let pos = { x: onMap(to.x), z: onMap(to.z) };
  const blockCar = carShouldBlockMonkey(from, car);
  const carWorldX = car ? worldX(car.x) : 0;
  const carLaneZ = car?.laneZ ?? LANE_Z;
  const s = Math.abs(Math.sin(yaw)), c = Math.abs(Math.cos(yaw));
  const carHalfX = 1.72 + Math.hypot(0.42 * c, 0.59 * s);
  const carHalfZ = 0.73 + Math.hypot(0.42 * s, 0.59 * c);

  if (blockCar) {
    pos = outsideParkedCar(from, { x: pos.x, z: pos.z, yaw }, carWorldX);
    pos = depenetrateBox(pos.x, pos.z, carWorldX, carLaneZ, carHalfX, carHalfZ);
  }

  const dynamicCircles = [];
  if (walker && !walker.finished) {
    dynamicCircles.push({ x: worldX(walker.x), z: walker.z, radius: WALKER_RADIUS });
  }

  pos = resolveCircleObstacles(pos.x, pos.z, MONKEY_RADIUS, dynamicCircles);

  if (blockCar) {
    pos = depenetrateBox(pos.x, pos.z, carWorldX, carLaneZ, carHalfX, carHalfZ);
  }
  return { x: onMap(pos.x), z: onMap(pos.z) };
}

export function resolveWalkerCollisions(walker, monkey, car = null) {
  if (!walker || walker.finished) return;
  let wx = worldX(walker.x);
  let wz = walker.z;

  if (monkey) {
    const minD = WALKER_RADIUS + MONKEY_RADIUS;
    const dx = wx - monkey.x;
    let dz = wz - monkey.z;
    // When walking along the footpath past a stationary monkey directly ahead, gently sidestep onto the shoulder (+Z)
    if (Math.abs(dx) < minD && Math.abs(dz) < 0.14 && ['walking', 'passing', 'avoiding', 'escaping'].includes(walker.phase)) {
      wz += 0.08;
      dz = wz - monkey.z;
    }
    const resolved = resolveCircleObstacles(wx, wz, WALKER_RADIUS, [{ x: monkey.x, z: monkey.z, radius: MONKEY_RADIUS }]);
    wx = resolved.x;
    wz = resolved.z;
  } else {
    const resolved = resolveCircleObstacles(wx, wz, WALKER_RADIUS);
    wx = resolved.x;
    wz = resolved.z;
  }

  if (car) {
    const dep = depenetrateBox(wx, wz, worldX(car.x), car.laneZ ?? LANE_Z, 1.76 + WALKER_RADIUS, 0.76 + WALKER_RADIUS);
    wx = dep.x;
    wz = dep.z;
  }

  walker.x = roadX(wx);
  walker.z = onMap(wz);
}
