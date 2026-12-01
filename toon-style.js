import * as THREE from './vendor/three.module.js';

// Shared BotW-inspired 3-step cel-shading gradient + warm rim light + subtle dark outline
export const SKY_TOP = 0x5aa6dd;
export const HORIZON_HEX = 0xd6e8df;
export const OUTLINE_HEX = 0x2e2a24;

export const gradMap = new THREE.DataTexture(new Uint8Array([124, 192, 255]), 3, 1, THREE.RedFormat);
gradMap.minFilter = gradMap.magFilter = THREE.NearestFilter;
gradMap.needsUpdate = true;

export const outlineMat = new THREE.MeshBasicMaterial({ color: OUTLINE_HEX, side: THREE.BackSide });
export const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

const matCache = new Map();
export function toon(color, { rim = 0.26, vertexColors = false, fog = true, side = THREE.FrontSide, emissive = 0x000000 } = {}) {
  const key = [color, rim, vertexColors, fog, side, emissive].join('|');
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, emissive, gradientMap: gradMap, vertexColors, fog, side });
  if (rim > 0) {
    m.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += vec3(1.0, 0.95, 0.82) * rimF * ${rim.toFixed(3)};
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'zrim-' + rim;
  }
  matCache.set(key, m);
  return m;
}

export const G = {
  ico0: new THREE.IcosahedronGeometry(1, 0),
  ico1: new THREE.IcosahedronGeometry(1, 1),
  ico2: new THREE.IcosahedronGeometry(1, 2),
  smooth: new THREE.SphereGeometry(1, 20, 14),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone6: new THREE.ConeGeometry(1, 1, 6),
  smileArc: new THREE.TorusGeometry(1, 0.22, 6, 12, Math.PI),
};

export function toonPart(parent, geo, color, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], outline = 0.055, rim = 0.26) {
  const m = new THREE.Mesh(geo, color === 0xffffff && rim === 0 ? glintMat : toon(color, { rim }));
  m.position.set(...pos);
  m.scale.set(...scale);
  m.rotation.set(...rot);
  m.castShadow = !(color === 0xffffff && rim === 0);
  m.receiveShadow = true;
  if (outline > 0) {
    const o = new THREE.Mesh(geo, outlineMat);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  parent.add(m);
  return m;
}
