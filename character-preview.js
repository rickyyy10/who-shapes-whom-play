import {createFood} from './food-models.mjs?v=50';

import * as T from './vendor/three.module.js';
import {InkMacaque} from './ink-macaque.js?v=50';
const canvas=document.querySelector('canvas'),renderer=new T.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor('#d6e8df');
const scene=new T.Scene();scene.add(new T.HemisphereLight(0xfff9e8,0x77816d,2));const key=new T.DirectionalLight(0xfff4dc,2);key.position.set(-3,6,4);scene.add(key);
const camera=new T.PerspectiveCamera(32,1,.1,100);camera.position.set(2.8,1.9,4);camera.lookAt(0,.9,0);
const ground=new T.Mesh(new T.CircleGeometry(2.1,80),new T.MeshBasicMaterial({color:0xdcdac9}));ground.rotation.x=-Math.PI/2;ground.position.y=-.02;scene.add(ground);
const monkey=new InkMacaque();scene.add(monkey.root);await monkey.ready;
let foodType='meat';
const foods=new Map(['fruit','peanut','meat'].map(type=>{
 const ground=createFood(type),held=createFood(type);ground.visible=held.visible=false;scene.add(ground);
 held.scale.setScalar(.72);monkey.grips.right.add(held);return [type,{ground,held}];
}));
document.querySelector('#foodType').onchange=event=>{foodType=event.target.value;};
let kind='idle',playing=true,elapsed=0,last=performance.now();const seek=document.querySelector('#seek'),status=document.querySelector('#status');
for(const b of document.querySelectorAll('[data-kind]'))b.onclick=()=>{kind=b.dataset.kind;elapsed=0;playing=true;document.querySelector('#play').textContent='暂停';for(const x of document.querySelectorAll('[data-kind]'))x.setAttribute('aria-pressed',String(x===b));};
document.querySelector('#play').onclick=()=>{playing=!playing;document.querySelector('#play').textContent=playing?'暂停':'播放';};seek.oninput=()=>{playing=false;elapsed=Number(seek.value)/1000*3;document.querySelector('#play').textContent='播放';};
for(const [id,p] of [['front',[0,1.6,4]],['side',[4,1.6,0]],['three',[2.8,1.9,4]]])document.querySelector('#'+id).onclick=()=>{camera.position.set(...p);camera.lookAt(0,.9,0);};
document.querySelector('#face').onclick=()=>{camera.position.set(0,1.4,2.4);camera.lookAt(0,1.14,.4);};
function draw(now){const dt=Math.min(.06,(now-last)/1000);last=now;if(playing)elapsed=(elapsed+dt)%3;const p=elapsed/3;
 const frame={};
 for(const food of foods.values())food.ground.visible=food.held.visible=false;
 const {ground:fruit,held}=foods.get(foodType);
 const c={x:0,z:0,yaw:0,phase:p*Math.PI*4,speed:kind==='walk'?1.5:0,stand:0,time:elapsed};
 const picking=kind==='left'||kind==='right',side=kind==='left'||kind==='sniff-left'?'left':'right';
 fruit.position.set(.15,.2,.68);fruit.visible=picking&&p<.62/1.15;held.visible=false;
 if(picking){c.action={kind:'pick',hand:side,target:{x:.15,z:.68},progress:p,approaching:false};if(p>=.62/1.15)frame.heldFood={type:foodType,hand:side};}
 if(kind==='eat'){c.action={kind:'eat',hand:'right',progress:p};if(p<.72/1.15)frame.heldFood={type:foodType,hand:'right'};}
 if(kind==='hold')frame.heldFood={type:foodType,hand:'right'};
 if(kind==='sniff'||kind==='sniff-left') {
   frame.heldFood={type:foodType,hand:side};
   if(elapsed>=.4&&elapsed<=1.9)c.action={kind:'sniff',hand:side,progress:(elapsed-.4)/1.5};
 }
 if(kind==='drop'){c.action={kind:'drop',hand:'right',progress:p};if(p<.46/.8)frame.heldFood={type:foodType,hand:'right'};}
 if(kind==='fingers')frame.hands={left:{fingers:{}},right:{fingers:{}}};
 if(kind==='fingers')for(const h of Object.values(frame.hands))for(const n of ['thumb','index','middle','ring','pinky'])h.fingers[n]=[1,1,1].map(v=>v*(.5-.5*Math.cos(p*Math.PI*2)));
 monkey.pose(c,frame);
 if(frame.heldFood){monkey.grips[frame.heldFood.hand].add(held);held.visible=true;}
 const w=canvas.clientWidth,h=canvas.clientHeight;if(canvas.width!==Math.round(w*renderer.getPixelRatio())||canvas.height!==Math.round(h*renderer.getPixelRatio())){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
 renderer.render(scene,camera);seek.value=String(Math.round(p*1000));
 const hand=monkey.handPosition(side),error=picking?hand.distanceTo(new T.Vector3(.15,.2,.68)):null;
 status.textContent=JSON.stringify({loaded:monkey.loaded,bones:Object.keys(monkey.bones).length,kind,foodType,progress:+p.toFixed(3),actionProgress:c.action?.progress,handError:error?.toFixed(3),hand:hand?.toArray().map(v=>+v.toFixed(3))},null,2);canvas.dataset.loaded=String(monkey.loaded);requestAnimationFrame(draw);}
requestAnimationFrame(draw);
