import {FOODS,isVisitorItem} from './food.mjs?v=80';
import {reliablePoint} from './motion.mjs?v=8';
export function mouthPosition(pose,aspect=4/3) {
  const a=pose?.[9],b=pose?.[10],left=pose?.[11],right=pose?.[12];
  if(!reliablePoint(a,.55)||!reliablePoint(b,.55)||!reliablePoint(left,.55)||!reliablePoint(right,.55))return null;
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
  if(x<0||x>1||y<0||y>1)return null;
  const span=Math.hypot((left.x-right.x)*aspect,left.y-right.y);
  return {x,y,aspect,radius:Math.max(.09,Math.min(.22,span*.55))};
}
export function atMouth(hand,mouth) {
  return !!hand?.center&&!!mouth&&Math.hypot((hand.center.x-mouth.x)*mouth.aspect,hand.center.y-mouth.y)<mouth.radius;
}
export function nosePosition(pose,aspect=4/3) {
  const nose=pose?.[0],face=mouthPosition(pose,aspect);
  if(!face||!reliablePoint(nose,.55)||nose.x<0||nose.x>1||nose.y<0||nose.y>1)return null;
  return {x:nose.x,y:nose.y,aspect:face.aspect,radius:Math.min(.18,face.radius)};
}
const handLowered=(hand,nose)=>!!hand?.center&&!!nose&&hand.center.y>nose.y+nose.radius+.1;
export class HandFoodGesture {
  constructor(){this.used={left:false,right:false};this.openSince={};this.doneKey=null;this.sniffUsed=null;this.sniffHand=null;this.lowerSince=null;this.cancel();}
  cancel(){this.since=null;this.key=null;this.progress=0;this.targetId=null;this.action=null;}
  update({now,active,hands,targetId,held,mouth,nose,tradeAvailable=false,palmsForMovement=false}) {
    if(!active){this.lowerSince=null;this.cancel();return null;}
    const live=Object.fromEntries(Object.entries(hands??{}).filter(([,h])=>now-h.seen<250));
    const heldKey=held?`${held.id}:${held.hand}`:null;
    if(this.sniffUsed!==heldKey){this.sniffUsed=null;this.sniffHand=null;this.lowerSince=null;}
    if(this.sniffUsed&&handLowered(live[this.sniffHand],nose)) {
      this.lowerSince??=now;
      if(now-this.lowerSince>=220){this.sniffUsed=null;this.sniffHand=null;this.lowerSince=null;}
    }else this.lowerSince=null;
    for(const side of ['left','right']) {
      if(live[side]&&!live[side].fist){this.openSince[side]??=now;if(now-this.openSince[side]>220)this.used[side]=false;}
      else this.openSince[side]=null;
    }
    const bothFists=live.left?.fist&&live.right?.fist;
    const nearMouth=bothFists&&atMouth(live.left,mouth)&&atMouth(live.right,mouth);
    const sniffHands=['left','right'].filter(name=>live[name]?.fist&&atMouth(live[name],nose));
    // Keep an in-progress single-hand gesture stable if the other hand enters.
    const sniffSide=sniffHands.find(name=>this.key===`sniff:${name}:${held?.id}`)??sniffHands[0];
    let action=null,side=null,duration=450;
    if(FOODS[held?.type]?.edible&&nearMouth){action='eat';duration=650;}
    else if(held&&!palmsForMovement&&live.left?.spread&&live.right?.spread){action='drop';duration=550;}
    else if(!palmsForMovement && tradeAvailable && isVisitorItem(held?.type) && live[held.hand==='left'?'right':'left']?.spread) {
      action='trade';duration=600;
    }
    else if(FOODS[held?.type]?.edible&&!this.sniffUsed&&sniffSide) {
      action='sniff';side=sniffSide;duration=600;
    }
    else if(!held&&targetId!=null&&!nearMouth) {
      side=['left','right'].find(name=>live[name]?.fist&&!this.used[name]);
      if(side)action='pick';
    }
    if(!action){this.doneKey=null;this.cancel();return null;}
    const key=`${action}:${side??'both'}:${action==='pick'?targetId:held.id}`;
    if(this.doneKey===key){this.cancel();return null;}
    if(this.key!==key){this.key=key;this.since=now;}
    this.action=action;this.targetId=targetId;this.progress=Math.min(1,(now-this.since)/duration);
    if(this.progress<1)return null;
    if(action==='pick')this.used[side]=true;
    else this.used={left:true,right:true};
    if(action==='sniff'){this.sniffUsed=heldKey;this.sniffHand=side;}
    this.doneKey=key;this.cancel();
    return {action,hand:side};
  }
}
