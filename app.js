import { ComicWorld } from './world.js?v=36';
import { ACTION_LABELS, ENERGY, energyAfter, energyWithFood, redIntensity, poseFromKeys, actionOf } from './mechanics.mjs?v=8';
import { ContinuousRecording } from './recording.mjs?v=28';
import {PoseMotion,reliablePoint,classifyArm,median,motionDifference} from './motion.mjs?v=8';
import {headFeatures,headReference,HeadDistance} from './head-control.mjs?v=9';
import {FoodInventory, FOODS, shouldVibrate, MEAT_PENALTY, healthAfterMeat} from './food.mjs?v=30';
import {VehicleEncounter,VEHICLE_RULES,encounterDue} from './vehicle-encounter.mjs?v=33';
import {VehicleFoodPlan} from './vehicle-food-plan.mjs?v=33';
import {matchHands,HAND_EDGES,FINGERS} from './hand-motion.mjs?v=13.1';
import {HandFoodGesture,mouthPosition,nosePosition} from './hand-gestures.mjs?v=29';
import {WatchFeedback} from './watch-feedback.mjs?v=30';
import {WatchPreflight} from './watch-preflight.mjs?v=20';
import {CharacterMotion,HORIZONTAL_SPEED_SCALE} from './character-motion.mjs?v=28';
import {encountersComplete,ReplayTransition} from './replay-transition.mjs?v=33';
import {ORBIT_SECONDS,loadVisitorShot} from './visitor-shot.js?v=36';
import {VISITOR_LINES,visitorTimeline,ReplayVoice} from './replay-voice.mjs?v=41';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const ui = {
  canvas:$('#sceneCanvas'), video:$('#cameraVideo'), entry:$('#entryScreen'), startStatus:$('#startStatus'),
  cameraStart:$('#cameraStartButton'), keyboardStart:$('#keyboardStartButton'), trackingChip:$('#trackingChip'),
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
  mode:'idle',inputMode:null,round:0,playerX:.27,playerTargetX:.27,
  signals:{still:false,approach:false,reach:false},pose:restingPose(),keys:new Set(),recentFrames:[],
  lastFrameSampleAt:0,encounters:[],eventSerial:0,car:null,nextEncounterAt:Infinity,lastTick:performance.now(),
  poseLandmarker:null,mediaStream:null,lastVideoTime:-1,lastInferenceAt:0,inferenceBusy:false,
  baselineShoulder:null,calibrationSamples:[],lastBodyCenter:null,lastMovementAt:0,lastPoseAt:0,
  centerSamples:[],baselineCenterX:.5,health:100,lastInteractionAt:0,engaged:false,foodSerial:0,
  verticalSamples:[],noseSamples:[],baselineCenterY:.4,baselineNose:-.6,motionTracker:new PoseMotion(),inferencePeriod:45,poseModel:'full',
  cameraOriginMotion:null,cameraMotionChanged:false,
  headSamples:[],headReference:null,headDistance:new HeadDistance(),
  recording:null,replayElapsed:0,replayPlaying:true,replayFinished:false,replayView:'car',lineIndex:-1,voiceEnabled:true,replaySnap:false,
  orbitStartedAt:null,transitionFrame:null,replayTransition:null,replayPreparing:false,replayReady:false,replayLoadFailed:false,
  food:new FoodInventory(),foodPlan:new VehicleFoodPlan(),foodGesture:new HandFoodGesture(),foodTargetId:null,
  foodWarningUntil:0,
  handWorker:null,handReady:false,handBusy:false,lastHandRequestAt:0,hands:{},handOrigin:{},handMotionChanged:false,
  poseLandmarks:null,character:new CharacterMotion(),characterZOffset:0,cameraPositionOffsetX:0,actionOrigin:null,
};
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
  if (!step.hidden) return;
  for (const panel of [$('#watchPreflight'), $('#inputStep'), $('#calibrationStep')]) panel.hidden = panel !== step;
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
  const readyToPlay=!watchCheck||view.passed;
  ui.cameraStart.disabled=ui.keyboardStart.disabled=!startupReady||startPending||!readyToPlay;
  if(state.mode==='calibrating'&&!readyToPlay) {
    stopCamera();
    state.mode='idle';startPending=false;
  }
  if(state.mode==='idle'&&!startPending&&startupReady) {
    showSetupStep(readyToPlay?'inputStep':'watchPreflight');
    ui.phaseLabel.textContent=readyToPlay?'准备进入':'连接手表';
    if(!readyToPlay)startNotice='';
    if(ui.startStatus.textContent!==startNotice)ui.startStatus.textContent=startNotice;
  }
}
export function enableStartup({watchBridge}) {
  $('#watchStatus').hidden=!watchBridge;
  for(const note of $$('[data-watch-only]'))note.hidden=!watchBridge;
  if(watchBridge) {
    watchCheck=new WatchPreflight({onChange:renderSetup});
    watchFeedback=new WatchFeedback((label,connected)=>{
      $('#watchStatus').textContent=label;
      $('#watchStatus').dataset.connected=String(connected);
    });
  }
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
  renderSetup();watchCheck?.start();
}
async function requestStart(inputMode) {
  if(startPending||state.mode!=='idle')return;
  visitorVoice.prime();
  startPending=true;startNotice='';renderSetup();
  if(watchCheck&&!await watchCheck.verify()) {startPending=false;renderSetup();return;}
  if(inputMode==='camera')await startCameraExperience();
  else startExperience('keyboard');
}
const signalMeta = {
  still:{label:'停留',element:$('#signalStill')},approach:{label:'靠近',element:$('#signalApproach')},
  reach:{label:'手臂动作',element:$('#signalReach')},
};
function setSignal(name,active) { state.signals[name]=active;signalMeta[name].element.classList.toggle('active',active); }
function bodyFrame() {
  const hands=Object.fromEntries(Object.entries(state.hands).filter(([,h])=>performance.now()-h.seen<300)
    .map(([side,h])=>[side,{fingers:h.fingers}]));
  return {x:state.character.x/12+.5,character:state.character.snapshot(),...state.signals,...state.pose,hands,handMotion:state.handMotionChanged,health:state.health,captureReady:!!state.character.action||state.inputMode!=='camera'||state.cameraMotionChanged||state.handMotionChanged};
}
function sceneFrame(now=performance.now()) {
  const frame=bodyFrame();
  if(state.car)frame.car=state.car.snapshot();
  return {...frame,...state.food.snapshot(now),nearFoodID:state.foodTargetId,foodProgress:state.foodGesture.progress};
}
function foodTarget(now) {
  return state.food.held?null:state.food.nearest(state.character.x/12+.5,state.character.z,now,{
    camera:state.inputMode==='camera',preferredId:state.foodTargetId,locked:state.foodGesture.progress>0,
  });
}
function basePlayerZ() {
  const d=Number.isFinite(state.pose.roadDistance)?state.pose.roadDistance:state.pose.retreat?-1:state.signals.approach?1:0;
  return 3.35-d*(d>0?1.1:.95);
}
function playerZ(){return clamp(basePlayerZ()+state.characterZOffset,2.2,5.7);}
function startFoodAction(kind,item,hand,now) {
  if(state.mode!=='monkey'||state.character.action)return false;
  if(!state.character.begin(kind,item,hand,now))return false;
  state.actionOrigin={x:state.character.x/12+.5};
  markInteraction(now);state.foodGesture.cancel();return true;
}
function pickupFood(now=performance.now(),hand='right') {
  if(state.mode!=='monkey'||state.character.action)return;
  const target=state.food.ground.find(f=>f.id===state.foodTargetId)??foodTarget(now);
  if(target)startFoodAction('pick',target,hand,now);
}
function eatFood(now=performance.now()) {
  const held=state.food.held;if(held)startFoodAction('eat',held,held.hand,now);
}
function sniffFood(now=performance.now()) {
  const held=state.food.held;if(held)startFoodAction('sniff',held,held.hand,now);
}
function dropFood(now=performance.now()) {
  const held=state.food.held;if(held)startFoodAction('drop',held,held.hand,now);
}
function updateCharacter(now) {
  if(state.mode!=='monkey')return;
  const wasActing=!!state.character.action;
  const visitorX=state.car?(state.car.x-.5)*12-.38:state.character.x;
  const event=state.character.update(now,{x:(state.playerX-.5)*12,z:playerZ(),held:!!state.food.held,
    tracked:state.inputMode==='camera',facing:{x:visitorX,z:.76}});
  if(wasActing) {
    state.playerX=state.character.x/12+.5;state.playerTargetX=state.playerX;
    state.characterZOffset=state.character.z-basePlayerZ();
    if(!state.character.action&&state.actionOrigin) {
      state.cameraPositionOffsetX+=state.playerX-state.actionOrigin.x;state.actionOrigin=null;
    }
  }
  if(event?.type!=='contact')return;
  if(event.kind==='pick') {
    const item=state.food.pick(state.character.x/12+.5,state.character.z,now,{camera:true,targetId:event.item.id,hand:event.hand});
    if(item){state.foodTargetId=null;addEvent(`${event.hand==='left'?'左':'右'}手捡起${FOODS[item.type].name}。`);}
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
    const before=state.health;state.health=healthAfterMeat(before);
    state.foodWarningUntil=now+MEAT_PENALTY.warningMs;
    const damage=Math.round(before-state.health);
    $('#foodGain').textContent=`−${damage}`;$('#foodGain').dataset.kind='damage';
    const hud=$('#hungerHud');hud.classList.remove('recovered','damaged');void hud.offsetWidth;hud.classList.add('damaged');
    $('#foodWarningDetail').textContent=`吃下香肠 · 体力 −${damage}`;
    addEvent(`吃下香肠，体力减少 ${damage}，触觉警告持续 5 秒。`);
    showEnergy();
    if(state.health<=0)exhaustExperience(now);
  } else {
    receiveFood();addEvent(`吃掉${FOODS[item.type].name}，体力恢复。`);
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
  const item=state.food.drop(state.character.x/12+.5,state.character.z,now,{origin:world.handWorldPosition(hand)});if(!item)return;
  state.car?.dropped(item);
  markInteraction(now);addEvent(`放下${FOODS[item.type].name}。`);state.foodGesture.cancel();
  updateFood(now);
}
function updateFood(now) {
  const active=state.mode==='monkey'&&!document.hidden&&(state.inputMode!=='camera'||now-state.lastPoseAt<700);
  const held=state.food.held;
  const busy=!!state.character.action;
  const nearby=busy&&state.character.action.kind==='pick'?state.food.ground.find(f=>f.id===state.character.action.item.id):foodTarget(now);state.foodTargetId=nearby?.id??null;
  const camera=state.inputMode==='camera';
  if(camera&&!busy) {
    const result=state.foodGesture.update({now,active,hands:state.hands,targetId:state.foodTargetId,held,
      mouth:now-state.lastPoseAt<250?mouthPosition(state.poseLandmarks,ui.video.videoWidth/ui.video.videoHeight||4/3):null,
      nose:now-state.lastPoseAt<250?nosePosition(state.poseLandmarks,ui.video.videoWidth/ui.video.videoHeight||4/3):null});
    if(result?.action==='pick'){pickupFood(now,result.hand);return;}
    if(result?.action==='drop'){dropFood(now);return;}
    if(result?.action==='eat'){eatFood(now);return;}
    if(result?.action==='sniff'){sniffFood(now);return;}
  }
  $('#heldFoodName').textContent=held?`${held.hand==='left'?'左':'右'}手 · ${FOODS[held.type].name}`:'空手';
  $('#nearFoodName').textContent=held?(shouldVibrate(held)?'不喜欢的食物 · 双手张开丢弃':'双手握拳靠近嘴部吃掉'):
    nearby?`已选中：${FOODS[nearby.type].name}`:camera?'左右移动，靠近落地食物':'用 ← → 移动，靠近落地食物';
  $('#foodGestureHint').hidden=!camera;
  const handsVisible=Object.values(state.hands).some(h=>now-h.seen<250);
  const actionText={pick:'保持握拳，正在拾取',drop:'保持双手张开，正在丢弃',eat:'保持双拳在嘴前，正在吃掉',sniff:'保持单拳在鼻前，准备闻一下'};
  $('#foodGestureHint').textContent=!active?'请让双肩进入镜头':!handsVisible?'让完整的手进入镜头':state.foodGesture.progress>0?
    `${actionText[state.foodGesture.action]}… ${Math.round(state.foodGesture.progress*100)}%`:held?'任意单拳到鼻前：闻一下；双拳到嘴前：吃掉；双手张开：丢弃':'左手握拳用左手捡，右手握拳用右手捡';
  $('#foodAction').textContent=busy?({pick:'正在拾取…',eat:'正在吃掉…',drop:'正在放下…',sniff:'正在闻…'}[state.character.action.kind]):held?'吃掉 · F':'拾取 · F';
  $('#foodAction').disabled=!active||busy||(!held&&!nearby);
  $('#sniffFood').disabled=!active||busy||!held;
  $('#sniffFood').textContent=state.character.action?.kind==='sniff'?'正在闻…':'闻一下 · G';
  $('#dropFood').disabled=!active||busy||!held;
  const warning=showFoodWarning(now);
  watchFeedback?.setHeld(held,active||warning,warning);
}
function showFoodTarget() {
  const label=$('#foodTarget');
  const item=state.food.ground.find(f=>f.id===state.foodTargetId);
  const position=item&&world.foodScreenPosition(item.id);
  label.hidden=state.mode!=='monkey'||!position||!!state.food.held||!!state.character.action;
  if(label.hidden)return;
  $('#foodTargetName').textContent=FOODS[item.type].name;
  $('#foodTargetAction').textContent=state.foodGesture.progress>0?'保持握拳…':state.inputMode==='camera'?'握拳拾取':'F 拾取';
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
function markInteraction(now) { state.lastInteractionAt=now;state.engaged=true; }
function addEvent(text) {
  if(ui.eventLog.querySelector('.empty-event'))ui.eventLog.innerHTML='';
  const li=document.createElement('li'), index=document.createElement('span');
  index.textContent=String(++state.eventSerial).padStart(2,'0');li.append(index,document.createTextNode(text));
  ui.eventLog.prepend(li);ui.eventCount.textContent=String(state.eventSerial).padStart(2,'0');
}
function updateObservationCopy() {
  if(state.mode!=='monkey')return;
  const armText={rest:'自然垂放',raise:'举起',reach:'伸展',move:'弯曲／摆动'};
  const describe=(side,label)=>state.pose.motion?`${armText[label]} · 弯肘 ${Math.round(state.pose.motion[side].bend*180/Math.PI)}°`:armText[label];
  $('#leftArmState').textContent=describe('left',state.pose.leftArm);
  $('#rightArmState').textContent=describe('right',state.pose.rightArm);
  $('#roadDistanceState').textContent=state.pose.roadDistance>.12?'靠近公路':state.pose.roadDistance<-.12?'远离公路':state.signals.approach?'靠近公路':state.pose.retreat?'远离公路':'原位';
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
  if(keyboardTest&&!state.engaged)return;
  if(state.inputMode==='camera'&&now-state.lastPoseAt>700)return;
  state.health=energyAfter(state.health,seconds,(now-state.lastInteractionAt)/1000);
  showEnergy();
  if(state.health<=0)exhaustExperience(now);
}
function exhaustExperience(now) {
  if(state.mode==='exhausted')return;
  if(!foodWarningActive(now))watchFeedback?.stop();
  state.character.cancel();state.actionOrigin=null;
  state.car?.leave('experience-ended');
  state.mode='exhausted';state.keys.clear();state.pose={...restingPose(),crouch:true};
  $('#exhaustedPanel').hidden=false;stopCamera();addEvent('体力耗尽，等待其余车辆驶离后回看。');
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
  if(watchCheck&&!watchCheck.canStart) {
    stopCamera();state.mode='idle';startPending=false;
    ui.trackingChip.textContent='尚未连接身体';
    ui.trackingChip.classList.remove('connected');renderSetup();return false;
  }
  if(inputMode==='keyboard') {
    ui.trackingChip.textContent=keyboardTest?'纯键盘测试':'键盘已连接';
    ui.trackingChip.classList.add('connected');
  }
  startPending=false;watchCheck?.stop();$('#watchPreflight').hidden=true;
  watchFeedback?.stop();state.food=new FoodInventory();state.foodPlan=new VehicleFoodPlan();
  state.character=new CharacterMotion();state.characterZOffset=0;state.cameraPositionOffsetX=0;state.actionOrigin=null;
  state.foodWarningUntil=0;showFoodWarning(performance.now());
  state.foodGesture=new HandFoodGesture();state.foodTargetId=null;
  state.hands={};state.handOrigin={};state.handMotionChanged=false;
  state.inputMode=inputMode;state.mode='monkey';state.round=0;state.encounters=[];state.recentFrames=[];
  state.eventSerial=0;state.car=null;state.nextEncounterAt=performance.now()+2800;
  state.playerX=.27;state.playerTargetX=.27;state.health=ENERGY.max;state.engaged=false;
  state.recording=new ContinuousRecording(state.playerX);state.lastFrameSampleAt=0;
  state.lastInteractionAt=performance.now();state.lastBodyCenter=null;state.pose=restingPose();
  state.motionTracker=new PoseMotion();
  state.cameraOriginMotion=null;state.cameraMotionChanged=false;
  state.headDistance=new HeadDistance(state.headReference);
  ui.roundValue.textContent='0';ui.phaseLabel.textContent='猕猴阶段';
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
  if(inputMode==='camera')poseCanvas.after(ui.trackingChip);
  $('#hungerVignette').hidden=false;$('#finishObservation').hidden=false;
  $('#finishObservation').disabled=true;$('#exhaustedReplay').disabled=true;
  $('#recordingStatus').hidden=false;$('#recordingStatus').textContent='等待动作';$('#recordingStatus').dataset.active='false';
  ui.eventLog.innerHTML='<li class="empty-event">等待第一次相遇</li>';ui.eventCount.textContent='00';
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
    await createPoseLandmarker();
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
    $('#calibrationHint').textContent = "请退后一步，让双肩、手肘和手腕进入画面，自然站立。";
    $('#calibrationProgress').hidden=false;
    if(watchCheck&&!watchCheck.canStart){renderSetup();return;}
    runPoseLoop();
  } catch (error) {
    console.error(error);
    stopCamera();
    startPending=false;state.mode='idle';renderSetup();
    startNotice=ui.startStatus.textContent = "摄像头或身体识别未能启动，可直接使用键盘模式继续。";

  }
}


async function createPoseLandmarker() {
  if (state.poseLandmarker) return;
  const visionModule = await import('./vendor/mediapipe/vision_bundle.mjs');
  const { FilesetResolver, PoseLandmarker } = visionModule;
  const wasmRoot = new URL("./vendor/mediapipe/wasm", window.location.href).href.replace(/\/$/, "");
  const modelPath = new URL("./models/pose_landmarker_full.task", window.location.href).href;
  const fileset = await FilesetResolver.forVisionTasks(wasmRoot);
  const options = {
    baseOptions: {
      modelAssetPath: modelPath,
      // Leave the GPU to the comic scene, especially in embedded browsers.
      delegate: "CPU",
    },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.55,
    minPosePresenceConfidence: 0.55,
    minTrackingConfidence: 0.55,
  };
  try {
    state.poseLandmarker = await PoseLandmarker.createFromOptions(fileset, options);state.poseModel='full';
  } catch(error) {
    console.warn('Full pose model unavailable, using local lite model.',error);
    options.baseOptions.modelAssetPath=new URL('./models/pose_landmarker_lite.task',window.location.href).href;
    state.poseLandmarker=await PoseLandmarker.createFromOptions(fileset,options);state.poseModel='lite';
  }
}


function stopCamera() {
  state.mediaStream?.getTracks().forEach((track) => track.stop());
  state.mediaStream = null;
  ui.video.srcObject = null;
  if(ui.video.parentElement===$('#cameraPreviewSlot'))poseCanvas.before(ui.video);
  ui.video.classList.remove("visible");
  state.poseLandmarker?.close();
  state.poseLandmarker = null;
  state.handWorker?.terminate();state.handWorker=null;state.handReady=false;state.handBusy=false;state.hands={};
}

async function createHandWorker() {
  if(state.handReady)return;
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
  worker.onmessage=({data})=>{
    state.handBusy=false;
    if(data.type!=='result'){state.hands={};state.handMotionChanged=false;drawHandDetail();return;}
    state.hands=matchHands(data.result,state.poseLandmarks,state.hands,data.now,ui.video.videoWidth/ui.video.videoHeight||4/3);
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
  state.handBusy=true;state.lastHandRequestAt=now;
  const worker=state.handWorker;
  createImageBitmap(ui.video).then(image=>{
    if(worker!==state.handWorker||!state.mediaStream){image.close();return;}
    worker.postMessage({type:'frame',image,now},[image]);
  }).catch(()=>{state.handBusy=false;});
}


function runPoseLoop() {
  if (!state.mediaStream || !state.poseLandmarker) return;
  requestAnimationFrame(runPoseLoop);
  const now = performance.now();
  queueHandFrame(now);
  if (state.inferenceBusy || now - state.lastInferenceAt < state.inferencePeriod || ui.video.currentTime === state.lastVideoTime) return;
  state.lastInferenceAt = now;
  state.lastVideoTime = ui.video.currentTime;
  state.inferenceBusy = true;
  try {
    const result = state.poseLandmarker.detectForVideo(ui.video, now);
    state.poseLandmarks=result.landmarks?.[0]??null;
    if (result.landmarks?.[0] && processPose(result.landmarks[0], now,result.worldLandmarks?.[0])) {
      state.lastPoseAt = now;
      drawPoseOverlay(result.landmarks[0]);
    } else {
      ui.trackingChip.textContent = '请让双肩进入画面';
      if (now - state.lastPoseAt > 700) {
        Object.keys(signalMeta).forEach(name => setSignal(name, false));
        state.pose = {leftArm:'rest',rightArm:'rest',crouch:false,retreat:false};
        poseContext.clearRect(0, 0, poseCanvas.width, poseCanvas.height);
      }
    }
  } catch (error) {
    console.warn("Pose inference skipped", error);
  } finally {
    state.inferencePeriod=clamp((performance.now()-now)*1.25,40,100);
    state.inferenceBusy = false;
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
  if(!state.character.action)state.playerTargetX=clamp(.27+state.cameraPositionOffsetX+(baselineCenterX-tracked.center.x)*1.6*HORIZONTAL_SPEED_SCALE,.12,.88);
  const bodyMoved=state.lastBodyCenter?Math.hypot(tracked.center.x-state.lastBodyCenter.x,tracked.center.y-state.lastBodyCenter.y):0;
  if(bodyMoved>.005)state.lastMovementAt=now;
  state.lastBodyCenter={...tracked.center};
  const baseline=Number.isFinite(state.baselineShoulder)&&state.baselineShoulder>=.04?state.baselineShoulder:shoulderSpan;
  const face=headFeatures(landmarks,ui.video.videoWidth/ui.video.videoHeight||4/3);
  const roadDistance=state.headDistance.update(face,now);
  const approaching=roadDistance>.12;
  const leftArm=classifyArm(tracked.motion.left),rightArm=classifyArm(tracked.motion.right);
  if(!state.cameraOriginMotion)state.cameraOriginMotion=tracked.motion;
  state.cameraMotionChanged=motionDifference(tracked.motion,state.cameraOriginMotion)>.24||Math.abs(state.playerTargetX-.27)>.035||Math.abs(roadDistance)>.15;
  tracked.motion.active=tracked.motion.active||state.cameraMotionChanged;
  const reaching=leftArm!=='rest'||rightArm!=='rest';
  state.pose={leftArm,rightArm,crouch:tracked.motion.crouch>.25,retreat:roadDistance<-.12,roadDistance,motion:tracked.motion};
  if(bodyMoved>.009||state.cameraMotionChanged)markInteraction(now);
  setSignal('approach',approaching);setSignal('reach',reaching);setSignal('still',now-state.lastMovementAt>1250&&!reaching);
  return true;
}

function updateKeyboardInput(seconds,now) {
  if(state.inputMode!=='keyboard'||state.mode!=='monkey'||state.character.action)return;
  if(state.keys.has('left'))state.playerTargetX-=seconds*.28*HORIZONTAL_SPEED_SCALE;
  if(state.keys.has('right'))state.playerTargetX+=seconds*.28*HORIZONTAL_SPEED_SCALE;
  state.playerTargetX=clamp(state.playerTargetX,.12,.88);
  state.pose=poseFromKeys(state.keys);
  setSignal('approach',state.keys.has('approach')&&!state.keys.has('retreat'));
  setSignal('reach',state.pose.leftArm!=='rest'||state.pose.rightArm!=='rest');
  setSignal('still',state.keys.has('still'));
  if(state.keys.size)markInteraction(now);
}
function sampleFrame(now) {
  if(!['monkey','exhausted'].includes(state.mode)||now-state.lastFrameSampleAt<40)return;
  if(state.mode==='monkey'&&state.inputMode==='camera'&&now-state.lastPoseAt>700) {
    if(state.recording.startedAt===null){state.recording.pendingAt=null;state.recording.pending=[];}
    return;
  }
  state.lastFrameSampleAt=now;
  const frame=sceneFrame(now);
  state.recentFrames.push(frame);if(state.recentFrames.length>100)state.recentFrames.shift();
  if(state.recording.sample(frame,now,state.inputMode==='camera'?240:0)) {
    if($('#finishObservation').disabled) {
      $('#finishObservation').disabled=false;$('#exhaustedReplay').disabled=false;
      $('#recordingStatus').textContent='记录中';$('#recordingStatus').dataset.active='true';
    }
  }
}
function launchEncounter() {
  state.round++;ui.roundValue.textContent=String(state.round);
  $$('.round-marks i').forEach((mark,index)=>mark.classList.toggle('is-met',index<state.round));
  state.car=new VehicleEncounter(state.round,{previousEncounters:state.encounters,foodPlan:state.foodPlan});
  state.nextEncounterAt=Infinity;
  addEvent(`第 ${state.round} 次相遇。`);
}
function updateEncounter(now,seconds) {
  if(!['monkey','exhausted'].includes(state.mode))return;
  if(keyboardTest&&!state.engaged)return;
  if(state.mode==='monkey'&&state.inputMode==='camera'&&now-state.lastPoseAt>700)return;
  if(encounterDue(state,now))launchEncounter();
  if(!state.car)return;
  const events=state.car.update(now,seconds,{playerX:state.character.x/12+.5,playerZ:state.character.z,food:state.food});
  for(const event of events) {
    if(event.type==='decision') {
      state.encounters.push({round:state.round,action:dominantSignal(),response:event.response,
        chance:event.chance,attention:state.car.attention,hasFood:state.car.hasFood});
      if(event.response==='经过')addEvent('车辆继续驶过，没有停留。');
    } else if(event.type==='feed') {
      addEvent(event.final?'游客丢下第 5 份食物：香肠。这是这辆车的最后一次投喂。':event.continued?`游客看到猴子吃掉食物，又丢下一份${FOODS[event.item.type].name}。`:
        `车窗里丢下一份${FOODS[event.item.type].name}，游客停车拍摄。`);
    } else if(event.type==='leave')addEvent(event.reason==='food-dropped'?'猴子放下食物，游客结束拍摄并驶离。':
      event.reason==='final-eaten'?'猴子吃掉最后一份香肠，游客结束投喂并驶离。':
      event.reason==='final-timeout'?'最后一份香肠没有被吃掉，游客也结束投喂并驶离。':
      event.reason==='experience-ended'?'探索结束，车辆驶离。':'游客等了一会儿，结束拍摄后驶离。');
  }
  conditionHint.textContent=state.car.filming && !state.car.finished?'游客正在拍摄':'';
  if(state.car.finished) {
    state.car=null;
    if(encountersComplete(state)) {
      state.nextEncounterAt=Infinity;
      addEvent(`第 ${VEHICLE_RULES.maxEncounters} 辆车已驶离，这次探索结束。`);
      beginReplay();
    }
    else state.nextEncounterAt=now+2600;
  }
}
function beginReplay() {
  if(!['monkey','exhausted'].includes(state.mode))return;
  if(!state.recording?.frames.length)return;
  const now=performance.now();
  state.transitionFrame=sceneFrame(now);
  state.recording.sample(state.transitionFrame,now);
  world.render(state.transitionFrame,now);
  state.orbitStartedAt=null;
  watchFeedback?.stop();cancelVoice();state.foodWarningUntil=0;showFoodWarning(now);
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
    const visitor=await loadVisitorShot();
    if(state.mode!=='transition'||replayWorld!==prepared||prepared.disposed){visitor.dispose();return;}
    visitor.anchorX=state.transitionFrame.character?.x??((state.transitionFrame.x??.27)-.5)*12;
    prepared.scene.add(visitor.root);prepared.visitorShot=visitor;
    await prepared.characterReady;
    if(state.mode!=='transition'||replayWorld!==prepared)return;
    if(!prepared.inkMonkey.loaded)throw new Error('Replay character did not load');
    $('#foodHud').hidden=true;$('#hungerHud').hidden=true;$('#exhaustedPanel').hidden=true;
    $('#finishObservation').hidden=true;$('#recordingStatus').hidden=true;
    ui.replayPanel.classList.toggle('orbit-intro',!prefersReducedMotion);
    ui.replayPanel.hidden=false;setReplayView('car');
    const start=Math.max(0,state.recording.duration-ORBIT_SECONDS);
    const frame=state.recording.frameAt(start);
    prepared.render({...frame,viewpoint:'car',orbitProgress:prefersReducedMotion?1:0,snap:true},start*1000);
    const {coverMs,holdMs,revealMs} = state.replayTransition;
    const introSeconds = (coverMs + holdMs + revealMs) / 1000 + (prefersReducedMotion ? 0 : ORBIT_SECONDS);
    state.replayTimeline = visitorTimeline(state.recording.duration, introSeconds);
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
  if(!prefersReducedMotion) {
    if(state.orbitStartedAt===null)state.orbitStartedAt=now;
    const progress=clamp((now-state.orbitStartedAt)/(1000*ORBIT_SECONDS),0,1);
    const end=state.recording.duration;
    const sourceTime=end-(1-progress)*Math.min(ORBIT_SECONDS,end);
    const frame=progress===1?state.transitionFrame:state.recording.frameAt(sourceTime);
    replayWorld.render({...frame,viewpoint:'car',orbitProgress:progress,snap:true},sourceTime*1000);
    if(progress<1)return;
  }
  ui.replayPanel.classList.remove('orbit-intro');
  ui.replayPanel.inert=false;ui.phaseLabel.textContent='游客视角';
  replayWorld.resize();state.mode='replay';startReplay();$('#replayPlay').focus({preventScroll:true});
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
  ui.replayTitle.textContent='路过时的画面';
  $('#visitorLine').textContent='';$('#replayPlay').textContent='暂停';
}
function updateReplay(seconds) {
  if(state.replayPlaying)state.replayElapsed=Math.min(state.replayDuration,visitorVoice.limitTime(state.replayTimeline,state.replayElapsed+seconds,state.voiceEnabled));
  const duration=state.replayDuration;
  const progress=clamp(state.replayElapsed/duration,0,1);
  // Map the full recording onto the presentation clock. Speech stays at its original speed.
  const sourceTime=progress*state.recording.duration;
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
function tick(now) {
  if (!ui.entry.hidden) return;
  const elapsedSeconds = Math.max(0,(now-state.lastTick)/1000);
  state.lastTick = Math.max(state.lastTick,now);
  if(state.mode==='replay') {
    updateReplay(elapsedSeconds);
    return;
  }
  const seconds = Math.min(.1,elapsedSeconds);
  if(!Number.isFinite(state.playerTargetX))state.playerTargetX=.27;
  if(!Number.isFinite(state.playerX))state.playerX=state.playerTargetX;
  updateKeyboardInput(seconds,now);state.playerX=lerp(state.playerX,state.playerTargetX,prefersReducedMotion?1:.12);
  updateCharacter(now);updateEncounter(now,seconds);updateFood(now);sampleFrame(now);updateHunger(now,seconds);updateObservationCopy();
  if(state.mode!=='replay'&&state.mode!=='transition')world.render(state.mode==='idle'?{x:.76,...restingPose()}:sceneFrame(now),now);
  showFoodTarget();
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
function keyToControl(event) {
  const keys={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'approach',ArrowDown:'retreat',a:'leftRaise',d:'rightRaise',q:'leftReach',e:'rightReach',w:'bothRaise',c:'crouch',s:'still',z:'leftBend',x:'rightBend',t:'spread',b:'bow',j:'turnLeft',l:'turnRight'};
  return event.code==='Space'?'reach':keys[event.key]||keys[event.key.toLowerCase()]||null;
}
ui.cameraStart.addEventListener('click',()=>requestStart('camera'));
ui.keyboardStart.addEventListener('click',()=>requestStart('keyboard'));
$('#watchTestButton').addEventListener('click',()=>watchCheck?.sendPulse());
$('#watchConfirmButton').addEventListener('click',()=>watchCheck?.confirm());
$('#resetButton').addEventListener('click',()=>location.reload());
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
$('#foodAction').addEventListener('click',()=>state.food.held?eatFood():pickupFood());
$('#sniffFood').addEventListener('click',()=>sniffFood());
$('#dropFood').addEventListener('click',()=>dropFood());
window.addEventListener('keydown',event=>{
  if(state.mode!=='monkey'||event.repeat||(event.target instanceof Element&&(event.target.matches('input,textarea,select')||event.target.isContentEditable)))return;
  if(keyboardTest&&event.key==='Enter'&&!$('#finishObservation').disabled&&!event.target.closest?.('button,a,summary')) {
    event.preventDefault();beginReplay();return;
  }
  if(event.key.toLowerCase()==='f'){event.preventDefault();state.food.held?eatFood():pickupFood();}
  if(event.key.toLowerCase()==='g'){event.preventDefault();sniffFood();}
  if(event.key.toLowerCase()==='r'){event.preventDefault();dropFood();}
});
for(const button of $$('#manualControls button[data-control]')) {
  button.addEventListener('pointerdown',event=>{if(state.mode!=='monkey')return;event.preventDefault();button.setPointerCapture(event.pointerId);state.keys.add(button.dataset.control);button.classList.add('pressed');});
  const release=()=>{state.keys.delete(button.dataset.control);button.classList.remove('pressed');};
  button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);
}
window.addEventListener('keydown',event=>{if(state.inputMode!=='keyboard'||state.mode!=='monkey'||(event.target instanceof Element&&(event.target.matches('input,textarea,select')||event.target.isContentEditable)))return;const control=keyToControl(event);if(!control||(event.code==='Space'&&event.target.closest?.('button,a,summary')))return;event.preventDefault();state.keys.add(control);});
window.addEventListener('keyup',event=>{const control=keyToControl(event);if(control)state.keys.delete(control);});
window.addEventListener('blur',()=>state.keys.clear());
$('#replayPlay').addEventListener('click',()=>{if(state.replayFinished){startReplay();return;}state.replayPlaying=!state.replayPlaying;state.lastTick=performance.now();$('#replayPlay').textContent=state.replayPlaying?'暂停':'播放';syncReplayVoice();});
$('#replayRewind').addEventListener('click',startReplay);
$('#replaySeek').addEventListener('input',event=>{state.lastTick=performance.now();state.replayElapsed=Number(event.target.value)/1000*state.replayDuration;state.replayFinished=false;state.lineIndex=-2;state.replaySnap=true;$('#replayPlay').textContent=state.replayPlaying?'暂停':'播放';syncReplayVoice(true);});
for(const button of $$('#viewChoices button'))button.addEventListener('click',()=>setReplayView(button.dataset.view));
$('#voiceToggle').addEventListener('click',()=>{if(state.voiceEnabled&&visitorVoice.blocked)visitorVoice.retry();else state.voiceEnabled=!state.voiceEnabled;renderVoiceToggle();syncReplayVoice(true);});
$('#replayRestart').addEventListener('click',()=>location.reload());
$('#fullscreenButton').addEventListener('click',()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();});
window.addEventListener('resize',()=>{world.resize();replayWorld?.resize();});
window.addEventListener('pagehide',event=>{
  watchCheck?.stop();watchCheck?.invalidate();
  state.foodWarningUntil=0;showFoodWarning(performance.now());
  watchFeedback?.stop(true);
  cancelVoice();
  if(event.persisted)return;
  visitorAudioURLs.forEach(url=>URL.revokeObjectURL(url));
  clearInterval(frameWatchdog);stopCamera();world.dispose();replayWorld?.dispose();
});
document.addEventListener('visibilitychange',()=>{
  if(state.mode==='replay')state.lastTick=performance.now();
  if(document.hidden){state.foodWarningUntil=0;showFoodWarning(performance.now());}
});
window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  if(state.mode==='idle'||state.mode==='calibrating')watchCheck?.start();
  state.lastTick=performance.now();world.resize();replayWorld?.resize();runFrame(state.lastTick);
});
function drawPoseOverlay(landmarks) {
  poseCanvas.width=ui.video.videoWidth||960;poseCanvas.height=ui.video.videoHeight||720;
  poseContext.clearRect(0,0,poseCanvas.width,poseCanvas.height);poseContext.strokeStyle='#eeb868';poseContext.lineWidth=4;
  for(const [a,b] of [[11,12],[11,13],[13,15],[12,14],[14,16],[15,19],[15,17],[16,20],[16,18],[11,23],[12,24],[23,24]]) {
    if((landmarks[a]?.visibility??0)<.45||(landmarks[b]?.visibility??0)<.45)continue;
    poseContext.beginPath();poseContext.moveTo(landmarks[a].x*poseCanvas.width,landmarks[a].y*poseCanvas.height);poseContext.lineTo(landmarks[b].x*poseCanvas.width,landmarks[b].y*poseCanvas.height);poseContext.stroke();
  }
  for(const [side,hand] of Object.entries(state.hands)) {
    if(performance.now()-hand.seen>250)continue;
    drawHandSkeleton(poseContext,hand.points,p=>[p.x*poseCanvas.width,p.y*poseCanvas.height],side==='left'?'#6bd4bd':'#efac62',4,5);
  }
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
