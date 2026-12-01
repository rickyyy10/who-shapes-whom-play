import {VEHICLE_RULES} from './vehicle-encounter.mjs?v=45';

export function encountersComplete({mode,round,car}) {
  return (mode==='monkey'||mode==='exhausted')&&round>=VEHICLE_RULES.maxEncounters&&!car;
}

// Replay time does not advance until the cover, asset preparation and reveal
// have all finished. A slow model load extends the covered stage, not the fade.
export class ReplayTransition {
  constructor({reducedMotion=false}={}) {
    this.coverMs=reducedMotion?0:500;
    this.holdMs=reducedMotion?250:1100;
    this.revealMs=reducedMotion?0:650;
    this.stage='idle';this.startedAt=0;this.revealAt=0;
  }
  begin(now) {
    if(this.stage!=='idle')return false;
    this.startedAt=now;this.stage='cover';return true;
  }
  update(now,ready=false) {
    if(this.stage==='cover'&&now-this.startedAt>=this.coverMs)this.stage='hold';
    if(this.stage==='hold'&&ready&&now-this.startedAt>=this.coverMs+this.holdMs) {
      this.stage='reveal';this.revealAt=now;
    }
    if(this.stage==='reveal'&&now-this.revealAt>=this.revealMs)this.stage='complete';
    return this.stage;
  }
}
