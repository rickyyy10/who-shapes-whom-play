// User-selected independent takes: r2 male 01, r2 female 02, r5 female 03.
export const VISITOR_LINES = [
  {text:'你看，路边有只猴子。',src:'./audio/visitor-01-male.mp3?v=27',duration:2.928},
  {text:'它肯定是想要吃的。',src:'./audio/visitor-02-female.mp3?v=27',duration:2.256},
  {text:'它知道车停下来就有吃的。',src:'./audio/visitor-03-female.mp3?v=27',duration:2.536375},
];

const REPLAY_TARGET_SECONDS = 40;

export function visitorTimeline(recordingDuration, introSeconds = 0) {
  const lead=.8,gap=.45,tail=.45;
  const minimum=lead+VISITOR_LINES.reduce((sum,line)=>sum+line.duration,0)+gap*2+tail;
  const recordingSeconds = Number.isFinite(recordingDuration) ? recordingDuration : 0;
  const playbackBudget = Math.round(REPLAY_TARGET_SECONDS - introSeconds);
  const duration = Math.max(minimum, Math.min(recordingSeconds, playbackBudget));
  return visitorClipTimeline(duration);
}

// Short encounters use only complete voice takes that fit at their natural speed.
export function visitorClipTimeline(duration,voiceOffset=0) {
  const lead=.8,gap=.45,tail=.45;
  if(voiceOffset>=duration)return {duration,cues:[]};
  let used=voiceOffset+lead+tail;
  const lines=[];
  for(const line of VISITOR_LINES) {
    const needed=line.duration+(lines.length?gap:0);
    if(used+needed>duration+1e-8)break;
    lines.push(line);used+=needed;
  }
  const extra=(duration-used)/Math.max(1,lines.length);
  let start=voiceOffset+lead;
  const cues=lines.map(line=>{
    const cue={...line,start,end:start+line.duration};
    start=cue.end+gap+extra;
    return cue;
  });
  return {duration,cues};
}

export function visitorCueAt(timeline,elapsed) {
  return timeline.cues.findIndex(cue=>elapsed>=cue.start&&elapsed<cue.end);
}

// One replay clock controls speech, including pause, seek, mute and rewind.
export class ReplayVoice {
  constructor(media,onBlocked=()=>{}) {
    this.media=media;this.onBlocked=onBlocked;
    this.active=-1;this.requested=false;this.revision=0;this.blocked=false;
  }
  prime() {
    // Called directly from the game's start gesture; no audible preview.
    const revision=this.revision;
    for(const audio of this.media) {
      audio.volume=0;
      Promise.resolve(audio.play()).then(()=>{
        if(this.revision===revision){audio.pause();audio.currentTime=0;}
        audio.volume=1;
      },()=>{audio.volume=1;});
    }
  }
  stop() {
    this.revision++;this.media.forEach(audio=>audio.pause());
    this.active=-1;this.requested=false;
  }
  retry() {this.blocked=false;this.requested=false;this.onBlocked(false);}
  limitTime(timeline,elapsed,enabled=true) {
    const audio=this.media[this.active];
    if(!enabled||this.blocked||!this.requested||!audio||audio.paused||audio.ended||audio.error)return elapsed;
    // Actual device output may start late. Never advance into another take or
    // finish the replay until the current file has reached its natural end.
    const boundary=timeline.cues[this.active+1]?.start??timeline.duration;
    return Math.min(elapsed,boundary-.001);
  }
  sync(timeline,elapsed,{playing=true,enabled=true,seek=false}={}) {
    const index=visitorCueAt(timeline,elapsed);
    // Audio output can lag the animation clock slightly. Let the natural end
    // play out inside the inter-line gap instead of trimming the last syllable.
    if(index<0&&this.active>=0&&this.requested&&playing&&enabled&&!seek
      &&elapsed<timeline.duration&&!this.media[this.active].ended)return;
    const changed=index!==this.active;
    if(changed){this.stop();this.active=index;}
    if(index<0)return;
    const audio=this.media[index],offset=elapsed-timeline.cues[index].start;
    const shouldPlay=playing&&enabled&&!this.blocked;
    const starting=shouldPlay&&(!this.requested||seek);
    // Seeking on animation frames repeatedly restarts WebKit's output buffer.
    // Set the offset only for a new take or an explicit playback action.
    if(changed||seek||starting)audio.currentTime=offset;
    if(!shouldPlay) {
      if(this.requested)this.revision++;
      this.requested=false;audio.pause();return;
    }
    if(!starting)return;
    this.requested=true;audio.volume=1;
    const revision=++this.revision;
    Promise.resolve(audio.play()).catch(()=>{
      if(revision!==this.revision)return;
      this.blocked=true;audio.pause();this.onBlocked(true);
    });
  }
}
