const TYPES=Object.freeze(['fruit','peanut','meat']);

// One plan belongs to one playthrough and is shared by all vehicles.
// Count actual throws, not pickups/eating or items still on the ground.
export class VehicleFoodPlan {
  constructor() { this.seen=new Set(); }
  get missing() { return TYPES.filter(type=>!this.seen.has(type)); }
  needsStop(remainingStops) {
    return remainingStops>0&&this.missing.length>=remainingStops;
  }
  choose(random=Math.random) {
    const pool=this.missing.length?this.missing:TYPES;
    return pool[Math.min(pool.length-1,Math.max(0,Math.floor(random()*pool.length)))];
  }
  record(type) { if(TYPES.includes(type))this.seen.add(type); }
}
