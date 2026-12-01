// Geometry and locomotion use world units. Older recordings and encounter
// actors store the road axis as x / 12 + 0.5, which may extend outside 0..1.
export const MAP_LIMIT = 42;
export const ROAD_HALF_WIDTH = 1.95;
export const LANE_Z = .82;
export const roadX = worldX => worldX/12+.5;
export const worldX = roadX => (roadX-.5)*12;
export const onMap = coordinate => Math.max(-MAP_LIMIT,Math.min(MAP_LIMIT,coordinate));

export function travelTarget(character,side,depth,seconds,running,held) {
  const length=Math.max(1,Math.hypot(side,depth));
  const speed=held ? (running?3.2:2.1) : (running?5:3);
  return {x:onMap(character.x+side/length*speed*seconds),
    z:onMap(character.z+depth/length*speed*seconds),travelSpeed:speed};
}

export function leanAxis(displacement,deadZone,fullScale) {
  return Math.sign(displacement)*Math.min(1,Math.max(0,(Math.abs(displacement)-deadZone)/fullScale));
}
