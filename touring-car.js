import * as T from './vendor/three.module.js';
import { G, glintMat, outlineMat, toon, toonPart } from './toon-style.js';

// Cute rounded Zelda / Ghibli style retro safari minivan.
// Local -X is the nose (-1.72..+1.72) and +Z is the open passenger window.
function roundedRectShape(len, wid, r) {
  const x = len / 2, y = wid / 2, s = new T.Shape();
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

export function createCarBody() {
  const root = new T.Group();
  const ownedGeos = [];
  const CREAM = 0xfaf5e6, CORAL = 0xdf6856, ROOF = 0xfffcf2, GLASS = 0x537f96, CABIN = 0x28353c;
  const SEAT = 0xb88b62, TRIM = 0x363938, METAL = 0xd6d2c4, HEADLAMP = 0xfff4bc;

  const taillampMat = toon(0xc94a3e, { rim: 0.14 });

  function addBevelPart(geo, color, pos, rot = [0, 0, 0], outline = 0.022, rim = 0.24) {
    ownedGeos.push(geo);
    const m = new T.Mesh(geo, toon(color, { rim }));
    m.position.set(...pos); m.rotation.set(...rot);
    m.castShadow = true; m.receiveShadow = true;
    if (outline > 0) {
      const o = new T.Mesh(geo, outlineMat);
      o.scale.set(1 + outline * 0.55, 1 + outline, 1 + outline);
      m.add(o);
    }
    root.add(m);
    return m;
  }

  // 1) Sculpted rounded minivan lower silhouette with wheel-arch cutouts (x in [-1.68, +1.68], z in [-0.66, +0.66])
  const sideShape = new T.Shape();
  sideShape.moveTo(-1.62, 0.34);
  sideShape.quadraticCurveTo(-1.72, 0.38, -1.70, 0.64);
  sideShape.quadraticCurveTo(-1.66, 0.84, -1.36, 0.87);
  sideShape.lineTo(1.42, 0.87);
  sideShape.quadraticCurveTo(1.66, 0.86, 1.68, 0.66);
  sideShape.lineTo(1.68, 0.42);
  sideShape.quadraticCurveTo(1.66, 0.34, 1.52, 0.34);
  for (const axle of [1.06, -1.06]) {
    sideShape.lineTo(axle + 0.37, 0.34);
    sideShape.absarc(axle, 0.34, 0.37, 0, Math.PI, false);
  }
  sideShape.closePath();
  const hullGeo = new T.ExtrudeGeometry(sideShape, {
    depth: 1.24, bevelEnabled: true, bevelSize: 0.055, bevelThickness: 0.055, bevelSegments: 4, curveSegments: 14,
  });
  hullGeo.translate(0, 0, -0.62);
  addBevelPart(hullGeo, CREAM, [0, 0, 0], [0, 0, 0], 0.024, 0.25);

  // Warm coral-red retro beltline band wrapping around the rounded body
  const beltGeo = new T.ExtrudeGeometry(roundedRectShape(3.42, 1.33, 0.22), {
    depth: 0.13, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2,
  });
  beltGeo.rotateX(Math.PI / 2);
  addBevelPart(beltGeo, CORAL, [-0.01, 0.77, 0], [0, 0, 0], 0, 0.2);

  // Plump rounded roof cap + cute luggage rack & little travel pack on top
  const roofGeo = new T.ExtrudeGeometry(roundedRectShape(2.26, 1.12, 0.24), {
    depth: 0.09, bevelEnabled: true, bevelSize: 0.055, bevelThickness: 0.055, bevelSegments: 4,
  });
  roofGeo.rotateX(Math.PI / 2);
  addBevelPart(roofGeo, ROOF, [0.22, 1.44, 0], [0, 0, 0], 0.025, 0.26);

  for (const sz of [-1, 1]) {
    toonPart(root, G.cyl8, METAL, [0.28, 1.51, sz * 0.42], [0.022, 1.55, 0.022], [0, 0, Math.PI / 2], 0.04, 0.18);
    for (const rx of [-0.35, 0.9]) {
      toonPart(root, G.cyl8, TRIM, [rx, 1.48, sz * 0.42], [0.02, 0.06, 0.02], [0, 0, 0], 0, 0.1);
    }
  }
  // Cute olive travel bag strapped on the rear roof rack
  toonPart(root, G.ico2, 0x6b945e, [0.62, 1.55, -0.08], [0.32, 0.11, 0.26], [0, 0.12, 0], 0.045, 0.22);
  toonPart(root, G.box, 0xb88456, [0.62, 1.56, -0.08], [0.06, 0.23, 0.54], [0, 0.12, 0], 0, 0.14);

  // Cozy interior floor/dashboard & two rounded tan seats (visible through the open +Z passenger window!)
  toonPart(root, G.box, CABIN, [0.15, 0.72, 0], [2.35, 0.32, 1.14], [0, 0, 0], 0, 0);
  for (const sx of [-0.28, 0.72]) {
    for (const sz of [-0.3, 0.3]) {
      toonPart(root, G.ico2, SEAT, [sx, 1.02, sz], [0.11, 0.24, 0.21], [0, 0, -0.14], 0.03, 0.16);
      toonPart(root, G.ico2, SEAT, [sx, 1.27, sz], [0.065, 0.075, 0.12], [0, 0, 0], 0.03, 0.16);
    }
  }

  // Rounded pillars & cel-shaded windows (+Z front passenger window x in [-0.95, +0.20] stays wide open!)
  toonPart(root, G.box, GLASS, [-0.99, 1.13, 0], [0.045, 0.56, 1.12], [0, 0, -0.44], 0, 0.4);
  toonPart(root, G.box, 0xa8d8ec, [-1.01, 1.16, -0.22], [0.05, 0.42, 0.12], [0, 0, -0.44], 0, 0);
  toonPart(root, G.box, GLASS, [1.44, 1.13, 0], [0.045, 0.54, 1.08], [0, 0, 0.3], 0, 0.4);

  for (const sz of [-1, 1]) {
    for (const [px, tilt, rad] of [[-0.99, -0.44, 0.048], [0.2, 0, 0.046], [1.44, 0.3, 0.052]]) {
      toonPart(root, G.cyl8, CREAM, [px, 1.13, sz * 0.59], [rad, 0.58, rad], [0, 0, tilt], 0.04, 0.22);
    }
    // Rear side window
    toonPart(root, G.box, GLASS, [0.82, 1.13, sz * 0.595], [1.14, 0.48, 0.03], [0, 0, 0], 0, 0.4);
    // Cute round ear-like wing mirrors!
    toonPart(root, G.cyl8, TRIM, [-0.82, 0.9, sz * 0.66], [0.016, 0.11, 0.016], [-sz * 0.55, 0, 0], 0, 0.1);
    toonPart(root, G.smooth, CORAL, [-0.82, 0.94, sz * 0.74], [0.068, 0.082, 0.055], [0, 0, 0], 0.06, 0.24);
    // Door handles
    toonPart(root, G.cyl8, METAL, [0.02, 0.77, sz * 0.68], [0.018, 0.11, 0.018], [0, 0, Math.PI / 2], 0, 0.15);
    toonPart(root, G.cyl8, METAL, [0.78, 0.77, sz * 0.68], [0.018, 0.11, 0.018], [0, 0, Math.PI / 2], 0, 0.15);

    // Big cute round bug-eye headlamps (-X) with bezel + glint!
    toonPart(root, G.cyl8, METAL, [-1.72, 0.61, sz * 0.45], [0.125, 0.045, 0.125], [0, 0, Math.PI / 2], 0.05, 0.2);
    toonPart(root, G.cyl8, HEADLAMP, [-1.745, 0.61, sz * 0.45], [0.098, 0.022, 0.098], [0, 0, Math.PI / 2], 0, 0);
    const hg = new T.Mesh(G.smooth, glintMat);
    hg.position.set(-1.76, 0.64, sz * 0.45 - 0.025); hg.scale.set(0.022, 0.022, 0.01); root.add(hg);

    // Rounded capsule taillamps (+X, brake-emissive)
    const tl = new T.Mesh(G.smooth, taillampMat);
    tl.position.set(1.72, 0.63, sz * 0.48);
    tl.scale.set(0.045, 0.105, 0.085);
    const tlo = new T.Mesh(G.smooth, outlineMat); tlo.scale.setScalar(1.08); tl.add(tlo);
    root.add(tl);
  }
  // Driver-side (-Z) front window is closed glass; passenger-side (+Z) stays open!
  toonPart(root, G.box, GLASS, [-0.38, 1.13, -0.595], [1.06, 0.48, 0.03], [0, 0, 0], 0, 0.4);

  // Cute smiling front grille & chubby rounded bumpers
  toonPart(root, G.cyl8, TRIM, [-1.73, 0.55, 0], [0.065, 0.52, 0.04], [Math.PI / 2, 0, 0], 0.04, 0.12);
  for (const sx of [-1.73, 1.71]) {
    toonPart(root, G.cyl8, METAL, [sx, 0.39, 0], [0.055, 1.24, 0.065], [Math.PI / 2, 0, 0], 0.045, 0.2);
  }

  // 4 chunky rounded low-poly wheels with cream retro hubcaps (radius 0.318 matches roll(worldX))
  const wheels = [];
  const torusTire = new T.TorusGeometry(0.225, 0.095, 10, 18);
  ownedGeos.push(torusTire);
  for (const x of [-1.06, 1.06]) {
    for (const sz of [-1, 1]) {
      const wheel = new T.Group();
      wheel.position.set(x, 0.32, sz * 0.62);
      root.add(wheel);
      toonPart(wheel, torusTire, TRIM, [0, 0, 0], [1, 1, 1.15], [0, 0, 0], 0.04, 0.14);
      toonPart(wheel, G.cyl8, CREAM, [0, 0, sz * 0.02], [0.175, 0.14, 0.175], [Math.PI / 2, 0, 0], 0.04, 0.2);
      toonPart(wheel, G.smooth, CORAL, [0, 0, sz * 0.095], [0.075, 0.075, 0.035], [0, 0, 0], 0, 0.2);
      // Two cross bars so wheel rolling is clearly visible
      toonPart(wheel, G.box, METAL, [0, 0, sz * 0.09], [0.26, 0.036, 0.018], [0, 0, 0], 0, 0);
      wheels.push(wheel);
    }
  }

  return {
    root,
    setBraking(active) {
      taillampMat.emissive.setHex(active ? 0xff2814 : 0x000000);
    },
    roll(worldX) {
      for (const wheel of wheels) wheel.rotation.z = -worldX / 0.318;
    },
    dispose() {
      taillampMat.dispose();
      for (const g of ownedGeos) g.dispose();
    },
  };
}
