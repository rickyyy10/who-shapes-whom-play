import * as THREE from './vendor/three.module.js';
import { G, toonPart } from './toon-style.js';

const bow = x => 0.055 * Math.max(0, 1 - (x / 0.365) ** 2);

function sausage(root) {
  // Low-poly cel-shaded curved sausage with pinched ends and three grill cuts
  const casing = new THREE.CapsuleGeometry(0.105, 0.52, 4, 10);
  casing.rotateZ(-Math.PI / 2);
  let g = casing.toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + bow(p.getX(i)));
  g.computeVertexNormals();
  const body = toonPart(root, g, 0xc96b4b, [0, 0, 0], [1, 1, 1], [0, 0, 0], 0.055, 0.22);
  body.name = 'Sausage casing';
  for (const sign of [-1, 1]) {
    toonPart(root, G.ico1, 0xb0563c, [sign * 0.366, 0, 0], [0.028, 0.038, 0.038], [0, 0, 0], 0, 0.15);
    toonPart(root, G.cone6, 0xd98462, [sign * 0.404, 0, 0], [0.045, 0.068, 0.045], [0, 0, sign * Math.PI / 2], 0.06, 0.2);
  }
  for (const center of [-0.14, 0, 0.14]) {
    toonPart(root, G.box, 0x7d3d2b, [center, 0.095, bow(center)], [0.028, 0.032, 0.14], [0, 0.25, 0], 0, 0);
  }
}

// Shared by the live scene, held food, replay and character preview.
export function createFood(type) {
  const root = new THREE.Group();
  root.name = type === 'meat' ? 'Sausage' : type;
  if (type === 'fruit') {
    toonPart(root, G.ico1, 0xd9483b, [0, 0, 0], [0.215, 0.205, 0.215], [0, 0, 0], 0.065, 0.28);
    toonPart(root, G.cyl6, 0x5a3e2a, [0, 0.215, 0], [0.02, 0.1, 0.02], [0, 0, 0], 0, 0);
    toonPart(root, G.ico0, 0x6fae5c, [0.065, 0.235, 0], [0.09, 0.028, 0.05], [0, 0, 0.42], 0.06, 0.18);
  } else if (type === 'peanut') {
    toonPart(root, G.ico1, 0xd8b07a, [-0.105, 0, 0], [0.145, 0.115, 0.12], [0, 0.2, 0], 0.07, 0.24);
    toonPart(root, G.ico1, 0xd8b07a, [0.105, 0, 0], [0.138, 0.11, 0.115], [0, -0.2, 0], 0.07, 0.24);
    toonPart(root, G.cyl6, 0xc2965e, [0, 0, 0], [0.082, 0.12, 0.082], [0, 0, Math.PI / 2], 0, 0.15);
  } else if (type === 'meat') {
    sausage(root);
  }
  return root;
}
