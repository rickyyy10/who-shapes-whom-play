export function feedbackTarget(item,active,warning=false,visible=true) {
  const enabled=!!active&&visible;
  return {active:enabled,held:enabled?(item?.type??null):null,warning:enabled&&!!warning};
}
export class WatchFeedback {
  constructor(onStatus=()=>{}) {
    this.clientID=crypto.randomUUID();this.revision=0;this.target=feedbackTarget(null,false);
    this.onStatus=onStatus;this.pending=false;this.dirty=false;this.disposed=false;
    this.enabled=['127.0.0.1','localhost'].includes(location.hostname)&&location.pathname.startsWith('/game/');
    this.timer=setInterval(()=>this.flush(),450);
    addEventListener('pagehide',()=>this.stop(true));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop(true);});
    if(!this.enabled)this.onStatus('未连接手表',false);
    else this.flush();
  }
  setHeld(item,active,warning=false) {
    const next=feedbackTarget(item,active,warning,!document.hidden);
    if(next.active===this.target.active&&next.held===this.target.held&&next.warning===this.target.warning)return;
    this.target=next;this.flush();
  }
  async flush() {
    if(!this.enabled||this.disposed)return;
    if(this.pending){this.dirty=true;return;}
    this.pending=true;this.dirty=false;
    const revision=++this.revision;
    try {
      const response=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({clientID:this.clientID,revision,...this.target}),signal:AbortSignal.timeout(1800)});
      if(!response.ok)throw new Error('bridge unavailable');
      const result=await response.json();
      const connected=result.devices.some(d=>d.environment==='device'&&d.transport==='bluetooth'&&d.online);
      this.onStatus(connected?'手表已连接 · 蓝牙':this.target.held==='meat'||this.target.warning?
        '香肠的震动未送达 · 请在手表打开「联动测试」':'手表未连接 · 请打开「联动测试」',connected);
    } catch { this.onStatus('手表服务未连接',false); }
    finally { this.pending=false;if(this.dirty&&!this.disposed)this.flush(); }
  }
  stop(beacon=false) {
    this.target=feedbackTarget(null,false);
    if(beacon&&this.enabled) {
      const body=JSON.stringify({clientID:this.clientID,revision:++this.revision,...this.target});
      navigator.sendBeacon('/api/game',new Blob([body],{type:'application/json'}));
    } else this.flush();
  }
}
