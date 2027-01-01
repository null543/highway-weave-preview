// The server owns room membership, the clock, overtakes and race results.
// Unordered, non-retransmitted packets only carry ephemeral steering data.
const valid=Number.isFinite;
export class Peer {
  constructor(link){
    this.link=link;
    this.generation=crypto.randomUUID();
    this.sent=0;
    this.lastPacket=-Infinity;
    this.samples=[];
    this.seq=0;
    this.lastSeq=-1;
    this.attempts=0;
    this.nextPing=0;
    this.rtt=0;
  }
  get active(){
    return this.ch?.readyState==='open' && performance.now()-this.lastPacket<360;
  }
  get metadata(){
    if(typeof RTCPeerConnection==='undefined')return {};
    return {gen:this.generation,signal:this.signal,ack:this.ack};
  }
  close(){
    const pc=this.pc;
    this.pc=null;
    clearTimeout(this.timer);
    clearTimeout(this.retryTimer);
    this.ch?.close();
    pc?.close();
    this.ch=null;
    this.samples.length=0;
    this.frame=null;
    this.signal=null;
    this.ack=null;
    this.lastPacket=-Infinity;
    this.lastSeq=-1;
  }
  failed(pc){
    if(pc!==this.pc||this.retryTimer)return;
    // The host coordinates retries. HTTP prediction remains live throughout.
    if(this.link.s.seat===0 && this.attempts<4){
      this.retryTimer=setTimeout(()=>{
        if(this.pc!==pc)return;
        this.close();
        this.retryTimer=null;
        this.generation=crypto.randomUUID();
        this.remote=null;
      },1600*this.attempts);
    }
  }
  async negotiate(s){
    if(typeof RTCPeerConnection==='undefined'||!s.remote)return;
    if(this.remote!==s.remote){
      this.close();
      this.retryTimer=null;
      this.remote=s.remote;
      this.attempts++;
      let pc;
      try{
        pc=this.pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
        pc.onconnectionstatechange=()=>{
          if(pc.connectionState==='failed'||pc.connectionState==='disconnected')this.failed(pc);
        };
        this.timer=setTimeout(()=>{if(pc===this.pc&&this.ch?.readyState!=='open')this.failed(pc)},12000);
        if(s.seat===0){
          this.attach(pc,pc.createDataChannel('steering',{ordered:false,maxRetransmits:0}));
          await this.local(pc,await pc.createOffer());
        }else pc.ondatachannel=e=>this.attach(pc,e.channel);
      }catch{if(pc)this.failed(pc)}
    }
    const pc=this.pc;
    if(!pc || this.remote!==s.remote)return;
    if(s.delivered)this.signal=null;
    if(!s.signal||this.ack===s.remote)return;
    this.ack=s.remote;
    try{
      await pc.setRemoteDescription({type:s.seat?'offer':'answer',sdp:s.signal});
      if(s.seat===1)await this.local(pc,await pc.createAnswer());
    }catch{this.failed(pc)}
  }
  async local(pc,desc){
    if(pc!==this.pc)return;
    await pc.setLocalDescription(desc);
    if(pc.iceGatheringState!=='complete'){
      await new Promise(resolve=>{
        const finish=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;resolve()};
        const timer=setTimeout(finish,1800);
        pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')finish()};
      });
    }
    if(pc===this.pc)this.signal={to:this.remote,sdp:pc.localDescription.sdp};
  }
  attach(pc,ch){
    if(pc!==this.pc||ch.label!=='steering'){ch.close();return}
    this.ch=ch;
    ch.onopen=()=>{if(this.pc===pc){clearTimeout(this.retryTimer);this.retryTimer=null}};
    ch.onclose=()=>this.failed(pc);
    ch.onerror=()=>this.failed(pc);
    ch.onmessage=e=>{
      if(this.pc!==pc||typeof e.data!=='string'||e.data.length>250)return;
      let a;
      try{a=JSON.parse(e.data)}catch{return}
      if(!Array.isArray(a)||!a.every(valid))return;
      const now=performance.now();
      if(a.length===1){this.write([a[0],0]);return}
      if(a.length===2){
        const r=now-a[0];
        if(r>0&&r<1500)this.rtt=this.rtt?this.rtt*.7+r*.3:r;
        return;
      }
      const [round,seq,t,x,vx,target,power]=a;
      const s=this.link.s;
      if(a.length!==7||round!==s.round||s.phase!=='drive'||seq<=this.lastSeq||
        Math.abs(t-s.elapsed)>2.6||Math.abs(x)>3.86||Math.abs(vx)>8.01||
        Math.abs(target)>3.86||power<0||power>1)return;
      this.lastSeq=seq;
      this.lastPacket=now;
      this.frame={round,t,x,vx,target,power};
      // Several packets may arrive during one rendered frame.
      this.samples.push(this.frame);
      if(this.samples.length>12)this.samples.shift();
    };
  }
  write(packet){
    if(this.ch?.readyState!=='open'||this.ch.bufferedAmount>2048)return;
    try{this.ch.send(JSON.stringify(packet))}catch{}
  }
  send(frame){
    if(this.ch?.readyState!=='open')return;
    const now=performance.now();
    const changed=this.target!==frame.target;
    const moving=Math.abs(frame.vx)>.02||Math.abs(frame.target-frame.x)>.01;
    if(now-this.sent<(moving?15:45)&&!changed)return;
    this.target=frame.target;
    this.sent=now;
    if(now>this.nextPing){this.write([now]);this.nextPing=now+1200}
    this.write([this.link.s.round,++this.seq,frame.t,frame.x,frame.vx,frame.target,frame.power]);
  }
}
