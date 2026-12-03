import {nearestPerch,perchNames,ClimbControls,stepClimb,landingSpot,jumpIfOffSurface,stepJumpDown} from './climbing.mjs?v=67';
import {MacPadMotor} from './mac-pad-motor.mjs';
import {PadInput,PadRumble,padTravelTarget,rumbleMotor} from './gamepad.mjs?v=75';
import {leanAxis,roadX,worldX,onMap,ROAD_HALF_WIDTH} from './terrain.mjs';
import {KeyboardControls,keyboardTravelTarget} from './keyboard-navigation.mjs?v=79';
import {outsideParkedCar,recoilTarget} from './road-traffic.mjs?v=58';
import {resolveMonkeyCollisions,resolveWalkerCollisions} from './world-colliders.mjs?v=62';
import {WalkingVisitor} from './walking-visitor.mjs?v=84';
import { ComicWorld } from './world.js?v=84';
import { ACTION_LABELS, ENERGY, energyAfter, energyWithFood, redIntensity, poseFromKeys, actionOf } from './mechanics.mjs?v=54';
import { ContinuousRecording } from './recording.mjs?v=84';
import {PoseMotion,reliablePoint,classifyArm,median,motionDifference} from './motion.mjs?v=54';
import {headFeatures,headReference,HeadDistance} from './head-control.mjs?v=9';
import {createPoseTracker} from './pose-tracking.mjs?v=53';
import {CameraNavigation,FRAME_TIMEOUT_MS,pairedPalmCommand,navigationTarget} from './camera-navigation.mjs?v=76';
import {FoodInventory, FOODS, itemName, isVisitorItem, shouldVibrate, MEAT_PENALTY, healthAfterMeat} from './food.mjs?v=80';
import {VehicleEncounter,VEHICLE_RULES,encounterDue} from './vehicle-encounter.mjs?v=84';
import {VehicleFoodPlan} from './vehicle-food-plan.mjs?v=33';
import {matchHands,HAND_EDGES,FINGERS} from './hand-motion.mjs?v=52';
import {HandFoodGesture,mouthPosition,nosePosition} from './hand-gestures.mjs?v=80';
import {WatchFeedback} from './watch-feedback.mjs?v=30';
import {WatchPreflight} from './watch-preflight.mjs?v=20';
import {CharacterMotion} from './character-motion.mjs?v=78';
import {encountersComplete,ReplayTransition} from './replay-transition.mjs?v=45';
import {ORBIT_SECONDS,loadVisitorShot} from './visitor-shot.js?v=62';
import {VISITOR_LINES,visitorClipTimeline,ReplayVoice} from './replay-voice.mjs?v=74';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const ui = {
  canvas:$('#sceneCanvas'), video:$('#cameraVideo'), entry:$('#entryScreen'), startStatus:$('#startStatus'),
  cameraStart:$('#cameraStartButton'), keyboardStart:$('#keyboardStartButton'), trackingChip:$('#trackingChip'), navigationStatus:$('#navigationStatus'),
  phaseLabel:$('#phaseLabel'), roundValue:$('#roundValue'), caption:$('#sceneCaption'), observationText:$('#observationText'),
  eventLog:$('#eventLog'), eventCount:$('#eventCount'), manualControls:$('#manualControls'),
  replayPanel:$('#replayPanel'), replayCanvas:$('#replayCanvas'), replayTitle:$('#replayTitle'),
};
const world = new ComicWorld(ui.canvas);
let replayWorld = null;
const poseCanvas = $('#poseOverlay');
const poseContext = poseCanvas.getContext('2d');
const conditionHint = $('#conditionHint');
const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const keyboardTest = new URLSearchParams(location.search).get('mode') === 'keyboard-test';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const restingPose=()=>({leftArm:'rest',rightArm:'rest',crouch:false,retreat:false});
let lastAnimationAt=performance.now();
let lastRuntimeError='';
const state = {
  mode:'idle',inputMode:null,round:0,impactUntil:0,roadReplayAt:Infinity,
  signals:{still:false,approach:false,reach:false},pose:restingPose(),keys:new KeyboardControls(),recentFrames:[],
  lastFrameSampleAt:0,encounters:[],eventSerial:0,car:null,nextEncounterAt:Infinity,lastTick:performance.now(),
  poseLandmarker:null,mediaStream:null,lastVideoTime:-1,lastInferenceAt:0,inferenceBusy:false,
  baselineShoulder:null,calibrationSamples:[],lastBodyCenter:null,lastMovementAt:0,lastPoseAt:0,
  centerSamples:[],baselineCenterX:.5,health:100,lastInteractionAt:0,foodSerial:0,
  verticalSamples:[],noseSamples:[],baselineCenterY:.4,baselineNose:-.6,motionTracker:new PoseMotion(),inferencePeriod:45,
  cameraOriginMotion:null,cameraMotionChanged:false,
  headSamples:[],headReference:null,headDistance:new HeadDistance(),
  navigation:new CameraNavigation(),navigationPoseValid:false,
  freeCarCount:0,recording:null,replayElapsed:0,replayPlaying:true,replayFinished:false,replayView:'car',lineIndex:-1,voiceEnabled:true,replaySnap:false,
  orbitStartedAt:null,replayClip:null,replayTransition:null,replayPreparing:false,replayReady:false,replayLoadFailed:false,
  food:new FoodInventory(),foodPlan:new VehicleFoodPlan(),foodGesture:new HandFoodGesture(),nearbyItem:null,
  walker:null,walkerCount:0,nextWalkerAt:Infinity,captionUntil:0,foodWarningUntil:0,
  handWorker:null,handReady:false,handBusy:false,lastHandRequestAt:0,handFrameTime:-1,hands:{},handOrigin:{},handMotionChanged:false,
  poseLandmarks:null,character:new CharacterMotion(),
};
const padInput=new PadInput(),padRumble=new PadRumble();
const macMotor=location.origin==='http://127.0.0.1:8793'?new MacPadMotor():null;
let padSetup=false,padFrame=null,watchAvailable=false,watchRequested=false;
let padClimbing=false;
let leftWaveUntil=0,rightWaveUntil=0;
let watchFeedback=null, watchCheck=null;
let startupReady=false,startPending=false,startNotice='';
const visitorAudioURLs=[];
const visitorVoice=new ReplayVoice(VISITOR_LINES.map((line,index)=>{
  const audio=document.createElement('audio');audio.preload='auto';audio.dataset.source=line.src;
  audio.hidden=true;audio.dataset.visitorLine=String(index+1);ui.replayPanel.append(audio);
  // The local bridge serves whole files, without HTTP byte ranges. A fully
  // buffered Blob lets WebKit seek and resume without resetting MP3s to zero.
  fetch(line.src).then(response=>{if(!response.ok)throw new Error('Voice asset unavailable');return response.blob();})
    .then(blob=>{const url=URL.createObjectURL(blob);visitorAudioURLs.push(url);audio.src=url;audio.load();})
    .catch(()=>{audio.src=line.src;});
  return audio;
}),renderVoiceToggle);
function renderVoiceToggle() {
  $('#voiceToggle').setAttribute('aria-pressed',String(state.voiceEnabled));
  $('#voiceToggle').textContent=!state.voiceEnabled?'游客声音：关':visitorVoice.blocked?'游客声音：点击重试':'游客声音：开';
}
function showSetupStep(current) {
  const step = document.getElementById(current);
  $('#optionalWatch').hidden=current!=='inputStep'||!watchAvailable||watchRequested;
  if (!step.hidden) return;
  for (const panel of [$('#watchPreflight'), $('#inputStep'), $('#gamepadStep'), $('#calibrationStep')]) panel.hidden = panel !== step;
  step.querySelector('h2').focus({preventScroll:true});
}
function renderPairing(view) {
  for (const [id,label,done] of [
    ['watchCheckDevice',view.device,view.connected],
    ['watchCheckRuntime',view.runtime,view.ready],
    ['watchCheckPulse',view.pulse,view.passed],
  ]) {
    const el=document.getElementById(id);
    if(el.textContent!==label)el.textContent=label;
    el.closest('li').dataset.done=String(done);
  }
  if($('#watchCheckDetail').textContent!==view.detail)$('#watchCheckDetail').textContent=view.detail;
  $('#watchTestButton').disabled=view.testDisabled||startPending;
  $('#watchTestButton').textContent=view.confirmVisible?'没有震动，重新测试':'发送测试震动';
  const confirm=$('#watchConfirmButton');
  const receiptArrived=confirm.hidden&&view.confirmVisible;
  confirm.hidden=!view.confirmVisible;
  if(receiptArrived&&document.activeElement===$('#watchTestButton'))confirm.focus({preventScroll:true});
}
function renderSetup(view=watchCheck?.view) {
  if(view)renderPairing(view);
  const readyToPlay=!watchRequested||view?.passed;
  ui.cameraStart.disabled=ui.keyboardStart.disabled=!startupReady||startPending||!readyToPlay;
  if(state.mode==='calibrating'&&!readyToPlay) {
    stopCamera();
    state.mode='idle';startPending=false;
  }
  if(state.mode==='idle'&&!startPending&&startupReady) {
    showSetupStep(padSetup?'gamepadStep':readyToPlay?'inputStep':'watchPreflight');
    ui.phaseLabel.textContent=readyToPlay?'准备进入':'连接手表';
    if(!readyToPlay)startNotice='';
    if(ui.startStatus.textContent!==startNotice)ui.startStatus.textContent=startNotice;
  }
}
function chooseWatch() {
  watchRequested=true;
  watchCheck??=new WatchPreflight({onChange:renderSetup});
  renderSetup();watchCheck.start();
}
function skipWatch() {
  watchRequested=false;watchCheck?.stop();watchCheck?.invalidate();renderSetup();
}
function openPadSetup() {
  padSetup=true;
  $('#wiredPadLink').hidden=!!macMotor||!['localhost','127.0.0.1'].includes(location.hostname);
  skipWatch();
  $('#padTestStatus').textContent='';
  pollPad(performance.now(),0);
}
function closePadSetup() {
  padSetup=false;releasePad();renderSetup();
}
export function enableStartup({watchBridge,gamepadSetup}) {
  watchAvailable=watchBridge;
  $('#watchStatus').hidden=true;
  startupReady=true;
  if(keyboardTest) {
    $('#finishObservation').textContent='结束观察并回看 · Enter';
    const primeVoice=()=>{
      window.removeEventListener('keydown',primeVoice);
      window.removeEventListener('pointerdown',primeVoice);
      visitorVoice.prime();
    };
    window.addEventListener('keydown',primeVoice);
    window.addEventListener('pointerdown',primeVoice);
    startExperience('keyboard');
    return;
  }
  if(gamepadSetup)openPadSetup();else renderSetup();
}
async function requestStart(inputMode) {
  if(startPending||state.mode!=='idle')return;
  visitorVoice.prime();
  startPending=true;startNotice='';renderSetup();
  if(inputMode==='gamepad'&&!padInput.pad){startPending=false;renderSetup();return;}
  if(watchRequested&&!await watchCheck.verify()) {startPending=false;renderSetup();return;}
  if(inputMode==='camera')await startCameraExperience();
  else startExperience(inputMode);
}
const signalMeta = {
  still:{label:'停留',element:$('#signalStill')},approach:{label:'靠近',element:$('#signalApproach')},
  reach:{label:'手臂动作',element:$('#signalReach')},
};
function setSignal(name,active) { state.signals[name]=active;signalMeta[name].element.classList.toggle('active',active); }
function nowImpact(){return clamp((state.impactUntil-performance.now())/850,0,1);}
function bodyFrame() {
  const hands=Object.fromEntries(Object.entries(state.hands).filter(([,h])=>performance.now()-h.seen<300)
    .map(([side,h])=>[side,{fingers:h.fingers}]));
  return {x:state.character.x/12+.5,character:state.character.snapshot(),...state.signals,...state.pose,hands,handMotion:state.handMotionChanged,health:state.health,impact:nowImpact(),captureReady:!!state.character.climbMove||!!state.character.jump||!!state.character.action||state.inputMode!=='camera'||state.cameraMotionChanged||state.handMotionChanged};
}
function greetingHand() {
  if(state.mode!=='monkey'||state.character.action)return null;
  return ['left','right'].find(side=>state.food.held?.hand!==side &&
    ['raise','reach'].includes(state.pose[side+'Arm']))??null;
}
function sceneFrame(now=performance.now()) {
  const frame=bodyFrame();
  if(state.car)frame.car=state.car.snapshot();
  if(state.walker)frame.walker=state.walker.snapshot();
  if(frame.walker||frame.car)frame.greetingHand=greetingHand();
  return {...frame,...state.food.snapshot(now),nearFoodID:state.nearbyItem?.id,foodProgress:state.foodGesture.progress};
}
function foodTarget(now) {
  return state.food.held?null:state.food.nearest(state.character.x/12+.5,state.character.z,now,{
    treeIndex:state.character.perch?.index,camera:state.inputMode==='camera',preferredId:state.nearbyItem?.id,locked:state.foodGesture.progress>0,
  });
}
function pickupTarget(now) {
  if(state.food.held||state.character.action||state.character.jump||state.character.climbMove)return null;
  if(state.character.perch)return state.character.perch.kind==='tree'?foodTarget(now):null;
  const x=state.character.x/12+.5,z=state.character.z;
  const ground=foodTarget(now);
  const visitorItem=state.walker?.grabTarget(x,z);
  if(visitorItem && !state.walker.preferredGrabType && ground?.visitorID===state.walker.id && FOODS[ground.type]) {
    const distance=item=>Math.hypot((item.x-x)*12,item.z-z);
    if(distance(ground)<distance(visitorItem))return ground;
  }
  return visitorItem??ground;
}
function switchGrabTarget(now=performance.now()) {
  if(state.mode!=='monkey'||now<state.impactUntil||!pickupTarget(now))return;
  const visitor=state.walker;
  const current=visitor?.grabTarget(roadX(state.character.x),state.character.z);
  if(!current)return;
  visitor.preferredGrabType=visitor.nextGrabType(current.type);
  state.foodGesture.cancel();
  markInteraction(now);
}
function startFoodAction(kind,item,hand,now) {
  if(state.character.climbMove)return false;
  if(state.mode!=='monkey'||state.character.action||now<state.impactUntil)return false;
  if(!state.character.begin(kind,item,hand,now))return false;
  if(item.treeIndex==null && state.character.action?.destination && (kind==='pick'||kind==='grab')) {
    const safe=resolveMonkeyCollisions(state.character,state.character.action.destination,state.character.yaw,
      {car:state.car,walker:kind==='grab'?null:state.walker});
    state.character.action.destination.x=safe.x;
    state.character.action.destination.z=safe.z;
  }
  markInteraction(now);state.foodGesture.cancel();return true;
}
function pickupFood(now=performance.now(),hand='right') {
  if(state.mode!=='monkey'||state.character.action)return;
  if(state.food.held||now<state.impactUntil)return;
  const target=pickupTarget(now);
  if(target?.onVisitor) {
    const grab=state.walker.beginGrab(state.character.x/12+.5,state.character.z,target.type);
    startFoodAction('grab',grab,hand,now);
    return;
  }
  if(target)startFoodAction('pick',target,hand,now);
}
function eatFood(now=performance.now()) {
  const held=state.food.held;if(FOODS[held?.type])startFoodAction('eat',held,held.hand,now);
}
function sniffFood(now=performance.now()) {
  const held=state.food.held;if(FOODS[held?.type])startFoodAction('sniff',held,held.hand,now);
}
function dropFood(now=performance.now()) {
  const held=state.food.held;if(held)startFoodAction('drop',held,held.hand,now);
}
function navigationAvailable(now) {
  return state.mode==='monkey'&&!document.hidden&&state.handReady&&state.navigationPoseValid
    &&now-state.lastPoseAt<=FRAME_TIMEOUT_MS&&!state.character.action&&now>=state.impactUntil;
}
const navigationLabels={forward:'前进',left:'左转',right:'右转'};
function navigationStatus(nav,now) {
  if(!state.handReady)return '移动暂停 · 手指识别不可用';
  if(!state.navigationPoseValid||now-state.lastPoseAt>FRAME_TIMEOUT_MS)return '已停步 · 请露出双肩';
  if(state.character.action)return '物品互动中';
  if(state.character.jump)return '跳下中';
  if(state.character.climbMove)return now<nav.climbUntil?'攀爬中':'悬停 · 双掌上下摆动继续爬';
  if(now<nav.climbUntil)return state.character.perch?'已到顶':'请靠近树、护栏或停稳的车';
  if(nav.command)return navigationLabels[nav.command]+'中';
  if(nav.candidate)return '确认'+navigationLabels[nav.candidate]+'…';
  if(state.foodGesture.action)return '物品互动中';
  return '停步';
}
function cameraTravel(now,seconds) {
  const nav=state.navigation;
  if(nav.command)markInteraction(now);
  return navigationTarget(state.character,nav.command,seconds,!!state.food.held);
}
const climbControls=new ClimbControls();
function showClimbControl(now) {
  const c=state.character,up=$('#climbControl'),down=$('#climbDown');
  const p=state.mode==='monkey'&&!c.jump&&(c.perch??nearestPerch(c,state.car));
  up.hidden=down.hidden=!p;
  if(!p){padClimbing=false;return;}
  const keyboard=state.inputMode==='keyboard';
  const upLabel='上爬 · '+perchNames[p.kind]+(keyboard?' · H':state.inputMode==='camera'?' · 双掌上下摆动':'');
  const downLabel='下爬'+(keyboard?' · Shift + H':'');
  if(up.textContent!==upLabel)up.textContent=upLabel;
  if(down.textContent!==downLabel)down.textContent=downLabel;
  const busy=!!c.action||now<state.impactUntil;
  up.disabled=busy||!!(c.perch&&!c.climbMove);
  down.disabled=busy||!c.perch;
}
function updateCharacter(now,seconds,keys) {
  if(state.recoil) {
    const {x,z,to,started}=state.recoil;
    const t=1-(1-clamp((now-started)/360,0,1))**2;
    const recoiled=resolveMonkeyCollisions(state.character,{x:onMap(x+(to.x-x)*t),z:onMap(z+(to.z-z)*t)},state.character.yaw,{walker:state.walker});
    state.character.x=recoiled.x;state.character.z=recoiled.z;
    if(t===1)state.recoil=null;
  }
  const c=state.character;
  const camera=state.inputMode==='camera';
  if(camera) {
    if(c.jump||!navigationAvailable(now))state.navigation.reset();
    else state.navigation.expire(now);
  }
  if(c.jump&&['monkey','exhausted'].includes(state.mode)){
    stepJumpDown(c,{car:state.car,walker:state.walker},now,seconds);
    if(!c.jump)climbControls.clear();
    return;
  }
  if(state.mode!=='monkey')return;
  const climbSeconds=climbControls.read(now)||(padClimbing?padFrame.climbAxis*seconds:0)
    ||(camera?state.navigation.climbSeconds(now,seconds):0);
  const wasOnGround=!c.perch;
  if(now>=state.impactUntil&&stepClimb(c,state.car,state.walker,now,climbSeconds)) {
    if(climbSeconds){
      markInteraction(now);
      if(wasOnGround)state.foodGesture.cancel();
      if(!c.climbMove&&c.perch)addEvent('攀上'+perchNames[c.perch.kind]+'。');
      if(!c.climbMove&&padClimbing) {
        padClimbing=false;
        padInput.waitForMoveRelease=true;
      }
    }
    return;
  }
  const wasActing=!!state.character.action;
  const target=padClimbing?{x:c.x,z:c.z}
    :state.inputMode==='camera'?cameraTravel(now,seconds)
    :state.inputMode==='gamepad'?padTravelTarget(state.character,padFrame.move,world.freeAzimuth,seconds,padFrame.running,!!state.food.held)
    :keyboardTravelTarget(state.character,keys,seconds,!!state.food.held);
  const before={x:state.character.x,z:state.character.z};
  const immobilized=now<state.impactUntil;
  const event=c.update(now,{...target,...(immobilized?before:{}),held:!!state.food.held});
  if(!wasActing&&jumpIfOffSurface(c,before,{car:state.car,walker:state.walker})) {
    climbControls.clear();state.foodGesture.cancel();markInteraction(now);
    addEvent('从'+perchNames[c.perch.kind]+'跳下。');
    return;
  }
  const allowed=state.character.perch?state.character:resolveMonkeyCollisions(before,state.character,state.character.yaw,{car:state.car,walker:state.walker});
  if(allowed.x!==state.character.x||allowed.z!==state.character.z) {
    const blockedByCar=state.car?.stationary()&&(() => {
      const c=outsideParkedCar(before,state.character,worldX(state.car.x));
      return c.x!==state.character.x||c.z!==state.character.z;
    })();
    state.character.x=allowed.x;state.character.z=allowed.z;
    if(wasActing&&blockedByCar){cancelRoadAction();return;}
  }
  if(event?.type!=='contact')return;
  if(event.kind==='grab') {
    const result=state.walker?.resolveGrab(event.item,state.food,event.hand,now);
    if(result==='taken')padPulse('grab',now);
    const name=itemName(event.item.type);
    if(result==='taken')describeEncounter(`猴子抢到了${name}，游客愣了一下。`,now);
    if(result==='protected')describeEncounter(`游客护住了${name}，追上后还可以再试。`,now);
  }else if(event.kind==='trade') {
    const name=itemName(state.food.held?.type);
    const reward=state.walker?.trade(state.food,state.character.x/12+.5,state.character.z,now);
    if(reward)describeEncounter(`猴子交回${name}，接过了游客的${itemName(reward)}。`,now);
  }else if(event.kind==='pick') {
    const item=state.food.pick(state.character.x/12+.5,state.character.z,now,{camera:true,treeIndex:state.character.perch?.index,targetId:event.item.id,hand:event.hand});
    if(item){padPulse('pick',now);state.nearbyItem=null;addEvent(`${event.hand==='left'?'左':'右'}手${event.item.treeIndex!=null?'摘下':'捡起'}${itemName(item.type)}。`);}
  }else if(event.kind==='eat')commitEatFood(now);
  else if(event.kind==='drop')commitDropFood(now,event.hand);
  else if(event.kind==='sniff'&&state.food.held?.id===event.item.id)addEvent(`凑近闻了闻${FOODS[event.item.type].name}，仍拿在手中。`);
}
function commitEatFood(now=performance.now()) {
  if(state.mode!=='monkey')return;
  const item=state.food.eat();if(!item)return;
  state.car?.ate(item,now);
  markInteraction(now);
  if(item.type==='meat') {
    const before=state.health;
    state.health=healthAfterMeat(before);
    state.foodWarningUntil=now+MEAT_PENALTY.warningMs;
    const damage=Math.round(before-state.health);
    $('#foodGain').textContent=`−${damage}`;$('#foodGain').dataset.kind='damage';
    const hud=$('#hungerHud');hud.classList.remove('recovered','damaged');void hud.offsetWidth;hud.classList.add('damaged');
    $('#foodWarningDetail').textContent=`吃下香肠 · 体力 −${damage}`;
    addEvent(`吃下香肠，体力减少 ${damage}，触觉警告持续 5 秒。`);
    showEnergy();
    if(state.health<=0)exhaustExperience(now);
  } else {
    padPulse('eat',now);receiveFood();addEvent(`吃掉${itemName(item.type)}，体力恢复。`);
  }
  updateFood(now);
}
function foodWarningActive(now) {
  return ['monkey','exhausted'].includes(state.mode)&&!document.hidden&&now<state.foodWarningUntil;
}
function showFoodWarning(now) {
  const warning=foodWarningActive(now);
  $('#foodWarningScreen').hidden=!warning;$('#foodWarning').hidden=!warning;
  if(warning)$('#foodWarningCountdown').textContent=`警告反馈 · ${Math.ceil((state.foodWarningUntil-now)/1000)} 秒`;
  return warning;
}
function commitDropFood(now=performance.now(),hand='right') {
  if(state.mode!=='monkey')return;
  const landing=state.character.perch?landingSpot(state.character,{car:state.car,walker:state.walker}):null;
  const item=state.food.drop(state.character.x/12+.5,state.character.z,now,{origin:world.handWorldPosition(hand),landing});if(!item)return;
  if(state.car?.nearWindow(roadX(state.character.x),state.character.z))state.car.dropped(item);
  markInteraction(now);addEvent(`放下${itemName(item.type)}。`);state.foodGesture.cancel();
  updateFood(now);
}
function canTrade(now) {
  return state.mode==='monkey' && !state.character.perch && !state.character.action &&
    state.walker?.canTrade(state.food,state.character.x/12+.5,state.character.z,now);
}
function acceptTrade(now) {
  if(!canTrade(now))return;
  const position=world.walker.offerPosition();
  if(!position)return;
  const target={id:state.food.held.id,type:state.walker.offer,x:position.x/12+.5,y:position.y,z:position.z};
  const hand=state.food.held.hand==='left'?'right':'left';
  if(startFoodAction('trade',target,hand,now))state.walker.until=Math.max(state.walker.until,now+1500);
}
function primaryItemAction() {
  const now=performance.now();
  if(canTrade(now))acceptTrade(now);
  else if(state.food.held)eatFood(now);
  else pickupFood(now);
}
function updateFood(now) {
  const active=state.mode==='monkey'&&!document.hidden&&(state.inputMode!=='camera'||now-state.lastPoseAt<700);
  const held=state.food.held;
  const busy=!!state.character.climbMove||!!state.character.jump||!!state.character.action||now<state.impactUntil;
  const nearby=pickupTarget(now);
  const visitorItem=nearby?.onVisitor;
  const targetName=itemName(nearby?.type);
  state.nearbyItem=nearby;
  const carryingProperty=isVisitorItem(held?.type);
  const camera=state.inputMode==='camera';
  const tradeAvailable=!!canTrade(now);
  if(camera&&!busy) {
    const result=state.foodGesture.update({now,active,hands:state.hands,targetId:state.nearbyItem?.id,held,tradeAvailable,
      palmsForMovement:!!pairedPalmCommand(state.hands,now)||state.navigation.palmsMoving(now),
      mouth:now-state.lastPoseAt<250?mouthPosition(state.poseLandmarks,ui.video.videoWidth/ui.video.videoHeight||4/3):null,
      nose:now-state.lastPoseAt<250?nosePosition(state.poseLandmarks,ui.video.videoWidth/ui.video.videoHeight||4/3):null});
    if(result?.action==='trade'){acceptTrade(now);return;}
    if(result?.action==='pick'){pickupFood(now,result.hand);return;}
    if(result?.action==='drop'){dropFood(now);return;}
    if(result?.action==='eat'){eatFood(now);return;}
    if(result?.action==='sniff'){sniffFood(now);return;}
  }
  $('#heldFoodName').textContent=held?`${held.hand==='left'?'左':'右'}手 · ${itemName(held.type)}`:'空手';
  const pad=state.inputMode==='gamepad',itemKey=pad?'A':'F';
  const dropHint=camera?'左右区各张开一手并停稳可放下':pad?'按 B 可放下':'按 R 可放下';
  let hint=camera?'靠近游客或地上的物品':pad?'推左摇杆靠近游客或物品':'用 WASD 靠近游客或地上的物品';
  if(carryingProperty)hint=`${itemName(held.type)}在手中 · ${dropHint}`;
  else if(shouldVibrate(held))hint=`不喜欢的食物 · ${dropHint}`;
  else if(held)hint=camera?'双手握拳靠近嘴部吃掉':'按 '+itemKey+' 吃掉';
  else if(visitorItem)hint=`游客的${targetName} · ${camera?'点「改抢」':pad?'按右摇杆':'按 V'}切换物品`;
  else if(nearby)hint=`已选中：${itemName(nearby.type)}`;
  else if(state.walker?.hasCamera && state.walker.distanceTo(roadX(state.character.x),state.character.z)<6
    && ['walking','passing','watching','feeding'].includes(state.walker.phase))hint=camera?'举手招呼游客，靠近可选随身物品':pad?'轻按 LT 或 RT 挥手招呼游客，靠近可选随身物品':'按 U 或 O 招呼游客，靠近可选随身物品';
  if(tradeAvailable)hint=`游客递来${itemName(state.walker.offer)}，想换回${itemName(held.type)}`;
  $('#nearFoodName').textContent=hint;
  $('#foodGestureHint').hidden=!camera;
  const handsVisible=Object.values(state.hands).some(h=>now-h.seen<250);
  const actionText={trade:'保持空手张开，接受交换',pick:visitorItem?`保持握拳，准备抢${targetName}`:'保持握拳，正在拾取',drop:'保持双手张开，正在丢弃',eat:'保持双拳在嘴前，正在吃掉',sniff:'保持单拳在鼻前，准备闻一下'};
  let gestureHint='左手握拳用左手捡，右手握拳用右手捡';
  if(!active)gestureHint='请让双肩进入镜头';
  else if(!handsVisible)gestureHint='让完整的手进入镜头';
  else if(state.foodGesture.progress>0)gestureHint=`${actionText[state.foodGesture.action]}… ${Math.round(state.foodGesture.progress*100)}%`;
  else if(tradeAvailable)gestureHint='只张开空着的那只手，接过食物';
  else if(carryingProperty)gestureHint=`左右区各张开一手并停稳可放下${itemName(held.type)}`;
  else if(visitorItem)gestureHint=`用一只手握拳半秒，试着抢${targetName}`;
  else if(held)gestureHint='单拳到鼻前闻，双拳到嘴前吃，左右区摊手停稳放下';
  $('#foodGestureHint').textContent=gestureHint;
  const inProgress={trade:'正在交换…',grab:'正在伸手…',pick:'正在拾取…',eat:'正在吃掉…',drop:'正在放下…',sniff:'正在闻…'};
  let primaryAction=(held?'吃掉 · ':'拾取 · ')+itemKey;
  if(carryingProperty)primaryAction='手持'+itemName(held.type);
  if(tradeAvailable)primaryAction='交换 · '+itemKey;
  if(nearby?.treeIndex!=null)primaryAction='摘果 · '+(camera?'握拳':itemKey);
  if(visitorItem)primaryAction='抢'+targetName+' · '+(camera?'握拳':itemKey);
  $('#foodAction').textContent=state.character.action?inProgress[state.character.action.kind]:primaryAction;
  $('#foodAction').disabled=!active||busy||(carryingProperty&&!tradeAvailable)||(!held&&!nearby);
  const switchButton=$('#switchGrabTarget');
  const visitorTarget=nearby&&!busy&&state.walker?.grabTarget(roadX(state.character.x),state.character.z);
  const nextType=visitorTarget && state.walker.nextGrabType(visitorTarget.type);
  switchButton.hidden=!nextType || nextType===visitorTarget.type;
  if(!switchButton.hidden) {
    switchButton.textContent='改抢'+itemName(nextType)+(pad?' · RS':camera?'':' · V');
    switchButton.disabled=!active;
  }
  $('#sniffFood').disabled=!active||busy||carryingProperty||!held;
  $('#sniffFood').textContent=state.character.action?.kind==='sniff'?'正在闻…':pad?'闻一下 · X':'闻一下 · G';
  $('#dropFood').disabled=!active||busy||!held;
  const warning=showFoodWarning(now);
  if(state.inputMode==='gamepad'&&document.hasFocus()&&!document.hidden) {
    padRumble.update(active&&shouldVibrate(held),warning?state.foodWarningUntil:0,now);
  }
  watchFeedback?.setHeld(carryingProperty?null:held,active||warning,warning);
}
function showFoodTarget() {
  const label=$('#foodTarget');
  const item=state.nearbyItem;
  const visitorItem=item?.onVisitor;
  const position=visitorItem?world.visitorScreenPosition(item.type):item&&world.foodScreenPosition(item.id);
  label.hidden=state.mode!=='monkey'||!position||!!state.food.held||!!state.character.action;
  if(label.hidden)return;
  $('#foodTargetName').textContent=visitorItem?'游客的'+itemName(item.type):itemName(item.type);
  const verb=visitorItem?'抢取':item.treeIndex!=null?'摘果':'拾取';
  const control=state.inputMode==='camera'?'握拳':state.inputMode==='gamepad'?'A ':'F ';
  $('#foodTargetAction').textContent=state.foodGesture.progress>0?'保持握拳…':control+verb;
  label.style.left=`${position.x*100}%`;label.style.top=`${position.y*100}%`;
  label.style.setProperty('--pickup-progress',String(state.foodGesture.progress));
}
function dominantSignal() {
  const counts={};
  for(const frame of state.recentFrames.slice(-18)) {
    const action=actionOf(frame);if(action!=='none')counts[action]=(counts[action]||0)+1;
  }
  return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0]?.[0] || 'none';
}
function markInteraction(now) { state.lastInteractionAt=now; }
function addEvent(text) {
  if(!state.recording)return;
  if(ui.eventLog.querySelector('.empty-event'))ui.eventLog.innerHTML='';
  const li=document.createElement('li'), index=document.createElement('span');
  index.textContent=String(++state.eventSerial).padStart(2,'0');li.append(index,document.createTextNode(text));
  ui.eventLog.prepend(li);ui.eventCount.textContent=String(state.eventSerial).padStart(2,'0');
}
function describeEncounter(text,now) {
  addEvent(text);
  ui.caption.textContent=text;
  state.captionUntil=now+3000;
}
function updateObservationCopy() {
  if(state.mode!=='monkey')return;
  const armText={rest:'自然垂放',raise:'举起',reach:'伸展',move:'弯曲／摆动'};
  const describe=(side,label)=>state.pose.motion?`${armText[label]} · 弯肘 ${Math.round(state.pose.motion[side].bend*180/Math.PI)}°`:armText[label];
  $('#leftArmState').textContent=describe('left',state.pose.leftArm);
  $('#rightArmState').textContent=describe('right',state.pose.rightArm);
  $('#roadDistanceState').textContent=Math.abs(state.character.z)<=ROAD_HALF_WIDTH?'公路上':state.character.z<0?'对侧林地':'近侧林地';
  ui.observationText.textContent=ACTION_LABELS[actionOf(bodyFrame())];
}
function showEnergy() {
  const value=Math.round(state.health);
  const bar=$('#energyBar');bar.style.setProperty('--energy',`${state.health}%`);
  bar.setAttribute('aria-valuenow',String(value));$('#energyValue').textContent=String(value);
  $('#hungerHud').dataset.level=state.health<=30?'critical':state.health<=80?'hungry':'normal';
  const status=state.health<=0?'体力耗尽':state.health<=30?'非常饥饿':state.health<=80?'饥饿': '尚有体力';
  if($('#hungerStatus').textContent!==status)$('#hungerStatus').textContent=status;
  $('#hungerVignette').style.setProperty('--urgency',String(redIntensity(state.health)));
}
function updateHunger(now,seconds) {
  if(state.mode!=='monkey')return;
  if(state.inputMode==='camera'&&now-state.lastPoseAt>700)return;
  state.health=energyAfter(state.health,seconds,(now-state.lastInteractionAt)/1000);
  showEnergy();
  if(state.health<=0)exhaustExperience(now);
}
function cancelRoadAction() {
  state.character.cancel();state.foodGesture.cancel();
  if(state.walker?.phase==='reaching')state.walker.phase='escaping';
}
function roadImpact(event,now) {
  if(state.mode!=='monkey')return;
  const encounter=state.encounters.find(entry=>entry.round===state.round);
  if(encounter&&encounter.response!=='投喂')encounter.response='碰撞';
  cancelRoadAction();
  const damage=Math.min(state.health,event.damage);
  padPulse('impact',now);
  state.health-=damage;state.impactUntil=now+850;
  state.recoil={x:state.character.x,z:state.character.z,to:recoilTarget(state.character,event),started:now};
  $('#foodGain').textContent=`−${Math.ceil(damage)}`;$('#foodGain').dataset.kind='damage';
  const hud=$('#hungerHud');hud.classList.remove('damaged');void hud.offsetWidth;hud.classList.add('damaged');
  describeEncounter(`车辆没能及时停住，猴子被撞到，体力减少 ${Math.ceil(damage)}。`,now);
  showEnergy();
  if(state.health<=0)exhaustExperience(now);
}
function exhaustExperience(now) {
  if(state.mode==='exhausted')return;
  if(!foodWarningActive(now))watchFeedback?.stop();
  state.character.cancel();
  state.car?.leave('experience-ended');
  if(state.walker?.phase==='reaching')state.walker.phase='escaping';
  state.mode='exhausted';state.keys.clear();state.pose={...restingPose(),crouch:true};
  if(!state.recording){
    state.mode='ended';padRumble.stop();stopCamera();watchFeedback?.stop();
    ui.phaseLabel.textContent='体力耗尽';
    $('#startObservation').hidden=true;$('#recordingStatus').hidden=true;
    $('#exhaustedReplay').hidden=true;
    $('#exhaustedPanel p').textContent='这次探索结束了。可以重新开始，沿途找食物补充体力。';
    $('#exhaustedPanel').hidden=false;$('#exhaustedRetry').focus({preventScroll:true});
    return;
  }
  if(Number.isFinite(state.nextWalkerAt)) {
    state.nextWalkerAt=Infinity;state.nextEncounterAt=now+2600;
  }
  const inRoad=now<state.impactUntil||Math.abs(state.character.z)<=ROAD_HALF_WIDTH+.4;
  if(inRoad)state.roadReplayAt=now+1600;
  $('#exhaustedPanel p').textContent=inRoad?'即将回看这次相遇。':'等其余车辆驶离后，会自动回看这次相遇。';
  $('#exhaustedPanel').hidden=false;stopCamera();addEvent('体力耗尽。');
}
function receiveFood() {
  const before=state.health;state.health=energyWithFood(state.health);
  const gain=Math.round(state.health-before);$('#foodGain').textContent=`＋${gain}`;
  $('#foodGain').dataset.kind='recovery';
  const hud=$('#hungerHud');hud.dataset.foodSerial=String(++state.foodSerial);
  hud.classList.remove('recovered','damaged');void hud.offsetWidth;hud.classList.add('recovered');
  showEnergy();
}
function startExperience(inputMode) {
  if(watchRequested&&!watchCheck.canStart) {
    stopCamera();state.mode='idle';startPending=false;
    ui.trackingChip.textContent='尚未连接身体';
    ui.trackingChip.classList.remove('connected');renderSetup();return false;
  }
  if(inputMode==='keyboard') {
    ui.trackingChip.textContent=keyboardTest?'纯键盘测试':'键盘已连接';
    ui.trackingChip.classList.add('connected');
  }
  startPending=false;watchCheck?.stop();$('#watchPreflight').hidden=true;
  if(watchRequested&&!watchFeedback) {
    $('#watchStatus').hidden=false;
    for(const note of $$('[data-watch-only]'))note.hidden=false;
    watchFeedback=new WatchFeedback((label,connected)=>{
      $('#watchStatus').textContent=label;$('#watchStatus').dataset.connected=String(connected);
    });
  }
  if(inputMode==='gamepad') {
    padSetup=false;world.freeAzimuth=0;
    $('#padStatus').hidden=false;
    $('#finishObservation').textContent='结束观察并回看 · 菜单键';
    ui.trackingChip.textContent='Xbox 手柄';
    $('#dropFood').textContent='丢弃 · B';
  }
  watchFeedback?.stop();state.food=new FoodInventory();state.food.growTreeFruit();state.foodPlan=new VehicleFoodPlan();
  state.character=new CharacterMotion();state.navigation.reset();state.impactUntil=0;state.recoil=null;state.roadReplayAt=Infinity;
  state.foodWarningUntil=0;showFoodWarning(performance.now());
  state.foodGesture=new HandFoodGesture();state.nearbyItem=null;
  state.hands={};state.handOrigin={};state.handMotionChanged=false;
  state.inputMode=inputMode;state.mode='monkey';state.round=0;state.encounters=[];state.recentFrames=[];
  state.walker=null;state.walkerCount=0;state.nextWalkerAt=Infinity;state.captionUntil=0;
  state.eventSerial=0;state.car=null;state.nextEncounterAt=performance.now()+2800;
  state.health=ENERGY.max;
  state.recording=null;state.freeCarCount=0;state.lastFrameSampleAt=0;
  state.lastInteractionAt=performance.now();state.lastBodyCenter=null;state.pose=restingPose();
  state.motionTracker=new PoseMotion();
  state.cameraOriginMotion=null;state.cameraMotionChanged=false;
  state.headDistance=new HeadDistance(state.headReference);
  ui.roundValue.textContent='0';ui.phaseLabel.textContent='自由探索';
  $('#app').hidden=false;
  if (ui.video.parentElement===$('#cameraPreviewSlot')) {
    poseCanvas.before(ui.video);
    if(state.mediaStream)ui.video.play().catch(()=>{});
  }
  ui.entry.hidden=true;
  $('#app').focus({preventScroll:true});
  ui.manualControls.hidden=inputMode!=='keyboard';$('#hungerHud').hidden=false;
  $('#foodHud').hidden=false;
  $('#handPreview').hidden=inputMode!=='camera';
  if(inputMode==='camera'){
    $('#cameraControls').prepend(ui.trackingChip);
    $('#cameraControls').hidden=false;
  }
  $('#hungerVignette').hidden=false;$('#finishObservation').hidden=true;
  $('.round-line').hidden=true;$('.round-marks').hidden=true;
  $('#startObservation').hidden=false;
  $('#startObservation').textContent=inputMode==='gamepad'?'开始记录 · 菜单键':inputMode==='keyboard'?'开始记录 · P':'开始记录';
  $('#finishObservation').disabled=true;$('#exhaustedReplay').disabled=true;
  $('#recordingStatus').hidden=false;$('#recordingStatus').textContent='尚未记录';$('#recordingStatus').dataset.active='false';
  ui.eventLog.innerHTML='<li class="empty-event">点击「开始记录」后显示互动</li>';ui.eventCount.textContent='00';
  conditionHint.textContent='';ui.caption.textContent='';showEnergy();
  world.resize();world.render({...sceneFrame(),snap:true},performance.now());
}
async function startCameraExperience() {
  if (!navigator.mediaDevices?.getUserMedia) {
    startPending=false;renderSetup();
    startNotice=ui.startStatus.textContent = "这个浏览器无法调用摄像头，请使用键盘模式。";
    return;
  }

  ui.cameraStart.disabled = true;
  ui.keyboardStart.disabled = true;
  showSetupStep('calibrationStep');
  $('#calibrationProgress').value=0;
  $('#calibrationProgress').hidden=true;
  ui.startStatus.textContent='';
  $('#calibrationHint').textContent='请允许浏览器使用摄像头，画面只在本机处理。';

  try {
    state.mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 720 },frameRate:{ideal:30,max:30} },
      audio: false,
    });
    $('#cameraPreviewSlot').append(ui.video);
    ui.video.srcObject = state.mediaStream;
    await ui.video.play();
    ui.video.classList.add("visible");
    $('#calibrationHint').textContent = "正在加载身体与手指识别…";
    state.poseLandmarker=await createPoseTracker();
    try {await createHandWorker();}
    catch(error){console.warn('Hand tracking unavailable',error);drawHandDetail();}
    state.mode = "calibrating";
    state.inputMode = "camera";
    state.calibrationSamples = [];
    state.centerSamples = [];
    state.verticalSamples=[];state.noseSamples=[];
    state.headSamples=[];state.headReference=null;
    state.lastVideoTime = -1;
    ui.trackingChip.textContent = "请站在镜头中央";
    ui.trackingChip.classList.add("connected");
    $('#calibrationHint').textContent = "坐着面向镜头，露出双肩即可校准。开始后，双掌朝向镜头，把两个掌心放入对应分区。";
    $('#calibrationProgress').hidden=false;
    if(watchRequested&&!watchCheck.canStart){renderSetup();return;}
    runPoseLoop();
  } catch (error) {
    console.error(error);
    stopCamera();
    startPending=false;state.mode='idle';renderSetup();
    startNotice=ui.startStatus.textContent = "摄像头或身体识别未能启动，可直接使用键盘模式继续。";

  }
}


function stopCamera() {
  $('#cameraControls').hidden=true;
  state.navigation.reset();state.navigationPoseValid=false;
  state.mediaStream?.getTracks().forEach((track) => track.stop());
  state.mediaStream = null;
  ui.video.srcObject = null;
  if(ui.video.parentElement===$('#cameraPreviewSlot'))poseCanvas.before(ui.video);
  ui.video.classList.remove("visible");
  state.poseLandmarker?.close();
  state.poseLandmarker = null;state.inferenceBusy=false;
  state.handWorker?.terminate();state.handWorker=null;state.handReady=false;state.handBusy=false;state.hands={};
}

async function createHandWorker() {
  if(state.handReady)return;
  if(typeof createImageBitmap!=='function')throw new Error('Video frame capture unavailable');
  state.handWorker?.terminate();
  const worker=new Worker(new URL('./hand-worker.js?v=12.1',import.meta.url));
  state.handWorker=worker;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{worker.terminate();reject(new Error('Hand model timed out'));},15000);
    worker.onerror=error=>{clearTimeout(timer);reject(error);};
    worker.onmessage=({data})=>{
      if(data.type==='ready'){clearTimeout(timer);state.handReady=true;resolve();}
      else if(data.type==='error'){clearTimeout(timer);worker.terminate();reject(new Error(data.message));}
    };
    worker.postMessage({type:'init'});
  });
  let lastNavigationFrame=-1;
  worker.onmessage=({data})=>{
    state.handBusy=false;
    const now=performance.now();
    if(data.type!=='result'){state.navigation.reset();state.hands={};state.handMotionChanged=false;drawHandDetail();return;}
    const aspect=ui.video.videoWidth/ui.video.videoHeight||4/3;
    state.hands=matchHands(data.result,state.poseLandmarks,state.hands,data.now,aspect);
    if(!navigationAvailable(now)||now-data.now>FRAME_TIMEOUT_MS)state.navigation.reset();
    else if(state.handFrameTime!==lastNavigationFrame)state.navigation.observe(state.hands,data.now,now);
    lastNavigationFrame=state.handFrameTime;
    state.handMotionChanged=false;
    for(const [side,hand] of Object.entries(state.hands)) {
      state.handOrigin[side]??=hand;
      if(Object.keys(FINGERS).some(name=>hand.fingers[name].some((angle,i)=>Math.abs(angle-state.handOrigin[side].fingers[name][i])>.35)))state.handMotionChanged=true;
    }
    if(state.handMotionChanged&&state.mode==='monkey')markInteraction(performance.now());
    drawHandDetail();
  };
  worker.onerror=()=>{state.handBusy=false;state.handReady=false;state.hands={};drawHandDetail();};
}
function queueHandFrame(now) {
  if(!state.handReady||state.handBusy||now-state.lastHandRequestAt<65||ui.video.readyState<2)return;
  state.handFrameTime=ui.video.currentTime;
  state.handBusy=true;state.lastHandRequestAt=now;
  const worker=state.handWorker;
  createImageBitmap(ui.video).then(image=>{
    if(worker!==state.handWorker||!state.mediaStream){image.close();return;}
    worker.postMessage({type:'frame',image,now},[image]);
  }).catch(()=>{state.handBusy=false;});
}


async function runPoseLoop() {
  if (!state.mediaStream || !state.poseLandmarker) return;
  requestAnimationFrame(runPoseLoop);
  if(document.hidden||ui.video.readyState<2)return;
  const now = performance.now();
  queueHandFrame(now);
  if (state.inferenceBusy || now - state.lastInferenceAt < state.inferencePeriod || ui.video.currentTime === state.lastVideoTime) return;
  state.lastInferenceAt = now;
  state.lastVideoTime = ui.video.currentTime;
  const detector=state.poseLandmarker;
  state.inferenceBusy = true;
  try {
    const result=await detector.detectForVideo(ui.video,now);
    if(detector!==state.poseLandmarker||document.hidden)return;
    state.poseLandmarks=result.landmarks?.[0]??null;
    if (result.landmarks?.[0] && processPose(result.landmarks[0], now,result.worldLandmarks?.[0])) {
      state.lastPoseAt = now;
      state.navigationPoseValid=true;
      drawPoseOverlay(result.landmarks[0]);
    } else {
      state.navigationPoseValid=false;state.navigation.reset();
      ui.trackingChip.textContent='请让双肩进入画面';
      if(state.mode==='calibrating')$('#calibrationHint').textContent='请让左右肩膀都出现在画面里，双手可以放松。';
      if (now - state.lastPoseAt > 700) {
        Object.keys(signalMeta).forEach(name => setSignal(name, false));
        state.pose = {leftArm:'rest',rightArm:'rest',crouch:false,retreat:false};
        drawPoseOverlay([]);
      }
    }
  } catch (error) {
    if(detector===state.poseLandmarker) {
      state.navigationPoseValid=false;state.navigation.reset();
      console.warn("Pose inference skipped",error);
    }
  } finally {
    if(detector===state.poseLandmarker) {
      state.inferencePeriod=clamp((performance.now()-now)*1.25,50,100);
      state.inferenceBusy=false;
    }
  }
}


function pointDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function processPose(landmarks,now,worldLandmarks) {
  const [nose,leftShoulder,rightShoulder]=[landmarks[0],landmarks[11],landmarks[12]];
  if(!reliablePoint(leftShoulder,.55)||!reliablePoint(rightShoulder,.55))return false;
  const shoulderSpan=pointDistance(leftShoulder,rightShoulder);
  const centerX=(leftShoulder.x+rightShoulder.x)/2,centerY=(leftShoulder.y+rightShoulder.y)/2;
  if(!Number.isFinite(shoulderSpan)||shoulderSpan<.04||shoulderSpan>1||centerX<0||centerX>1||centerY<0||centerY>1)return false;
  if(state.mode==='calibrating') {
    $('#calibrationProgress').value=state.calibrationSamples.length+1;
    state.calibrationSamples.push(shoulderSpan);state.centerSamples.push(centerX);state.verticalSamples.push(centerY);
    if(reliablePoint(nose))state.noseSamples.push((nose.y-centerY)/shoulderSpan);
    const face=headFeatures(landmarks,ui.video.videoWidth/ui.video.videoHeight||4/3);if(face)state.headSamples.push(face);
    ui.trackingChip.textContent=`校准中 ${Math.min(100,Math.round(state.calibrationSamples.length/24*100))}%`;
    if(state.calibrationSamples.length>=24) {
      state.baselineShoulder=median(state.calibrationSamples);state.baselineCenterX=median(state.centerSamples);
      state.baselineCenterY=median(state.verticalSamples);state.baselineNose=state.noseSamples.length?median(state.noseSamples):-.6;
      state.headReference=headReference(state.headSamples);
      const origin=new PoseMotion().update(landmarks,worldLandmarks,now,{span:state.baselineShoulder,y:state.baselineCenterY,nose:state.baselineNose});
      ui.trackingChip.textContent='身体识别已连接';ui.startStatus.textContent='校准完成。';startExperience('camera');state.cameraOriginMotion=origin?.motion||null;
    }
    return true;
  }
  if(state.mode!=='monkey')return false;
  const tracked=state.motionTracker.update(landmarks,worldLandmarks,now,{span:state.baselineShoulder,y:state.baselineCenterY,nose:state.baselineNose});
  if(!tracked)return false;
  const armsVisible=tracked.motion.left.observed&&tracked.motion.right.observed;
  const handVisible=Object.values(state.hands).some(h=>now-h.seen<250);
  ui.trackingChip.textContent=armsVisible?'身体识别已连接':handVisible?'手指识别已连接':'请露出完整手掌';
  ui.trackingChip.classList.toggle('partial',!armsVisible);
  const baselineCenterX=Number.isFinite(state.baselineCenterX)?state.baselineCenterX:centerX;
  const lateralOffset=leanAxis(baselineCenterX-tracked.center.x,.035,.19);
  const bodyMoved=state.lastBodyCenter?Math.hypot(tracked.center.x-state.lastBodyCenter.x,tracked.center.y-state.lastBodyCenter.y):0;
  if(bodyMoved>.005)state.lastMovementAt=now;
  state.lastBodyCenter={...tracked.center};
  const face=headFeatures(landmarks,ui.video.videoWidth/ui.video.videoHeight||4/3);
  const roadDistance=state.headDistance.update(face,now);
  const approaching=roadDistance>.12;
  const leftArm=classifyArm(tracked.motion.left),rightArm=classifyArm(tracked.motion.right);
  if(!state.cameraOriginMotion)state.cameraOriginMotion=tracked.motion;
  state.cameraMotionChanged=motionDifference(tracked.motion,state.cameraOriginMotion)>.24||Math.abs(lateralOffset)>.08||Math.abs(roadDistance)>.15||!!state.navigation.command;
  tracked.motion.active=tracked.motion.active||state.cameraMotionChanged;
  const reaching=leftArm!=='rest'||rightArm!=='rest';
  state.pose={leftArm,rightArm,crouch:tracked.motion.crouch>.25,retreat:roadDistance<-.12,roadDistance,motion:tracked.motion};
  if(bodyMoved>.009||state.cameraMotionChanged)markInteraction(now);
  setSignal('approach',approaching);setSignal('reach',reaching);setSignal('still',now-state.lastMovementAt>1250&&!reaching);
  return true;
}

function updateKeyboardInput(keys,now) {
  if(state.inputMode!=='keyboard'||state.mode!=='monkey'||state.character.action)return;
  state.pose=poseFromKeys(keys);
  setSignal('approach',keys.has('approach')&&!keys.has('retreat'));
  setSignal('reach',state.pose.leftArm!=='rest'||state.pose.rightArm!=='rest');
  setSignal('still',keys.has('still'));
  if(keys.size)markInteraction(now);
}
function startObservation() {
  if(state.mode!=='monkey' || state.recording)return;
  const now=performance.now();
  state.recording=new ContinuousRecording(roadX(state.character.x));
  state.recording.start(sceneFrame(now),now);
  state.lastFrameSampleAt=now;
  state.foodPlan=new VehicleFoodPlan();
  markInteraction(now);
  ui.phaseLabel.textContent='猕猴阶段';
  $('.round-line').hidden=false;$('.round-marks').hidden=false;
  $('#hungerHud').hidden=false;$('#hungerVignette').hidden=false;
  $('#startObservation').hidden=true;$('#finishObservation').hidden=false;
  $('#recordingStatus').textContent='记录中';$('#recordingStatus').dataset.active='true';
  $('#app').focus({preventScroll:true});
  addEvent('开始记录互动。');
}
function sampleFrame(now) {
  if(!state.recording)return;
  if(!['monkey','exhausted'].includes(state.mode)||now-state.lastFrameSampleAt<40)return;
  if(state.mode==='monkey'&&state.inputMode==='camera'&&now-state.lastPoseAt>700) {
    if(state.recording.startedAt===null){state.recording.pendingAt=null;state.recording.pending=[];}
    return;
  }
  state.lastFrameSampleAt=now;
  const frame=sceneFrame(now);
  state.recentFrames.push(frame);if(state.recentFrames.length>100)state.recentFrames.shift();
  if(state.recording.sample(frame,now,state.inputMode==='camera'?240:0)) {
    if(state.recording.visitorClip && $('#finishObservation').disabled) {
      $('#finishObservation').disabled=false;$('#exhaustedReplay').disabled=false;
      $('#recordingStatus').textContent='已记录游客镜头中的动作';$('#recordingStatus').dataset.active='true';
    }
  }
}
function launchEncounter() {
  // Free-roam vehicles have distinct IDs so food and roof contacts survive starting a recording.
  const vehicleID=state.recording ? ++state.round : -(++state.freeCarCount);
  ui.roundValue.textContent=String(state.round);
  $$('.round-marks i').forEach((mark,index)=>mark.classList.toggle('is-met',index<state.round));
  const at=roadX(state.character.x);
  state.car=new VehicleEncounter(vehicleID,{photographer:Math.abs(vehicleID)===1,previousEncounters:state.encounters,foodPlan:state.foodPlan,
    route:{entry:at+1.18,exit:at-1.2,speed:(4.1+Math.random()*2.6)/12},
    driver:{reaction:.38+Math.random()*.64,deceleration:4.2+Math.random()*2.6,sight:7+Math.random()*5}});
  state.nextEncounterAt=Infinity;
  addEvent(`第 ${state.round} 次相遇。`);
}
function updateWalker(now,seconds,context) {
  if(!state.car&&!state.walker && context.active && now>=state.nextWalkerAt && state.round<VEHICLE_RULES.maxEncounters) {
    state.walker=new WalkingVisitor(++state.walkerCount,Math.random,context.playerX);
    state.nextWalkerAt=Infinity;
  }
  if(!state.walker)return;
  const stolenName=itemName(state.walker.stolenItem?.type);
  const reaction=state.walker.update(now,seconds,context);
  resolveWalkerCollisions(state.walker,state.character.perch?null:state.character,state.car);
  if(reaction){
    const text={watching:'路过的游客停下脚步，转身看着猴子。',greeted:'游客看着猴子，抬手回应。',filming:'步行游客停下来，掏出手机对着猴子录像。',
      feeding:'步行游客停了下来，从包里拿出食物。',avoiding:'游客看见猴子，护住相机，转身快步走远。',
      fed:'步行游客把食物抛到猴子身旁，站在路边看着它。',
      reclaiming:`失主伸出手，想夺回${stolenName}。`,missed:'猴子躲开了，失主又跟了上来。',
      offering:`失主递出${itemName(state.walker.offer)}，想换回${stolenName}。`,
      reclaimed:`失主从猴子手里拿回了${stolenName}。`,collected:`失主弯腰捡回了自己的${stolenName}。`};
    describeEncounter(text[reaction],now);
  }
  if(state.walker.finished) {
    state.walker=null;state.nextEncounterAt=now+2600;
  }
}
function updateEncounter(now,seconds) {
  if(!['monkey','exhausted'].includes(state.mode))return;
  if(now>=state.roadReplayAt){finishCarEncounters();return;}
  if(ui.caption.textContent&&now>=state.captionUntil)ui.caption.textContent='';
  if(state.mode==='monkey'&&state.inputMode==='camera'&&now-state.lastPoseAt>700)return;
  const context={playerX:roadX(state.character.x),playerZ:state.character.z,yaw:state.character.yaw,food:state.food,
    foraging:state.character.perch?.kind==='tree'||!!state.character.climbMove||['pick','eat','sniff'].includes(state.character.action?.kind),
    active:state.mode==='monkey',roofCar:state.character.perch?.kind==='car'?state.character.perch.id:null,gesturing:!!greetingHand(),waving:state.pose.waveLeft||state.pose.waveRight,busy:(state.mode==='monkey'&&!!state.character.perch)||!!state.character.action,exchanging:state.character.action?.kind==='trade'};
  updateWalker(now,seconds,context);
  if(!state.walker&&encounterDue(state,now))launchEncounter();
  if(!state.car){
    const hint=state.walker?.phase==='filming'?'路边游客正在录像':'';
    if(conditionHint.textContent!==hint)conditionHint.textContent=hint;
    return;
  }
  const events=state.car.update(now,seconds,context);
  if(!state.character.perch && state.car && now>=state.impactUntil && !events.some(e=>e.type==='traffic-impact')) {
    const dep=resolveMonkeyCollisions(state.character,state.character,state.character.yaw,{car:state.car,walker:state.walker});
    state.character.x=dep.x;state.character.z=dep.z;
  }
  for(const event of events) {
    if(event.type==='traffic-brake')describeEncounter('司机发现了猴子，踩下刹车。',now);
    else if(event.type==='traffic-wait') {
      if(state.car.response==='碰撞')addEvent('车停稳了，司机留在原地观察猴子的情况。');
      else describeEncounter('车停了下来，司机等猴子走开。',now);
    }
    else if(event.type==='traffic-impact')roadImpact(event,now);
    else if(event.type==='traffic-resume')addEvent('猴子离开行车路线，汽车重新起步。');
    else if(event.type==='decision') {
      if(state.recording && state.round>0)state.encounters.push({round:state.round,action:dominantSignal(),response:event.response,
        chance:event.chance,attention:state.car.attention,hasFood:state.car.hasFood});
      if(event.response==='拍摄')describeEncounter('车停了下来，乘客举起手机，镜头转向猴子。',now);
      if(event.response==='经过')addEvent('汽车从猴子身边驶过。');
    } else if(event.type==='noticed') {
      describeEncounter('车里的游客回头看了一眼，车慢慢停下。',now);
    } else if(event.type==='returned') {
      if(state.encounters.length)state.encounters.at(-1).response='回看';
      describeEncounter('车倒了回来，游客举起手机对准猴子。',now);
    } else if(event.type==='photo') {
      describeEncounter('猴子一伸手，车里的游客按下了快门。',now);
    } else if(event.type==='feed') {
      if(state.encounters.length)state.encounters.at(-1).response='投喂';
      addEvent(event.final?'游客丢下第 5 份食物：香肠。这是这辆车的最后一次投喂。':event.continued?`游客看到猴子吃掉食物，又丢下一份${FOODS[event.item.type].name}。`:
        `车窗里丢下一份${FOODS[event.item.type].name}，游客停车拍摄。`);
    } else if(event.type==='leave')addEvent(event.reason==='food-dropped'?'猴子放下食物，游客结束拍摄并驶离。':
      event.reason==='final-eaten'?'猴子吃掉最后一份香肠，游客结束投喂并驶离。':
      event.reason==='final-timeout'?'最后一份香肠没有被吃掉，游客也结束投喂并驶离。':
      event.reason==='experience-ended'?'探索结束，车辆驶离。':'游客等了一会儿，结束拍摄后驶离。');
  }
  conditionHint.textContent=state.car.traffic.phase==='impact'?'车辆紧急制动中':state.car.traffic.phase==='waiting'?
    (state.car.response==='碰撞'?'车辆已停 · 司机正在观察猴子':'车辆已停 · 等待道路清空'):state.car.phase==='reversing'?'车辆正在倒回':
    state.car.phase==='observing'&&Number.isFinite(state.car.respondAt)?'车内游客正在拍摄 · 举手回应':state.car.filming?'游客正在拍摄':'';
  const settlingGrab=!!state.walker?.stolenItem || ['grab','trade'].includes(state.character.action?.kind);
  if(state.car.finished && (state.round<VEHICLE_RULES.maxEncounters || !settlingGrab)) {
    state.car=null;
    if(encountersComplete(state)) {
      state.nextEncounterAt=Infinity;
      addEvent(`第 ${VEHICLE_RULES.maxEncounters} 辆车已驶离，这次探索结束。`);
      finishCarEncounters();
    }
    else if(state.mode==='monkey'&&(!state.recording||state.round===1||state.round===3)){
      state.nextEncounterAt=Infinity;state.nextWalkerAt=now+2600;
    }
    else state.nextEncounterAt=now+2600;
  }
}
function finishCarEncounters() {
  if(state.recording?.visitorClip){beginReplay();return;}
  state.mode='ended';state.keys.clear();stopCamera();padRumble.stop();watchFeedback?.stop();
  $('#exhaustedPanel h2').textContent='探索结束';
  $('#exhaustedPanel p').textContent='这次没有留下游客拍到的片段。';
  $('#exhaustedReplay').hidden=true;$('#finishObservation').hidden=true;
  if(state.inputMode==='gamepad')$('#exhaustedRetry').textContent='重新尝试 · A';
  $('#exhaustedPanel').hidden=false;$('#exhaustedRetry').focus({preventScroll:true});
}
function beginReplay() {
  if(!['monkey','exhausted'].includes(state.mode))return;
  if(!state.recording?.visitorClip){
    ui.caption.textContent='游客拍到猴子后，就能回看这段动作。';
    state.captionUntil=performance.now()+3000;
    return;
  }
  const now=performance.now(),outgoing=sceneFrame(now);
  state.replayClip=state.recording.visitorClip;
  world.render(outgoing,now);
  state.orbitStartedAt=null;
  padRumble.stop();watchFeedback?.stop();cancelVoice();state.foodWarningUntil=0;showFoodWarning(now);
  state.mode='transition';state.keys.clear();state.nextEncounterAt=Infinity;stopCamera();
  state.replayPlaying=false;state.replayPreparing=false;state.replayReady=false;state.replayLoadFailed=false;
  state.replayTransition=new ReplayTransition({reducedMotion:prefersReducedMotion});
  state.replayTransition.begin(now);
  $('#hungerVignette').hidden=true;$('#app').inert=true;ui.replayPanel.inert=true;
  ui.phaseLabel.textContent='切换视角';
  const overlay=$('#replayTransition');overlay.hidden=false;overlay.dataset.stage='enter';
  $('#transitionStatus').textContent='';$('#transitionRetry').hidden=true;
  void overlay.offsetWidth;overlay.dataset.stage='cover';overlay.focus({preventScroll:true});
}
async function prepareReplay() {
  if(state.mode!=='transition'||state.replayPreparing)return;
  state.replayPreparing=true;state.replayLoadFailed=false;
  $('#transitionStatus').textContent='正在准备回放…';$('#transitionRetry').hidden=true;
  let prepared;
  try {
    replayWorld?.dispose();prepared=new ComicWorld(ui.replayCanvas,true);replayWorld=prepared;
    const clip=state.replayClip,frame=state.recording.frameAt(clip.start);
    if(clip.source==='car'){
      const visitor=await loadVisitorShot();
      if(state.mode!=='transition'||replayWorld!==prepared||prepared.disposed){visitor.dispose();return;}
      visitor.anchorX=worldX(frame.car.x);
      if(Number.isFinite(frame.car.returnX))visitor.returnPositions.set(frame.car.id,frame.car.returnX);
      prepared.scene.add(visitor.root);prepared.visitorShot=visitor;
    }
    await prepared.characterReady;
    if(state.mode!=='transition'||replayWorld!==prepared)return;
    if(!prepared.inkMonkey.loaded)throw new Error('Replay character did not load');
    $('#foodHud').hidden=true;$('#hungerHud').hidden=true;$('#exhaustedPanel').hidden=true;
    $('#finishObservation').hidden=true;$('#recordingStatus').hidden=true;
    const orbit=!prefersReducedMotion && clip.source==='car';
    ui.replayPanel.classList.toggle('orbit-intro',orbit);
    ui.replayPanel.hidden=false;setReplayView(orbit?'car':'phone');
    prepared.render({...frame,viewpoint:orbit?'car':'phone',orbitProgress:orbit?0:1,snap:true},clip.start*1000);
    state.replayTimeline = visitorClipTimeline(clip.duration);
    if(clip.source==='walker'||frame.car?.response==='拍摄')state.replayTimeline.cues=state.replayTimeline.cues.slice(0,1);
    state.replayDuration = state.replayTimeline.duration;
    $('#replayTime').textContent=`00:00 / ${formatTime(state.replayDuration)}`;
    $('#transitionStatus').textContent='';state.replayReady=true;world.dispose();
  } catch(error) {
    if(state.mode!=='transition'||(prepared&&replayWorld!==prepared))return;
    state.replayLoadFailed=true;
    $('#transitionStatus').textContent='回放画面未能加载，请重试。';$('#transitionRetry').hidden=false;
    console.error('Replay preparation failed:',error);
  } finally {state.replayPreparing=false;}
}
function updateReplayTransition(now) {
  if(state.mode!=='transition')return;
  const stage=state.replayTransition.update(now,state.replayReady);
  const overlay=$('#replayTransition');overlay.dataset.stage=stage;
  if(stage==='hold'&&!state.replayReady&&!state.replayLoadFailed)void prepareReplay();
  if(stage!=='complete')return;
  overlay.hidden=true;
  if(!prefersReducedMotion && state.replayClip.source==='car') {
    if(state.orbitStartedAt===null)state.orbitStartedAt=now;
    const progress=clamp((now-state.orbitStartedAt)/(1000*ORBIT_SECONDS),0,1);
    const sourceTime=state.replayClip.start;
    const frame=state.recording.frameAt(sourceTime);
    replayWorld.render({...frame,viewpoint:'car',orbitProgress:progress,snap:true},sourceTime*1000);
    if(progress<1)return;
  }
  ui.replayPanel.classList.remove('orbit-intro');
  ui.replayPanel.inert=false;ui.phaseLabel.textContent='游客视角';
  setReplayView('phone');
  state.mode='replay';startReplay();$('#replayPlay').focus({preventScroll:true});
}
function cancelVoice() {visitorVoice.stop();}
function syncReplayVoice(seek=false) {
  if(state.mode!=='replay'||!state.replayTimeline)return;
  visitorVoice.sync(state.replayTimeline,state.replayElapsed,{playing:state.replayPlaying,enabled:state.voiceEnabled,seek});
}
function setReplayView(view) {
  state.replayView=view;$('#replayStage').dataset.view=view;
  for(const button of $$('#viewChoices button'))button.setAttribute('aria-pressed',String(button.dataset.view===view));
  $('#visitorSpeaker').textContent=view==='phone'?'拍摄的游客':'车内的游客';
  replayWorld?.resize();
}
function formatTime(seconds) {
  const whole=Math.floor(seconds);return `${String(Math.floor(whole/60)).padStart(2,'0')}:${String(whole%60).padStart(2,'0')}`;
}
function startReplay() {
  cancelVoice();state.replayElapsed=0;state.replayPlaying=true;state.replayFinished=false;state.lineIndex=-1;state.replaySnap=true;
  state.lastTick=performance.now();
  visitorVoice.retry();
  ui.replayTitle.textContent=state.replayClip.source==='walker'?'路过的人停下了脚步':'车窗边的相遇';
  $('#visitorLine').textContent='';$('#replayPlay').textContent='暂停';
}
function updateReplay(seconds) {
  if(state.replayPlaying)state.replayElapsed=Math.min(state.replayDuration,visitorVoice.limitTime(state.replayTimeline,state.replayElapsed+seconds,state.voiceEnabled));
  const duration=state.replayDuration;
  const progress=clamp(state.replayElapsed/duration,0,1);
  const sourceTime=Math.min(state.replayClip.start+state.replayElapsed,state.replayClip.end);
  const frame=state.recording.frameAt(sourceTime);
  if(state.replayPlaying||state.replaySnap||replayWorld.lastTime!==sourceTime*1000||replayWorld.lastFrame?.viewpoint!==state.replayView) {
    replayWorld.render({...frame,viewpoint:state.replayView,viewProgress:progress,continuousReplay:true,snap:state.replaySnap},sourceTime*1000);
    state.replaySnap=false;
  }
  const seek=$('#replaySeek');
  seek.value=String(Math.round(progress*1000));
  seek.style.setProperty('--elapsed', `${progress*100}%`);
  $('#replayTime').textContent=`${formatTime(Math.min(state.replayElapsed,duration))} / ${formatTime(duration)}`;
  const lineIndex=state.replayTimeline.cues.filter(cue=>state.replayElapsed>=cue.start).length-1;
  if(lineIndex!==state.lineIndex) {
    state.lineIndex=lineIndex;
    $('#visitorLine').textContent=lineIndex<0?'':VISITOR_LINES[lineIndex].text;
  }
  if(state.replayElapsed>=duration&&state.replayPlaying) {
    state.replayElapsed=duration;state.replayPlaying=false;state.replayFinished=true;$('#replayPlay').textContent='重看';
  }
  syncReplayVoice();
}
function releasePad() {
  padClimbing=false;leftWaveUntil=rightWaveUntil=0;
  climbControls.clear();padInput.reset();padFrame=padInput.sample([]);padRumble.bind(null);
}
function padPulse(kind,now) {
  if(state.inputMode==='gamepad'&&padFrame?.ready&&!document.hidden&&document.hasFocus())void padRumble.play(kind,now);
}
async function testPadRumble() {
  if(!padSetup||!padRumble.motor)return;
  const motor=padRumble.motor;
  const result=await padRumble.play('test',performance.now());
  if(padSetup&&padRumble.motor===motor)$('#padTestStatus').textContent=result?
    (motor===macMotor?'USB 震动指令已写入手柄。':'浏览器已发送震动指令。'):(padRumble.error||'震动未完成，请再试一次。');
}
function pollPad(now,seconds) {
  let pads=[];
  const active=!document.hidden&&document.hasFocus();
  let unavailable=typeof navigator.getGamepads!=='function';
  if(active&&!unavailable) {
    try {pads=navigator.getGamepads();} catch {unavailable=true;}
  }
  padFrame=padInput.sample(pads,now);
  const {pad,ready,pressed,held,move,look}=padFrame;
  if(padFrame.changed){padClimbing=false;leftWaveUntil=rightWaveUntil=0;climbControls.clear();}
  if(!padSetup&&state.mode==='monkey'&&pressed[3]) {
    const c=state.character;
    if(padClimbing)padClimbing=false;
    else if(!c.action&&!c.jump&&now>=state.impactUntil&&(c.perch||nearestPerch(c,state.car)))padClimbing=true;
  }
  if(macMotor&&active)void macMotor.refresh(now);
  const motor=macMotor?(active&&macMotor.available&&(pad||padSetup)?macMotor:null):rumbleMotor(pad);
  if(padFrame.changed||(macMotor&&motor!==padRumble.motor)) {
    padRumble.bind(motor);
    $('#padTestStatus').textContent='';
  }
  const rumble=!!padRumble.motor&&!padRumble.failed;
  if(padSetup) {
    const device=$('#padDevice'),help=$('#padHelp'),feedback=$('#padMotorState');
    const detected=!!pad||!!macMotor?.available;
    const label=!active?'等待启用':unavailable?'无法读取手柄':ready?'手柄已连接':detected?'已检测到手柄':'等待连接';
    let instruction='连接手柄，点一下页面，再按 A 并松开。';
    if(!active)instruction='请点一下页面，让游戏接收手柄输入。';
    else if(unavailable)instruction='请在 Edge 或 Chrome 打开本机游戏。';
    else if(ready)instruction=padRumble.motor?'按 A 开始游玩，或先按 Y 试试震动。':'按手柄 A 或点击下方按钮开始游玩。';
    else if(pad)instruction='松开按键，并让两侧摇杆回中。';
    else if(Array.from(pads).some(Boolean))instruction='请连接支持标准 Xbox 按键映射的手柄。';
    else if(detected)instruction='按一下手柄 A 键并松开，启用游戏输入。';
    const motorLabel=macMotor?macMotor.message.replace('（045e:02ea）',''):ready?(rumble?'支持双马达震动':'当前连接仅支持按键和摇杆'):'';
    if(device.textContent!==label)device.textContent=label;
    if(device.dataset.ready!==String(ready))device.dataset.ready=String(ready);
    if(help.textContent!==instruction)help.textContent=instruction;
    if(feedback.textContent!==motorLabel)feedback.textContent=motorLabel;
    $('#padStart').disabled=!ready;$('#padTest').disabled=!padRumble.motor||(!ready&&!macMotor);
    if(pressed[1])closePadSetup();
    else if(pressed[3]&&padRumble.motor)void testPadRumble();
    else if(pressed[0])void requestStart('gamepad');
    return;
  }
  let status;
  if(!active)status='点一下游戏页面以启用手柄';
  else if(unavailable)status='此页面无法读取手柄，请在 Chrome 打开本机游戏';
  else if(!pad)status=Array.from(pads).some(Boolean)?'此设备未提供标准 Xbox 按键映射':'等待 Xbox 手柄 · 连接后按任意键';
  else if(!ready)status='已检测到手柄 · 松开按键并回中摇杆';
  else status='手柄已连接 · '+(rumble?'可用双马达震动':'当前连接仅支持输入');
  if(macMotor&&active)status=(ready?'手柄输入已连接':'按手柄 A 并松开以连接游戏输入')+' · '+macMotor.message;
  if(ready&&state.mode==='monkey') {
    if(state.character.jump)status+=' · 正在跳下';
    else if(padClimbing)status+=' · 攀爬中 · 左摇杆上下，Y 退出';
    else if(padInput.waitForMoveRelease)status+=' · 左摇杆回中后可行走';
    else if(state.character.climbMove)status+=' · 悬停中，按 Y 继续攀爬';
    else status+=state.character.perch?' · 走出边缘可跳下，按 Y 可下爬':' · 靠近可攀爬处按 Y';
  }
  const label=$('#padStatus');
  if(label.textContent!==status)label.textContent=status;
  if(state.mode==='replay') {
    if(pressed[0])$('#replayPlay').click();
    if(pressed[2])$('#replayRewind').click();
    return;
  }
  if(state.mode==='ended'&&pressed[0])$('#exhaustedRetry').click();
  if(state.mode==='transition'&&state.replayLoadFailed&&pressed[0])void prepareReplay();
  if(pressed[9]&&['monkey','exhausted'].includes(state.mode)){
    if(state.recording)beginReplay();
    else startObservation();
    return;
  }
  if(state.mode!=='monkey')return;
  if(look.x||look.y)world.rotateView(-look.x*2.35*seconds,look.y*1.25*seconds);
  const keys=new Set();
  const modifier=held[6];
  if(held[4])keys.add(modifier?'leftBend':'leftRaise');
  if(held[5])keys.add(modifier?'rightBend':'rightRaise');
  if(held[12])keys.add(modifier?'spread':'bothRaise');
  if(held[13])keys.add(modifier?'bow':'crouch');
  if(held[14])keys.add(modifier?'reach':'leftReach');
  if(held[15])keys.add(modifier?'still':'rightReach');
  const c=state.character;
  if(c.action||c.jump||c.climbMove||now<state.impactUntil)leftWaveUntil=rightWaveUntil=0;
  else {
    if(padFrame.leftTap&&state.food.held?.hand!=='left')leftWaveUntil=now+1450;
    if(padFrame.rightTap&&state.food.held?.hand!=='right')rightWaveUntil=now+1450;
  }
  const waveLeft=now<leftWaveUntil&&state.food.held?.hand!=='left';
  const waveRight=now<rightWaveUntil&&state.food.held?.hand!=='right';
  if(waveLeft)keys.add('leftRaise');
  if(waveRight)keys.add('rightRaise');
  state.pose=poseFromKeys(keys);
  state.pose.waveLeft=waveLeft;state.pose.waveRight=waveRight;
  const moving=!padClimbing&&!!(move.x||move.y);
  state.pose.motion.active||=moving;
  setSignal('approach',!padClimbing&&move.y<0);
  setSignal('reach',state.pose.leftArm!=='rest'||state.pose.rightArm!=='rest');
  setSignal('still',keys.has('still'));
  if(moving||keys.size||look.x||look.y)markInteraction(now);
  if(pressed[11])switchGrabTarget(now);
  if(pressed[0]&&!held[3])primaryItemAction();
  else if(pressed[2])sniffFood(now);
  else if(pressed[1])dropFood(now);
}
function tick(now) {
  if (!ui.entry.hidden) {
    if(padSetup)pollPad(now,0);
    return;
  }
  const elapsedSeconds = Math.max(0,(now-state.lastTick)/1000);
  state.lastTick = Math.max(state.lastTick,now);
  const seconds = Math.min(.1,elapsedSeconds);
  if(state.inputMode==='gamepad')pollPad(now,seconds);
  if(state.mode==='replay') {
    updateReplay(elapsedSeconds);
    return;
  }
  const keys=state.keys.frameKeys();
  updateKeyboardInput(keys,now);
  updateCharacter(now,seconds,keys);updateEncounter(now,seconds);updateFood(now);sampleFrame(now);updateHunger(now,seconds);updateObservationCopy();
  if(state.mode!=='replay'&&state.mode!=='transition')world.render(state.mode==='idle'?{x:.76,...restingPose()}:sceneFrame(now),now);
  showFoodTarget();showClimbControl(now);
  if(state.inputMode==='camera'&&state.mode==='monkey') {
    const status=navigationStatus(state.navigation,now);
    if(ui.navigationStatus.textContent!==status)ui.navigationStatus.textContent=status;
  }
  updateReplayTransition(now);
}
function runFrame(now) {
  try { tick(now); }
  catch(error) {
    const message=String(error?.stack||error);
    if(message!==lastRuntimeError)console.error('Scene update failed:',error);
    lastRuntimeError=message;
    // A failed input/UI update must not erase the scene itself.
    if(state.mode!=='replay'&&state.mode!=='transition')world.render(sceneFrame(),now);
    $('#sceneError').hidden=false;$('#sceneError').textContent='运行遇到问题，请重新加载页面。';
  }
}
function animationFrame(now) {
  lastAnimationAt=performance.now();runFrame(now);requestAnimationFrame(animationFrame);
}
// Some embedded views suspend animation callbacks during panel/tab transitions.
const frameWatchdog=setInterval(()=>{
  const now=performance.now();if(now-lastAnimationAt>180)runFrame(now);
},50);
const keyboardBindings={
  KeyW:'approach', KeyS:'retreat', KeyA:'left', KeyD:'right',
  ArrowUp:'approach', ArrowDown:'retreat', ArrowLeft:'left', ArrowRight:'right',
  ShiftLeft:'run', ShiftRight:'run', Space:'reach',
  KeyU:'leftRaise', KeyO:'rightRaise', KeyI:'bothRaise', KeyK:'still',
  KeyQ:'leftReach', KeyE:'rightReach', KeyC:'crouch', KeyZ:'leftBend', KeyX:'rightBend',
  KeyT:'spread', KeyB:'bow', KeyJ:'turnLeft', KeyL:'turnRight',
};
$('#optionalWatch').addEventListener('click',chooseWatch);
$('#skipWatch').addEventListener('click',skipWatch);
$('#gamepadChoice').addEventListener('click',openPadSetup);
$('#padBack').addEventListener('click',closePadSetup);
$('#padTest').addEventListener('click',testPadRumble);
$('#padStart').addEventListener('click',()=>requestStart('gamepad'));
ui.cameraStart.addEventListener('click',()=>requestStart('camera'));
ui.keyboardStart.addEventListener('click',()=>requestStart('keyboard'));
$('#watchTestButton').addEventListener('click',()=>watchCheck?.sendPulse());
$('#watchConfirmButton').addEventListener('click',()=>watchCheck?.confirm());
$('#resetButton').addEventListener('click',()=>location.reload());
$('#startObservation').addEventListener('click',startObservation);
$('#finishObservation').addEventListener('click',beginReplay);
$('#exhaustedReplay').addEventListener('click',beginReplay);
$('#transitionRetry').addEventListener('click',()=>void prepareReplay());
$('#exhaustedRetry').addEventListener('click',()=>location.reload());
const fieldNotes = $('#fieldNotes');
const keyHelp = $('#keyboardHelp');
const keyToggle = $('#keyboardHelpToggle');
function showKeyHelp(open) {
  keyHelp.hidden = !open;
  keyToggle.setAttribute('aria-expanded', String(open));
}
function closeNotes() {
  fieldNotes.open = false;
  fieldNotes.querySelector('summary').focus();
}
$('#closeNotes').addEventListener('click', closeNotes);
keyToggle.addEventListener('click', () => showKeyHelp(keyHelp.hidden));
fieldNotes.addEventListener('toggle', () => { if (fieldNotes.open) showKeyHelp(false); });
document.addEventListener('pointerdown', event => {
  if (!fieldNotes.contains(event.target)) fieldNotes.open = false;
  if (!ui.manualControls.contains(event.target)) showKeyHelp(false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (fieldNotes.open) closeNotes();
  if (!keyHelp.hidden) {
    showKeyHelp(false);
    keyToggle.focus();
  }
});
// Delegate to the panel so a restored WebGL canvas also supports dragging.
const scenePanel=$('.scene-panel');
let sceneDrag=null;
scenePanel.addEventListener('pointerdown',event=>{
  if(state.mode!=='monkey'||event.target.id!=='sceneCanvas'||sceneDrag)return;
  const steer=event.pointerType==='mouse'&&(event.button===2||(event.button===0&&event.ctrlKey));
  if(!steer&&event.button!==0)return;
  sceneDrag={id:event.pointerId,x:event.clientX,y:event.clientY,steer,buttonMask:event.button===2?2:1};
  world.draggingView=!steer;
  scenePanel.setPointerCapture(event.pointerId);
});
scenePanel.addEventListener('contextmenu',event=>{
  if(state.mode==='monkey'&&(sceneDrag?.steer||event.target.id==='sceneCanvas'))event.preventDefault();
});
function finishSceneDrag() {
  if(!sceneDrag)return;
  const id=sceneDrag.id;
  sceneDrag=null;world.draggingView=false;
  if(scenePanel.hasPointerCapture(id))scenePanel.releasePointerCapture(id);
}
scenePanel.addEventListener('pointermove',event=>{
  if(sceneDrag?.id!==event.pointerId)return;
  if(state.mode!=='monkey'||!(event.buttons&sceneDrag.buttonMask)){finishSceneDrag();return;}
  const dx=sceneDrag.x-event.clientX,dy=event.clientY-sceneDrag.y;
  sceneDrag.x=event.clientX;sceneDrag.y=event.clientY;
  if(!sceneDrag.steer){world.rotateView(dx*.008,dy*.005);return;}
  const c=state.character,now=performance.now();
  if(!dx||c.action||c.climbMove||c.jump||padClimbing||now<state.impactUntil)return;
  const turn=dx*.006;
  c.yaw+=turn;c.moveYaw=c.yaw;
  if(world.freeAzimuth!==null)world.rotateView(turn);
  markInteraction(now);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])scenePanel.addEventListener(type,event=>{
  if(sceneDrag?.id===event.pointerId)finishSceneDrag();
});
window.addEventListener('blur',finishSceneDrag);
for(const [button,direction] of [[$('#climbControl'),1],[$('#climbDown'),-1]]) {
  button.addEventListener('pointerdown',event=>{
    if(event.button!==0||button.disabled)return;
    button.setPointerCapture(event.pointerId);
    climbControls.set('pointer'+event.pointerId,direction,performance.now());
  });
  const release=event=>climbControls.set('pointer'+event.pointerId,0,performance.now());
  for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,release);
  // Native keyboard and assistive activation fires a click without a pointer.
  button.addEventListener('click',event=>{if(event.detail===0)climbControls.tap(direction);});
}
$('#foodAction').addEventListener('click',primaryItemAction);
$('#switchGrabTarget').addEventListener('click',()=>switchGrabTarget());
$('#sniffFood').addEventListener('click',()=>sniffFood());
$('#dropFood').addEventListener('click',()=>dropFood());
window.addEventListener('keydown',event=>{
  if(state.mode!=='monkey'||event.repeat||(event.target instanceof Element&&(event.target.matches('input,textarea,select')||event.target.isContentEditable)))return;
  if(event.code==='KeyP'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!state.recording){event.preventDefault();startObservation();return;}
  if(keyboardTest&&event.key==='Enter'&&!$('#finishObservation').disabled&&!event.target.closest?.('button,a,summary')) {
    event.preventDefault();beginReplay();return;
  }
  if(event.code==='KeyV')switchGrabTarget();
  if(event.key.toLowerCase()==='f'){event.preventDefault();primaryItemAction();}
  if(event.key==='Shift'&&climbControls.sources.has('keyboard'))climbControls.set('keyboard',-1,performance.now());
  if(event.key.toLowerCase()==='h'){event.preventDefault();climbControls.set('keyboard',event.shiftKey?-1:1,performance.now());}
  if(event.key.toLowerCase()==='g'){event.preventDefault();sniffFood();}
  if(event.key.toLowerCase()==='r'){event.preventDefault();dropFood();}
});
for(const button of $$('#manualControls button[data-control]')) {
  button.addEventListener('pointerdown',event=>{if(state.mode!=='monkey')return;event.preventDefault();button.setPointerCapture(event.pointerId);state.keys.press(button.dataset.control);button.classList.add('pressed');});
  const release=()=>{state.keys.release(button.dataset.control);button.classList.remove('pressed');};
  button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);
}
window.addEventListener('keydown',event=>{if(state.inputMode!=='keyboard'||state.mode!=='monkey'||(event.target instanceof Element&&(event.target.matches('input,textarea,select')||event.target.isContentEditable)))return;const control=keyboardBindings[event.code];if(!control||(event.code==='Space'&&event.target.closest?.('button,a,summary')))return;event.preventDefault();state.keys.press(control,event.code);});
window.addEventListener('keyup',event=>{
  if(event.key.toLowerCase()==='h')climbControls.set('keyboard',0,performance.now());
  if(event.key==='Shift'&&!event.shiftKey&&climbControls.sources.has('keyboard'))climbControls.set('keyboard',1,performance.now());
});
window.addEventListener('keyup',event=>{const control=keyboardBindings[event.code];if(control)state.keys.release(control,event.code);});
window.addEventListener('blur',()=>{state.keys.clear();releasePad();});
$('#replayPlay').addEventListener('click',()=>{if(state.replayFinished){startReplay();return;}state.replayPlaying=!state.replayPlaying;state.lastTick=performance.now();$('#replayPlay').textContent=state.replayPlaying?'暂停':'播放';syncReplayVoice();});
$('#replayRewind').addEventListener('click',startReplay);
$('#replaySeek').addEventListener('input',event=>{state.lastTick=performance.now();state.replayElapsed=Number(event.target.value)/1000*state.replayDuration;state.replayFinished=false;state.lineIndex=-2;state.replaySnap=true;$('#replayPlay').textContent=state.replayPlaying?'暂停':'播放';syncReplayVoice(true);});
for(const button of $$('#viewChoices button'))button.addEventListener('click',()=>setReplayView(button.dataset.view));
$('#voiceToggle').addEventListener('click',()=>{if(state.voiceEnabled&&visitorVoice.blocked)visitorVoice.retry();else state.voiceEnabled=!state.voiceEnabled;renderVoiceToggle();syncReplayVoice(true);});
$('#replayRestart').addEventListener('click',()=>location.reload());
$('#fullscreenButton').addEventListener('click',()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();});
window.addEventListener('resize',()=>{world.resize();replayWorld?.resize();});
window.addEventListener('pagehide',event=>{
  releasePad();watchCheck?.stop();watchCheck?.invalidate();
  state.foodWarningUntil=0;showFoodWarning(performance.now());
  watchFeedback?.stop(true);
  cancelVoice();
  if(event.persisted)return;
  visitorAudioURLs.forEach(url=>URL.revokeObjectURL(url));
  clearInterval(frameWatchdog);stopCamera();world.dispose();replayWorld?.dispose();
});
document.addEventListener('visibilitychange',()=>{
  if(state.mode==='replay')state.lastTick=performance.now();
  if(document.hidden){releasePad();state.navigation.reset();state.navigationPoseValid=false;state.foodWarningUntil=0;showFoodWarning(performance.now());}
});
window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  if(watchRequested&&(state.mode==='idle'||state.mode==='calibrating'))watchCheck?.start();
  state.lastTick=performance.now();world.resize();replayWorld?.resize();runFrame(state.lastTick);
});
function drawPoseOverlay(landmarks) {
  const width=ui.video.videoWidth||960,height=ui.video.videoHeight||720;
  if(poseCanvas.width!==width)poseCanvas.width=width;
  if(poseCanvas.height!==height)poseCanvas.height=height;
  poseContext.clearRect(0,0,poseCanvas.width,poseCanvas.height);poseContext.strokeStyle='#eeb868';poseContext.lineWidth=4;
  if(state.mode==='monkey')drawNavigationZones();
  for(const [a,b] of [[11,12],[11,13],[13,15],[12,14],[14,16],[15,19],[15,17],[16,20],[16,18],[11,23],[12,24],[23,24]]) {
    if((landmarks[a]?.visibility??0)<.45||(landmarks[b]?.visibility??0)<.45)continue;
    poseContext.beginPath();poseContext.moveTo(landmarks[a].x*poseCanvas.width,landmarks[a].y*poseCanvas.height);poseContext.lineTo(landmarks[b].x*poseCanvas.width,landmarks[b].y*poseCanvas.height);poseContext.stroke();
  }
  for(const [side,hand] of Object.entries(state.hands)) {
    if(performance.now()-hand.seen>250)continue;
    drawHandSkeleton(poseContext,hand.points,p=>[p.x*poseCanvas.width,p.y*poseCanvas.height],side==='left'?'#6bd4bd':'#efac62',4,5);
  }
}
function drawNavigationZones() {
  const {width,height}=poseCanvas,ctx=poseContext;
  const w=width/3,nav=state.navigation;
  ctx.save();
  // Render in the same mirrored space that the player sees.
  ctx.translate(width,0);ctx.scale(-1,1);
  for(const [i,label] of ['左','中','右'].entries()) {
    const active=nav.candidate&&(i===1||(i===0&&nav.candidate==='left')||(i===2&&nav.candidate==='right'));
    if(active) {
      ctx.fillStyle=nav.command?'rgba(77,215,164,.26)':'rgba(246,191,91,.22)';
      ctx.fillRect(i*w,0,w,height);
    }
    ctx.font='bold '+Math.round(height*.12)+'px sans-serif';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle='#263a34';ctx.fillStyle='white';
    ctx.strokeText(label,(i+.5)*w,height*.16);ctx.fillText(label,(i+.5)*w,height*.16);
  }
  // Scale the two-tone boundaries with the frame so they survive preview downsampling.
  for(const x of [w,2*w]) {
    ctx.fillStyle='#20332c';
    ctx.fillRect(x-width*.011,0,width*.022,height);
    ctx.fillStyle='#fffbea';
    ctx.fillRect(x-width*.005,0,width*.010,height);
  }
  for(const hand of Object.values(state.hands)) {
    if(hand.spreadSeen!==hand.seen||performance.now()-hand.seen>FRAME_TIMEOUT_MS)continue;
    ctx.beginPath();ctx.arc((1-hand.center.x)*width,hand.center.y*height,height*.023,0,Math.PI*2);
    ctx.fillStyle='white';ctx.strokeStyle='#17694e';ctx.lineWidth=4;ctx.fill();ctx.stroke();
  }
  ctx.restore();
}
function drawHandSkeleton(context,points,map,color,width=3,radius=4) {
  context.strokeStyle=color;context.fillStyle=color;context.lineWidth=width;
  for(const [a,b] of HAND_EDGES){context.beginPath();context.moveTo(...map(points[a]));context.lineTo(...map(points[b]));context.stroke();}
  for(const p of points){context.beginPath();context.arc(...map(p),radius,0,Math.PI*2);context.fill();}
}
function drawHandDetail() {
  const canvas=$('#handDetail'),context=canvas.getContext('2d');context.clearRect(0,0,canvas.width,canvas.height);
  const now=performance.now(),entries=Object.entries(state.hands).filter(([,h])=>now-h.seen<250);
  $('#handTrackingStatus').textContent=!state.handReady?'手指识别暂不可用，可用 F / R 或按钮':entries.length?
    ['left','right'].map(side=>{const h=entries.find(([s])=>s===side)?.[1];return `${side==='left'?'左':'右'}手：${!h?'未入镜':h.fist?'握拳':h.spread?'张开':'自然'}`;}).join(' · '):'手指识别已就绪 · 请露出完整手掌';
  for(const [i,[side,hand]] of entries.entries()) {
    const points=hand.points,aspect=ui.video.videoWidth/ui.video.videoHeight||4/3;
    const xs=points.map(p=>p.x*aspect),ys=points.map(p=>p.y);
    const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
    const size=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys),.04);
    const width=canvas.width/entries.length,scale=Math.min(width-44,canvas.height-44)/size;
    const map=p=>[width*(i+.5)-(p.x*aspect-cx)*scale,(canvas.height-22)/2+(p.y-cy)*scale];
    drawHandSkeleton(context,points,map,side==='left'?'#408f7b':'#bd803d');
    context.font='20px system-ui';context.textAlign='center';context.fillStyle='#476047';
    context.fillText(`${side==='left'?'左手':'右手'} · ${hand.fist?'握拳':hand.spread?'张开':'自然'}`,width*(i+.5),canvas.height-7);
  }
}
// Draw synchronously: the first scene must not depend on an animation callback.
runFrame(performance.now());
requestAnimationFrame(animationFrame);
