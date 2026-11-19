import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

export const ORBIT_SECONDS = 5;
const points = [
  [3.05,1.47,4.17], [2.98,1.60,3.06], [2.56,1.73,2.12], [2.17,1.68,1.22],
  [1.82,1.62,.68], [1.29,1.60,.10], [.60,1.61,-.57], [-.19,1.64,-1.37],
];
const track = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
const smooth = THREE.MathUtils.smoothstep;

export async function loadVisitorShot() {
  const {scene} = await new GLTFLoader().loadAsync(new URL('./models/visitor-cabin.glb', import.meta.url).href);
  return new VisitorShot(scene);
}

class VisitorShot {
  constructor(root) {
    this.root = root;
    this.cabin = root.getObjectByName('Cabin');
    this.head = root.getObjectByName('HeadPivot');
    this.head.rotation.reorder('YXZ');
    this.display = root.getObjectByName('PhoneScreen');
    // Both replay cameras look out into the same painted woodland as the player.
    root.getObjectByName('DistantScenery').visible = false;
    this.target = new THREE.WebGLRenderTarget(640, 360, {minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter});
    this.display.material.map = this.target.texture;
    this.display.material.toneMapped = false;
    this.display.material.needsUpdate = true;
    this.camera = new THREE.PerspectiveCamera(43, 16/9, .018, 95);
    this.lens = new THREE.PerspectiveCamera(38, 16/9, .04, 65);
    this.gaze = new THREE.Vector3();
    this.phoneCenter = new THREE.Vector3();
    this.anchorX = 0;
  }

  render(renderer, scene, frame) {
    const progress = frame.orbitProgress ?? 1;
    const pathTime = smooth(progress, .055, .94);
    const enterCabin = smooth(pathTime, .55, 1);
    const x = frame.character?.x ?? ((frame.x ?? .27) - .5)*12;
    const z = frame.character?.z ?? 3.35;
    const anchor = this.anchorX;
    this.cabin.position.x = anchor;
    this.head.rotation.y = -.37 + .65*smooth(progress, .834, .94);
    this.gaze.set(x, .86, z);
    this.lens.position.set(anchor+.03, 1.414, .02);
    this.lens.lookAt(this.gaze);
    const {width,height} = renderer.domElement;
    const aspect = width/Math.max(1,height);

    // Render the monkey and its actual held/ground meshes, excluding the shell and its display.
    this.cabin.visible = false;
    if (frame.viewpoint === 'phone') {
      this.lens.aspect = aspect;
      this.lens.updateProjectionMatrix();
      try { renderer.render(scene, this.lens); } finally { this.cabin.visible = true; }
      return;
    }
    this.lens.aspect = 16/9;
    this.lens.updateProjectionMatrix();
    const priorTarget = renderer.getRenderTarget();
    try {
      if (pathTime > .54) {
        renderer.setRenderTarget(this.target);
        renderer.render(scene, this.lens);
      }
    } finally {
      this.cabin.visible = true;
      renderer.setRenderTarget(priorTarget);
    }
    track.getPointAt(pathTime, this.camera.position);
    this.camera.position.x += THREE.MathUtils.lerp(x, anchor, enterCabin);
    this.camera.position.z += (z-3.35)*(1-enterCabin);
    this.phoneCenter.set(anchor+.072, 1.397, -.035);
    this.gaze.lerp(this.phoneCenter, smooth(pathTime,.66,1));
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.gaze);
    renderer.render(scene, this.camera);
  }

  dispose() {
    this.root.removeFromParent();
    const geometry = new Set(), materials = new Set();
    this.root.traverse(node => {
      if (!node.isMesh) return;
      geometry.add(node.geometry);
      for (const mat of [].concat(node.material)) materials.add(mat);
    });
    for (const g of geometry) g.dispose();
    for (const mat of materials) mat.dispose();
    this.target.dispose();
  }
}
