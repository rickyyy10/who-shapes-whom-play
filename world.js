import {createCarBody} from './touring-car.js';
import {woodland, enableWoodlandShadows} from './woodland.js';
import {createFood} from './food-models.mjs?v=30';
import {InkMacaque} from './ink-macaque.js?v=28';
import * as THREE from './vendor/three.module.js';
import {neutralMotion,keyboardMotion} from './motion.mjs?v=8';
import {frameScene} from './framing.mjs?v=11';

const INK = 0x263c37;
const COLORS = { fur: 0x9e7856, pale: 0xd6b38d, face: 0xe5a18c, green: 0x65886d, mint: 0xb8ceab, paper: 0xf5edda };
const sphere = new THREE.SphereGeometry(1, 18, 12);
const ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
const materials = new Map();
function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshToonMaterial({ color }));
  return materials.get(color);
}
function shape(parent, geometry, color, position, scale = [1, 1, 1], outline = true) {
  const mesh = new THREE.Mesh(geometry, material(color));
  mesh.position.set(...position); mesh.scale.set(...scale);
  if (outline) {
    const border = new THREE.Mesh(geometry, ink);
    border.scale.setScalar(1.045); mesh.add(border);
  }
  parent.add(mesh); return mesh;
}
function ball(parent, color, position, scale) { return shape(parent, sphere, color, position, scale); }
function box(parent, color, position, scale, outline = true) { return shape(parent, new THREE.BoxGeometry(1, 1, 1), color, position, scale, outline); }
function tube(parent, points, radius, color) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return shape(parent, new THREE.TubeGeometry(curve, 20, radius, 7, false), color, [0, 0, 0]);
}
function createMonkey() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  ball(body, COLORS.fur, [0, .75, 0], [.43, .57, .36]);
  ball(body, COLORS.pale, [0, .75, -.29], [.31, .4, .11]);
  const head = new THREE.Group(); head.position.set(0, 1.37, -.1); body.add(head);
  ball(head, COLORS.fur, [0, 0, 0], [.37, .36, .32]);
  ball(head, COLORS.face, [0, -.025, -.265], [.275, .26, .105]);
  ball(head, COLORS.face, [-.37, .015, -.015], [.11, .14, .07]);
  ball(head, COLORS.face, [.37, .015, -.015], [.11, .14, .07]);
  ball(head, COLORS.pale, [0, -.16, -.33], [.16, .12, .085]);
  for (const x of [-.105, .105]) {
    ball(head, 0xfff9eb, [x, .035, -.355], [.055, .067, .025]);
    ball(head, INK, [x, .025, -.378], [.026, .037, .013]);
  }
  ball(head, 0x875b4c, [0, -.1, -.405], [.05, .032, .02]);
  tube(head, [[-.06, -.21, -.397], [0, -.222, -.409], [.06, -.21, -.397]], .009, INK);
  tube(head, [[-.12, .29, -.02], [0, .39, -.03], [.09, .29, -.02]], .043, COLORS.fur);
  const elbows = [], hands = [], fingers=[];
  const arms = [-1, 1].map(side => {
    const arm = new THREE.Group(); arm.position.set(side * .35, 1.04, 0); body.add(arm);
    shape(arm, new THREE.CapsuleGeometry(.095, .2, 4, 10), COLORS.fur, [0, -.17, 0]);
    const elbow = new THREE.Group(); elbow.position.y = -.35; arm.add(elbow);
    ball(elbow, COLORS.fur, [0, 0, 0], [.10, .10, .10]);
    shape(elbow, new THREE.CapsuleGeometry(.078, .22, 4, 10), COLORS.fur, [0, -.17, 0]);
    const hand = new THREE.Group();hand.position.y=-.4;elbow.add(hand);
    ball(hand,COLORS.face,[0,0,0],[.1,.105,.07]);
    const handFingers={};
    for(const [i,name] of ['thumb','index','middle','ring','pinky'].entries()) {
      const base=new THREE.Group();hand.add(base);
      base.position.set(i===0?side*.105:side*(.08-(i-1)*.05),i===0?-.015:-.08,0);
      base.rotation.z=i===0?side*.8:side*(.06-(i-1)*.04);
      const joints=[];let parent=base;
      for(const [j,length] of [i===0?.06:.065,.047,.035].entries()) {
        const joint=new THREE.Group();parent.add(joint);
        if(j>0)joint.position.y=-[i===0?.06:.065,.047][j-1];
        shape(joint,new THREE.CapsuleGeometry(i===0?.024:.019,length-.025,3,6),COLORS.face,[0,-length/2,0]);
        joints.push(joint);parent=joint;
      }
      handFingers[name]=joints;
    }
    fingers.push(handFingers);
    elbows.push(elbow); hands.push(hand); return arm;
  });
  for (const side of [-1, 1]) {
    ball(body, COLORS.fur, [side * .28, .3, .03], [.23, .28, .26]);
    ball(body, COLORS.face, [side * .25, .09, -.27], [.14, .09, .24]);
  }
  const tail=new THREE.Group();tail.position.set(0,.35,.26);body.add(tail);
  tube(tail,[[0,0,0],[.18,-.11,.26],[.54,-.17,.46],[.82,-.11,.41]],.065,COLORS.fur);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.62, 32), new THREE.MeshBasicMaterial({ color: 0x728f70, transparent: true, opacity: .26, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .014; root.add(shadow);
  root.name='MacaqueRoot';body.name='Spine';head.name='Head';tail.name='Tail';
  arms.forEach((joint,i)=>{const side=i===0?'Left':'Right';joint.name=side+'UpperArm';elbows[i].name=side+'ForeArm';hands[i].name=side+'Hand';});
  return { root, body, head, arms, elbows, hands,fingers,tail };
}

function createCar() {
  const root = new THREE.Group();
  const body = createCarBody(); root.add(body.root);
  const head = ball(root, 0xe3b995, [-.38, 1.15, .76], [.18, .2, .12]);
  ball(root, 0x293e38, [-.38, 1.28, .76], [.19, .095, .13]);
  const hand = ball(root, 0xe3b995, [-.44, .94, .96], [.12, .1, .12]);
  const food = ball(root, 0xeaa452, [-.43, .99, 1.12], [.10, .13, .10]);
  const phone = box(root, 0x394e47, [-.64, 1.25, 1.18], [.22, .36, .07]);
  box(phone,0xadc4b3,[0,0,.53],[.76,.78,.08],false);
  ball(phone,0xb85042,[-.2,.25,.61],[.09,.055,.04]);
  return { root, body, head, hand, food, phone };
}

export class ComicWorld {
  constructor(canvas, replay = false) {
    this.canvas = canvas; this.replay = replay;
    this.recoveryAttempts=0;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0xc5bda6);
    enableWoodlandShadows(this.renderer);
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0xb3af98, 16, 44);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.05));
    const light = new THREE.DirectionalLight(0xfff7df, 1.7); light.position.set(-6, 12, 8); this.scene.add(light);
    this.camera = replay ? new THREE.PerspectiveCamera(53, 1, .08, 100) : new THREE.OrthographicCamera(-9, 9, 6, -6, .1, 100);
    this.releaseWoodland = woodland(this.scene, replay, light);
    this.monkey = createMonkey(); this.monkey.root.position.set(-2, 0, 3.15); this.scene.add(this.monkey.root);
    this.car = createCar(); this.scene.add(this.car.root); this.car.root.visible = false;
    this.foodMeshes=new Map();
    this.heldFoods=new Map(['left','right'].flatMap((side,index)=>['fruit','peanut','meat'].map(type=>{
      const food=createFood(type);food.position.set(0,-.12,-.09);food.visible=false;
      this.monkey.hands[index].add(food);return [`${side}:${type}`,food];
    })));
    this.inkMonkey=new InkMacaque();this.scene.add(this.inkMonkey.root);
    this.characterReady=this.inkMonkey.ready.then(()=>{
      if(this.disposed)return;
      this.monkey.root.visible=false;
      for(const [key,food] of this.heldFoods){
        const side=key.split(':')[0];this.inkMonkey.grips[side].add(food);
        food.position.set(0,0,0);food.scale.setScalar(.72);
      }
      this.canvas.dataset.character='ink-ready';
      if(this.lastFrame)this.render({...this.lastFrame,snap:true},this.lastTime);
    }).catch(error=>{this.canvas.dataset.character='load-failed';console.error('Ink macaque model failed to load',error);});
    if(!this.replay)frameScene(this.camera,16/10);
    this.resize();
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas);
    this.watchContext();
  }
  watchContext() {
    this.onContextLost=event=>{
      if(this.disposed)return;
      event.preventDefault();
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer=setTimeout(()=>this.recoverContext(),200);
    };
    this.canvas.addEventListener('webglcontextlost',this.onContextLost);
  }
  recoverContext() {
    if(this.disposed||!this.renderer.getContext().isContextLost())return;
    if(this.recoveryAttempts++>=2) {
      const error=document.querySelector('#sceneError');
      error.hidden=false;error.textContent='绘图资源不可用，请重新加载页面。';return;
    }
    const previous=this.canvas;
    const canvas=previous.cloneNode(false);
    previous.removeEventListener('webglcontextlost',this.onContextLost);
    this.observer.unobserve(previous);previous.replaceWith(canvas);
    this.renderer.dispose();this.canvas=canvas;
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'default'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));this.renderer.setClearColor(0xc5bda6);
    enableWoodlandShadows(this.renderer);
    this.observer.observe(canvas);this.watchContext();this.resize();
    if(this.lastFrame)this.render({...this.lastFrame,snap:true},this.lastTime);
  }
  resize() {
    if (this.disposed) return;
    const { width, height } = this.canvas.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    this.renderer.setSize(width, height, false);
    if (this.replay) this.camera.aspect = width / height;
    else {
      frameScene(this.camera,width/height);
    }
    this.camera.updateProjectionMatrix();
    if (this.lastFrame) {
      if (this.visitorShot) this.visitorShot.render(this.renderer,this.scene,this.lastFrame);
      else this.renderer.render(this.scene,this.camera);
    }
  }
  render(frame, time = 0) {
    if (this.disposed) return;
    if (!Number.isFinite(time)) time = Number.isFinite(this.lastTime) ? this.lastTime : 0;
    this.lastFrame = frame;
    const lastTime = Number.isFinite(this.lastTime) ? this.lastTime : time - 16;
    const blend = frame.snap ? 1 : 1 - Math.exp(-Math.min(.08, Math.max(0, (time - lastTime) / 1000)) * 18);
    this.lastTime = time;
    const playerX = Number.isFinite(frame.x) ? frame.x : .27;
    const x = frame.character?.x ?? (playerX - .5) * 12;
    const motion=frame.motion||neutralMotion();
    const approaching = !!frame.approach;
    const distance=Number.isFinite(frame.roadDistance)?Math.max(-1,Math.min(1,frame.roadDistance)):frame.retreat?-1:approaching?1:0;
    const targetZ=3.35-distance*(distance>0?1.1:.95);
    if(this.inkMonkey.loaded){this.inkMonkey.pose(frame.character,frame);}
    else {
    this.monkey.root.position.x = x;
    this.monkey.root.position.z += (targetZ - this.monkey.root.position.z) * (frame.snap?1:blend);
    const crouch=frame.crouch?Math.max(.65,motion.crouch):motion.crouch;
    this.monkey.body.scale.y += ((1-crouch*.28) - this.monkey.body.scale.y) * (frame.snap?1:blend);
    this.monkey.body.position.y = frame.still ? 0 : Math.sin(time * .003) * .018;
    const ease=frame.snap?1:blend;
    for(const [axis,value] of [['x',motion.leanPitch],['y',motion.bodyYaw],['z',motion.leanRoll]])this.monkey.body.rotation[axis]+=(value-this.monkey.body.rotation[axis])*ease;
    for(const [axis,value] of [['x',motion.headPitch+crouch*.15],['y',motion.headYaw],['z',motion.headRoll]])this.monkey.head.rotation[axis]+=(value-this.monkey.head.rotation[axis])*ease;
    this.monkey.tail.rotation.y+=(motion.leanRoll*.7+motion.bodyYaw*.3-this.monkey.tail.rotation.y)*ease;
    this.monkey.tail.rotation.x+=(-crouch*.25-this.monkey.tail.rotation.x)*ease;
    const armPoses = [frame.leftArm ?? (frame.reach ? 'reach' : 'rest'), frame.rightArm ?? (frame.reach ? 'reach' : 'rest')];
    const down=new THREE.Vector3(0,-1,0);
    const bodyInverse=this.monkey.body.quaternion.clone().invert();
    armPoses.forEach((pose, index) => {
      const name=index===0?'left':'right';
      const joint=frame.motion?.[name]||keyboardMotion(new Set(pose==='raise'?[name+'Raise']:pose==='reach'?[name+'Reach']:pose==='move'?[name+'Bend']:[]))[name];
      const arm=this.monkey.arms[index],elbow=this.monkey.elbows[index],hand=this.monkey.hands[index];
      const upper=new THREE.Vector3(...joint.upper).applyQuaternion(bodyInverse).normalize();
      const upperTarget=new THREE.Quaternion().setFromUnitVectors(down,upper);
      arm.quaternion.slerp(upperTarget,ease);
      const upperInverse=upperTarget.clone().invert();
      const fore=new THREE.Vector3(...joint.fore).applyQuaternion(bodyInverse).applyQuaternion(upperInverse).normalize();
      const foreTarget=new THREE.Quaternion().setFromUnitVectors(down,fore);
      elbow.quaternion.slerp(foreTarget,ease);
      const palm=new THREE.Vector3(...joint.palm).applyQuaternion(bodyInverse).applyQuaternion(upperInverse).applyQuaternion(foreTarget.clone().invert()).normalize();
      hand.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(down,palm),ease);
      for(const [finger,joints] of Object.entries(this.monkey.fingers[index]))joints.forEach((joint,j)=>{
        const angle=frame.hands?.[name]?.fingers[finger]?.[j]??.12;
        joint.rotation.x+=(angle-joint.rotation.x)*ease;
      });
    });
    }
    this.car.root.visible = !!frame.car;
    if (frame.car) {
      this.car.root.position.set((frame.car.x - .5) * 12, 0, -.1);
      this.car.body.roll(this.car.root.position.x);
      this.car.head.rotation.y = frame.car.attention ? .15 : -1.0;
      this.car.food.visible = !!frame.car.hasFood && frame.car.response !== '投喂';
      this.car.phone.visible = frame.car.filming ?? (frame.car.response === '拍摄');
      this.car.hand.position.set(this.car.phone.visible?-.64:-.44,this.car.phone.visible?1.08:.94,this.car.phone.visible?1.16:.96);
      this.car.hand.visible = frame.car.attention || !!frame.car.response;
    }
    for(const {root} of this.foodMeshes.values())root.visible=false;
    for(const item of frame.foods??[]) {
      if(!this.foodMeshes.has(item.id)) {
        const root=new THREE.Group(),food=createFood(item.type);root.add(food);
        const ring=new THREE.Mesh(new THREE.RingGeometry(.4,.49,40),new THREE.MeshBasicMaterial({color:0xffefaa,side:THREE.DoubleSide,depthTest:false,depthWrite:false}));
        ring.renderOrder=3;
        ring.rotation.x=-Math.PI/2;ring.position.y=-.17;root.add(ring);this.scene.add(root);
        this.foodMeshes.set(item.id,{root,ring});
      }
      const {root,ring}=this.foodMeshes.get(item.id),t=item.flight??1;
      root.visible=true;ring.visible=!this.visitorShot&&frame.nearFoodID===item.id&&t>=1&&!frame.heldFood;
      ring.scale.setScalar(1+(frame.foodProgress??0)*.22);
      ring.material.color.setHex(frame.foodProgress>0?0xe6ab42:0xffefaa);
      root.position.set(((item.fromX??item.x)*(1-t)+item.x*t-.5)*12,
        (item.fromY??.95)*(1-t)+.2*t+Math.sin(Math.PI*t)*(item.fromY!=null?.16:.8),(item.fromZ??1.02)*(1-t)+item.z*t);
      root.rotation.y=item.id*.8;
    }
    for(const [key,food] of this.heldFoods)food.visible=key===`${frame.heldFood?.hand??'right'}:${frame.heldFood?.type}`;
    if (this.visitorShot) {
      this.car.root.visible=false;
      this.visitorShot.render(this.renderer,this.scene,frame);
      return;
    }
    if (this.replay) {
      const progress = Math.min(1, Math.max(0, frame.viewProgress ?? .5));
      const phone = frame.viewpoint === 'phone';
      const offset = phone ? 2.1 - progress * 4.2 : frame.continuousReplay ? 4.2 - progress * 8.4 : frame.car ? Math.min(9, Math.max(-6.5, (frame.car.x - (frame.x ?? .27)) * 12)) : 9;
      this.camera.position.set(x + offset, phone ? 1.75 : 1.9, phone ? -.7 : -1.3);
      this.camera.lookAt(x, .95, frame.character?.z??this.monkey.root.position.z);
      this.car.root.visible = false;
    }
    this.renderer.render(this.scene, this.camera);
  }
  handWorldPosition(side){
    return this.inkMonkey.handPosition(side)??this.monkey.hands[side==='left'?0:1].getWorldPosition(new THREE.Vector3());
  }
  foodScreenPosition(id) {
    const mesh=this.foodMeshes.get(id);
    if(!mesh?.root.visible)return null;
    const p=mesh.root.position.clone();p.y+=.5;p.project(this.camera);
    return {x:(p.x+1)/2,y:(1-p.y)/2};
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.recoveryTimer);this.canvas.removeEventListener('webglcontextlost',this.onContextLost);
    this.visitorShot?.dispose();
    this.releaseWoodland();
    this.car.body.dispose();
    this.inkMonkey.dispose();this.observer.disconnect();this.renderer.dispose();this.renderer.forceContextLoss();
  }
}
