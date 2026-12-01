import {keyboardMotion} from './motion.mjs?v=54';
export const ACTION_LABELS = {
  none: '自然姿态', still: '停留', approach: '靠近', retreat: '退开', crouch: '蹲下',
  leftRaise: '举起左手', rightRaise: '举起右手', bothRaise: '双手举起',
  leftReach: '左手前伸', rightReach: '右手前伸', reach: '双手前伸',
  leftRaiseRightReach: '左手举起、右手前伸', leftReachRightRaise: '左手前伸、右手举起',
  leftMove:'活动左臂',rightMove:'活动右臂',bothMove:'活动双臂',bow:'俯身',turn:'转身',lean:'侧倾',
};
export const ENERGY = { max: 100, activeDrain: .8, idleDrain: 3.2, idleGrace: 2.5, foodGain: 38 };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
export function energyAfter(energy, seconds, idleSeconds) {
  const rate = idleSeconds > ENERGY.idleGrace ? ENERGY.idleDrain : ENERGY.activeDrain;
  return clamp(energy - Math.max(0, seconds) * rate, 0, ENERGY.max);
}
export function energyWithFood(energy) { return clamp(energy + ENERGY.foodGain, 0, ENERGY.max); }
export function redIntensity(energy) { return clamp((86 - energy) / 65, 0, 1) * .9; }
export function poseFromKeys(keys) {
  const arm = side => keys.has('bothRaise') || keys.has(side + 'Raise') ? 'raise' : keys.has('reach') || keys.has(side + 'Reach') ? 'reach' : 'rest';
  const label=side=>arm(side)!=='rest'?arm(side):keys.has(side+'Bend')?'move':keys.has('spread')?'reach':'rest';
  return { leftArm: label('left'), rightArm: label('right'), crouch: keys.has('crouch'), retreat: keys.has('retreat') && !keys.has('approach'),motion:keyboardMotion(keys) };
}
export function actionOf(frame) {
  const left = frame.leftArm || (frame.reach ? 'reach' : 'rest');
  const right = frame.rightArm || (frame.reach ? 'reach' : 'rest');
  if (left === 'raise' && right === 'raise') return 'bothRaise';
  if (left === 'raise' && right === 'reach') return 'leftRaiseRightReach';
  if (left === 'reach' && right === 'raise') return 'leftReachRightRaise';
  if (left === 'raise') return 'leftRaise';
  if (right === 'raise') return 'rightRaise';
  if (left === 'reach' && right === 'reach') return 'reach';
  if (left === 'reach') return 'leftReach';
  if (right === 'reach') return 'rightReach';
  if (left === 'move' && right === 'move') return 'bothMove';
  if (left === 'move') return 'leftMove';
  if (right === 'move') return 'rightMove';
  if (frame.crouch) return 'crouch';
  if (frame.retreat) return 'retreat';
  if (frame.approach) return 'approach';
  if (Math.abs(frame.motion?.leanPitch??0)>.12) return 'bow';
  if (Math.abs(frame.motion?.bodyYaw??0)>.15) return 'turn';
  if (Math.abs(frame.motion?.leanRoll??0)>.12) return 'lean';
  if (frame.still) return 'still';
  return 'none';
}
