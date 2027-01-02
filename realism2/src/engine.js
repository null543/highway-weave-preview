import {boostThreshold,liftBursts} from './powertrain.js';
import {bayOffset,jointCrossed} from './route.js';
// Combustion model at 3600 rpm. The two banks fire into unequal headers.
// Bake once on unlock, then resample the loops on the audio thread.
function exhaust(ctx,bank){
  const sr=ctx.sampleRate;
  const buffer=ctx.createBuffer(1,sr*2,sr);
  const a=buffer.getChannelData(0);
  const order=bank?[1,2,4,7]:[0,3,5,6];
  let seed=391+bank;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  // The uneven cross-plane firing intervals need to survive a mono phone
  // speaker. Give each header its own path length and pressure response.
  const paths=bank?[.00136,.00202,.00162,.00228]:[.00022,.0007,.00033,.00094];
  let wander=0;
  for(let cycle=0;cycle<60;cycle++){
    wander=.68*wander+(random()-.5)*.00196;
    for(let i=0;i<4;i++){
      const slot=order[i];
      const offset=Math.round(((cycle*8+slot)/240+paths[i]+wander+random()*.00033)*sr);
      // Separate primary pulses from the softer consecutive firings on one bank.
      const close=i>0&&slot-order[i-1]===1;
      const pressure=(.43+1.12*random())*(close?.9:i===0?1.08:1);
      const f=2*Math.PI*(54+bank*9+random()*11);
      for(let j=0;j<sr*.048;j++){
        const t=j/sr;
        const pulse=Math.sin(t*f)*Math.exp(-t*110)
          +.39*Math.sin(t*f*2.58)*Math.exp(-t*215)
          +.09*Math.sin(t*f*5.34)*Math.exp(-t*360)
          -.32*Math.sin((t-.003)*f*.74)*Math.exp(-t*84);
        a[(offset+j+a.length)%a.length]+=pressure*pulse*Math.min(1,t/.00055);
      }
    }
  }
  // Broadband turbulent gas follows cylinder pressure, with a different
  // noise pattern every stroke. Keep the loop seam continuous.
  let low=0,mid=0,high=0;
  for(let i=-512;i<a.length;i++){
    const n=(i+a.length)%a.length;
    const x=random()-.5;
    low+=(x-low)*.009;
    mid+=(x-mid)*.045;
    high+=(x-high)*.15;
    if(i>=0)a[n]+=((mid-low)*2.65+(high-mid)*.61)*(.48+Math.abs(a[n]));
  }
  let mean=0;
  for(const x of a)mean+=x/a.length;
  for(let i=0;i<a.length;i++)a[i]=Math.tanh((a[i]-mean)*1.73);
  return buffer;
}
// Short pressure release followed by irregular combustion in the exhaust.
// Render the transient once. Throttle lifts reuse it at different rates.
function backfire(ctx){
  const sr=ctx.sampleRate;
  const buffer=ctx.createBuffer(1,Math.ceil(sr*.175),sr);
  const a=buffer.getChannelData(0);
  let seed=131,low=0,high=0;
  const smooth=hz=>-Math.expm1(-2*Math.PI*hz/sr);
  const l=smooth(180),h=smooth(2600);
  for(let i=0;i<a.length;i++){
    const t=i/sr;
    const x=(seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1;
    low+=(x-low)*l;
    high+=(x-high)*h;
    const thud=Math.sin(2*Math.PI*(69*t+.64*(1-Math.exp(-107*t))));
    const pressure=thud*Math.exp(-42*t)+low*4*Math.exp(-28*t);
    const crack=(high-low)*Math.exp(-92*t);
    a[i]=Math.tanh(pressure*1.38+crack*3.1)*Math.min(1,t/.0012);
  }
  return buffer;
}

const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
function gain(c,out,value=0){
  const node=c.createGain();node.gain.value=value;node.connect(out);return node;
}
function filter(c,out,type,hz,q=.7){
  const node=c.createBiquadFilter();node.type=type;
  node.frequency.value=hz;node.Q.value=q;node.connect(out);return node;
}
function stereo(c,out,position){
  if(!c.createStereoPanner)return out;
  const node=c.createStereoPanner();node.pan.value=position;node.connect(out);return node;
}
function loop(c,out,buffer,offset=0){
  const source=c.createBufferSource();
  source.buffer=buffer;source.loop=true;source.connect(out);source.start(0,offset);
  return source;
}
export class Engine {
  constructor(c){
    this.ctx=c;
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-10;limiter.knee.value=7;limiter.ratio.value=8;
    limiter.attack.value=.003;limiter.release.value=.13;
    // The compressor can miss a very short overlap (impact + boost + pickup).
    // Leave quiet samples untouched and round off only the last few dB.
    const ceiling=c.createWaveShaper();
    const curve=new Float32Array(2049);
    for(let i=0;i<curve.length;i++){
      const x=i/1024-1;
      curve[i]=Math.abs(x)<.62?x:Math.sign(x)*(.62+.33*Math.tanh((Math.abs(x)-.62)/.33));
    }
    ceiling.curve=curve;
    limiter.connect(ceiling);ceiling.connect(c.destination);
    this.master=gain(c,limiter,.84);
    this.bus=gain(c,this.master);
    // Early reflections from the two concrete abutments, no feedback loop.
    this.reflections=gain(c,this.master);
    for(const [side,delay] of [[-.64,.042],[.64,.071]]){
      const tap=c.createDelay(.1);
      tap.delayTime.value=delay;
      this.bus.connect(tap);
      tap.connect(filter(c,stereo(c,this.reflections,side),'lowpass',720));
    }
    // A finite tail for the tunnel. No recursive delays or ringing on pause.
    this.tunnelTail=gain(c,this.master);
    for(const [side,delay,level] of [[-.72,.026,.29],[.65,.057,.25],[-.37,.113,.19],[.48,.183,.12],[-.25,.274,.08]]){
      const tap=c.createDelay(.3);
      tap.delayTime.value=delay;
      this.bus.connect(tap);
      const wall=gain(c,stereo(c,this.tunnelTail,side),level);
      tap.connect(filter(c,wall,'lowpass',1650-delay*4100));
    }
    this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate);
    const samples=this.noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    this.fire=backfire(c);
    this.pipes=[-.42,.42].map(p=>stereo(c,this.bus,p));
    const buffers=[exhaust(c,0),exhaust(c,1)];
    this.banks=buffers.map((buf,i)=>{
      const out=stereo(c,this.bus,i?.34:-.34);
      const volume=gain(c,out);
      const tone=filter(c,volume,'lowpass',710,.29);
      const header=filter(c,tone,'highpass',36);
      const source=loop(c,header,buf);
      // The exhaust bypass opens under load. Keep it phase-locked to the
      // actual cylinders and retain upper bass for small phone speakers.
      const bypass=gain(c,out);
      header.connect(filter(c,bypass,'lowpass',i?217:174,.68));
      return {source,volume,tone,bypass};
    });
    this.otherPan=stereo(c,this.bus,0);
    this.other=gain(c,this.otherPan);
    this.rival=loop(c,filter(c,this.other,'lowpass',650),buffers[1],.13);
    const air=(pan,hz,q,offset)=>{
      const volume=gain(c,pan),tone=filter(c,volume,'bandpass',hz,q);
      loop(c,tone,this.noise,offset);
      return {volume,tone};
    };
    this.intake=air(this.bus,310,.69,.19);
    this.wind=air(this.bus,410,.62,0);
    this.tires=air(this.bus,1800,.9,.42);
    this.plenum=air(this.bus,159,.83,.83);
    // Decorrelated noise on each side keeps two simultaneous passes distinct.
    this.wakes=[-1,1].map((side,i)=>{
      const output=stereo(c,this.bus,side*.83);
      const volume=gain(c,output);
      const motor=loop(c,filter(c,volume,'lowpass',520),buffers[i],.51+i*.38);
      return {output,motor,volume,air:air(output,820,.69,1.23+i*.41),body:air(output,160,.8,.32+i*.62)};
    });
    this.boosting=false;
  }
  // One-shots share the same limiter and mute control as the continuous mix.
  hit(t,hz,end,level,length,noise=false){
    const c=this.ctx,env=gain(c,this.master);
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(level,t+.006);
    env.gain.exponentialRampToValueAtTime(.0001,t+length);
    const source=noise?c.createBufferSource():c.createOscillator();
    let pitch;
    if(noise){
      const band=filter(c,env,'bandpass',hz,1);
      source.buffer=this.noise;source.connect(band);pitch=band.frequency;
    }else{
      source.connect(env);pitch=source.frequency;
    }
    pitch.setValueAtTime(hz,t);
    pitch.exponentialRampToValueAtTime(end,t+length*.87);
    source.start(t);source.stop(t+length+.01);
  }
  pop(t,volume,rate,side){
    const c=this.ctx,source=c.createBufferSource();
    source.buffer=this.fire;
    source.playbackRate.value=rate;
    const level=gain(c,this.pipes[side],volume);
    source.connect(level);
    source.start(t);
  }
  effect(kind,t=this.ctx.currentTime){
    if(kind==='boost'){
      this.pop(t,.29,.69,0);
      this.hit(t,145,720,.44,.47,true);
    }else if(kind==='lift'){
      this.hit(t,1310,260,.34,.36,true);
      for(const {at,gain,rate,side} of liftBursts)this.pop(t+at,gain,rate,side);
    }else if(kind==='shift'){
      this.pop(t,.31,.91,0);
      this.hit(t+.068,450,125,.31,.105,true);
    }else if(kind==='downshift'){
      this.pop(t,.17,.77,1);
      this.hit(t,220,570,.24,.14,true);
    }else if(kind==='impact'||kind==='smash'){
      const heavy=kind==='impact';
      this.hit(t,128,31,heavy?.57:.25,heavy?.54:.22);
      this.hit(t,3400,180,heavy?1.1:.62,heavy?.61:.24,true);
      this.hit(t+.045,6400,1560,.26,.34,true);
    }else if(kind==='charge'){
      this.hit(t,330,850,.19,.18,true);
      this.hit(t,170,265,.035,.1);
    }else if(kind==='coin')this.hit(t,550,290,.09,.09,true);
  }
  stop(){
    this.bus.gain.setTargetAtTime(0,this.ctx.currentTime,.018);
    this.tunnelTail.gain.setTargetAtTime(0,this.ctx.currentTime,.018);
    this.lastScroll=undefined;
    this.gear=0;this.boosting=false;
  }
  drive({speed,rpm,gear,boost=0,shift=0,wet=0,steer=0,passing=0,wake,
    scroll,tunnel=0,cover=0,rival=0,closing=0,pitch=1,side=0,rate=1,throttle=1},t=this.ctx.currentTime){
    const set=(param,value,s=.042)=>param?.setTargetAtTime(value,t,s);
    if(jointCrossed(this.lastScroll,scroll)){
      const gap=clamp(2.54/Math.max(1,speed*rate),.025,.15);
      for(const delay of [0,gap]){
        const volume=delay ? .065 : .092;
        this.hit(t+delay,109*rate,46*rate,volume,.086);
        this.hit(t+delay,620*rate,152*rate,volume*1.65,.065,true);
      }
    }
    this.lastScroll=scroll;
    const bay=Number.isFinite(scroll)&&bayOffset(scroll)>=0;
    const nitro=boost>boostThreshold;
    if(nitro!==this.boosting)this.effect(nitro?'boost':'lift',t);
    this.boosting=nitro;
    if(this.gear&&gear!==this.gear)this.effect(gear>this.gear?'shift':'downshift',t);
    this.gear=gear;
    const interruption=clamp((shift-.19)/.058);
    const load=(.55+.45*throttle)*(1-.59*interruption);
    const rev=clamp(rpm/8000);
    set(this.bus.gain,1,.028);
    set(this.reflections.gain,cover*.31,.07);
    set(this.tunnelTail.gain,tunnel,.078);
    for(const b of this.banks){
      set(b.source.playbackRate,clamp(rpm/3600*rate,.2,2.4),.024);
      set(b.volume.gain,(.19+.106*boost)*load,.016);
      set(b.bypass.gain,(.062+.037*rev+.128*boost)*load,.022);
      set(b.tone.frequency,340+rev*412+boost*175);
    }
    set(this.intake.tone.frequency,(145+rev*350)*rate);
    set(this.intake.volume.gain,(.23+boost*.17)*load);
    set(this.wind.volume.gain,clamp(speed/85)*(bay ? .32 : .21)*(1-.64*tunnel));
    set(this.wind.tone.frequency,(bay?385:260)+speed*8,.15);
    set(this.tires.volume.gain,clamp(speed/30)*(.019+.12*wet*(1-tunnel)+.08*Math.abs(steer)));
    set(this.plenum.volume.gain,(.26+boost*.56)*load,.046);
    set(this.plenum.tone.frequency,85+rev*99+boost*13,.12);
    for(let i=0;i<2;i++){
      const channel=i?wake?.right:wake?.left;
      const level=channel?.level??passing*.5;
      const {air,body,output,motor,volume}=this.wakes[i];
      const mass=channel?.weight??0;
      set(volume.gain,level>0?(channel?.body??0)*(.145+.085*mass):0,.036);
      if(level>0){
        set(output.pan,(i?1:-1)*(channel?.pan??.83),.019);
        set(motor.playbackRate,(1.02-.47*mass)*(channel?.doppler??1)*rate,.024);
      }
      set(air.volume.gain,level*(.61+.16*wet*(1-tunnel)),.022);
      set(body.volume.gain,level*(.46+.44*mass),level>0?.025+.018*mass:.055+.049*mass);
      if(level>0){
        const pitch=channel?.tone??passing;
        set(air.tone.frequency,(470+1280*pitch)*rate,.024);
        set(body.tone.frequency,(132+118*pitch-52*mass)*rate,.038);
      }
    }
    set(this.otherPan.pan,clamp(side,-1,1));
    set(this.other.gain,rival*.24);
    set(this.rival.playbackRate,clamp((1.3+closing*.023)*rate*pitch,.6,2.2));
  }
}
