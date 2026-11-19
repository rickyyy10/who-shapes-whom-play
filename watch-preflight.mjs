// A live Watch receipt and a person's confirmation are both required.
// Never persist approval across a reload, disconnect, or runtime-session end.
export class WatchPreflight {
  constructor({onChange=()=>{},request=(...args)=>fetch(...args),now=()=>performance.now()}={}) {
    this.onChange=onChange;this.request=request;this.now=now;
    this.data=null;this.observedAt=-Infinity;this.test=null;this.confirmed=false;
    this.busy=false;this.error='';this.generation=0;this.timer=null;this.running=false;
  }
  get device() {
    const elapsed=this.now()-this.observedAt;
    return this.data?.devices?.find(d=>d.environment==='device'&&d.transport==='bluetooth'&&d.online&&
      Number.isFinite(d.ageMs)&&d.ageMs+elapsed<2500&&(!this.test||d.id===this.test.deviceID))??null;
  }
  get ready() {
    const d=this.device;
    return !!d&&d.runtimeState==='running'&&['active','inactive'].includes(d.phase);
  }
  get canStart() {return this.ready&&this.confirmed&&this.test?.received===true;}
  get waiting() {return !!this.test&&!this.test.received;}
  get view() {
    const d=this.device;
    let detail=this.error||'在手表打开「联动测试」，点击「重新连接」，再开始 10 分钟演示。';
    if(!this.error&&d&&!this.ready)detail='已找到手表。请在手表点击「开始 10 分钟演示」，保持 App 打开。';
    if(!this.error&&this.ready)detail='连接已就绪。发送一次短震，检查手表能否收到。';
    if(this.busy)detail='正在发送测试震动…';
    else if(this.waiting)detail='测试已发送，正在等待手表回执…';
    else if(this.test?.received&&!this.confirmed)detail='手表已收到测试并调用震动。你感觉到短震了吗？';
    else if(this.canStart)detail='测试通过，可以开始游戏。';
    return {
      connected:!!d,ready:this.ready,passed:this.canStart,detail,
      device:!this.data?'正在连接 Mac 服务':d?'蓝牙已连接':'等待手表连接',
      runtime:d?.runtimeState==='running'?'演示运行中':'尚未开始演示',
      pulse:this.canStart?'已确认收到震动':this.test?.received?'等待你确认':this.waiting?'等待回执':'尚未测试',
      testDisabled:!this.ready||this.busy||this.waiting,
      confirmVisible:!!this.test?.received&&!this.confirmed&&this.ready,
    };
  }
  invalidate() {this.test=null;this.confirmed=false;this.generation++;}
  observe(data) {
    const oldSession=this.data?.command?.session;
    if(!this.data)this.error='';
    this.data=data;this.observedAt=this.now();
    if(!this.ready||(oldSession&&oldSession!==data.command?.session))this.invalidate();
    const test=this.test,d=this.device;
    if(test&&d) {
      if(d.hapticCalls<test.calls) {
        this.invalidate();this.error='手表已重新启动，请再测试一次。';
      } else if(!test.received) {
        if(d.ackID===test.id&&d.hapticCalls>test.calls) {
          test.received=true;this.error='';
        } else if(this.now()>=test.deadline||data.command?.id>test.id) {
          this.invalidate();this.error='未收到本次震动回执。请保持手表 App 打开，并关闭其他正在运行的游戏页面后重试。';
        }
      }
    }
    this.onChange(this.view);
  }
  async refresh() {
    try {
      const response=await this.request('/api/dashboard',{cache:'no-store',signal:AbortSignal.timeout(1800)});
      if(!response.ok)throw new Error('service unavailable');
      const data=await response.json();
      if(data.app!=='MacWatchLinkLab'||!Array.isArray(data.devices)||!data.command?.session)throw new Error('invalid service');
      this.observe(data);return true;
    } catch {
      this.data=null;this.invalidate();this.error='无法连接 Mac 服务，请重新运行「启动原型.command」。';
      this.onChange(this.view);return false;
    }
  }
  async sendPulse() {
    if(this.busy||this.waiting)return false;
    this.busy=true;this.error='';this.invalidate();this.onChange(this.view);
    try {
      if(!await this.refresh()||!this.ready)return false;
      const d=this.device,session=this.data.command.session,generation=this.generation;
      const response=await this.request('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({mode:'pulse'}),signal:AbortSignal.timeout(1800)});
      if(!response.ok)throw new Error('send failed');
      const command=await response.json();
      if(generation!==this.generation||!this.ready||command.session!==session)return false;
      if(command.mode!=='pulse'||!Number.isInteger(command.id))throw new Error('invalid receipt');
      this.test={deviceID:d.id,session,id:command.id,calls:d.hapticCalls,deadline:this.now()+5000,received:false};
      return true;
    } catch {
      this.invalidate();this.error='测试发送失败，请检查连接后重试。';return false;
    } finally {this.busy=false;this.onChange(this.view);}
  }
  confirm() {
    if(!this.ready||!this.test?.received)return false;
    this.confirmed=true;this.onChange(this.view);return true;
  }
  async verify() {await this.refresh();return this.canStart;}
  start() {
    if(this.running)return;
    this.running=true;
    const poll=async()=>{await this.refresh();if(this.running)this.timer=setTimeout(poll,500);};
    poll();
  }
  stop() {this.running=false;clearTimeout(this.timer);}
}
