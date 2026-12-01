// Same-origin endpoint served by the wired-controller launcher on the Mac.
const endpoint='/api/controller-haptics';
export class MacPadMotor {
  constructor() {
    this.client=crypto.randomUUID();this.revision=0;
    this.available=false;this.message='正在检测 USB 震动接口';
    this.nextCheck=0;this.checking=false;
  }
  async refresh(now) {
    if(this.checking||now<this.nextCheck)return;
    this.checking=true;this.nextCheck=now+2000;
    try {
      const response=await fetch(endpoint,{cache:'no-store',signal:AbortSignal.timeout(3000)});
      const result=await response.json();
      this.available=response.ok&&result.service==='xbox-mac-haptics'&&result.ok;
      this.message=this.available?'已找到 USB 双马达':result.message||'请打开有线手柄版';
    } catch {this.available=false;this.message='连不上 Mac 震动服务，请重新打开有线手柄版';}
    finally {this.checking=false;}
  }
  async send(op,params={}) {
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op,...params,client:this.client,revision:++this.revision}),
      keepalive:op==='stop',signal:AbortSignal.timeout(3000)});
    const result=await response.json();
    if(!response.ok||!result.ok)throw new Error(result.message||'USB 震动指令发送失败');
    return result;
  }
  async playEffect(type,params) {
    const result=await this.send('play',params);
    return result.superseded?'preempted':'complete';
  }
  reset(){return this.send('stop');}
}
