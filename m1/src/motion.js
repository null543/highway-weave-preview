// Fixed substeps shared by local steering and short remote predictions.
export function steerBody(body,dt,boost=0){
  const count=Math.max(1,Math.ceil(dt*240)), h=dt/count;
  const maxAccel=62-boost*4;
  for(let i=0;i<count;i++){
    const dx=body.targetX-body.playerX;
    // Allow room to brake. Both speed and grip saturate continuously so
    // a new swipe can reverse the line without snapping position or velocity.
    const desired=8*Math.tanh(dx*1.27);
    const acc=maxAccel*Math.tanh((desired-body.playerVX)*32/maxAccel);
    const v=body.playerVX+acc*h;
    body.playerX+=(body.playerVX+v)*.5*h;
    body.playerVX=v;
    if(Math.abs(body.playerX)>3.85){
      body.playerX=Math.sign(body.playerX)*3.85;
      body.playerVX=0;
    }
  }
}

export function projectLane(sample,seconds){
  const body={playerX:sample.x,playerVX:sample.vx||0,targetX:sample.target??sample.x};
  steerBody(body,Math.max(0,Math.min(.24,seconds)),sample.power||0);
  return body;
}

// Estimate server time on a monotonic local clock. A slow response must not
// reset the route clock or cause the speedometer to jump on every update.
export class RaceClock {
  samples=[];
  sync(s,start,end){
    const rtt=end-start;
    const offset=s.now-(start+end)/2;
    this.samples.push({rtt,offset});
    if(this.samples.length>18)this.samples.shift();
    const best=[...this.samples].sort((a,b)=>a.rtt-b.rtt).slice(0,5).map(x=>x.offset).sort((a,b)=>a-b);
    const mid=best[best.length>>1];
    if(this.offset===undefined||Math.abs(this.offset-mid)>500)this.offset=mid;
    else this.offset+=(mid-this.offset)*.24;
  }
  age(s,now){
    return Math.max(0,Math.min(2.5,(now+this.offset-s.now)/1000));
  }
}

const limit=(v,min,max)=>Math.max(min,Math.min(max,v));

// Evaluate a trajectory on the race clock instead of moving a mesh when a
// packet arrives. Limit tangents so interpolation never overshoots a lane.
class Path {
  constructor(){this.samples=[]}
  push(point){
    const q=this.samples;
    if(!Number.isFinite(point.t)||point.t<=q.at(-1)?.t)return;
    q.push(point);
    if(q.length>40)q.shift();
  }
  at(t,lane){
    const q=this.samples;
    while(q.length>2 && q[1].t<=t)q.shift();
    const [a,b]=q;
    if(t<=a.t)return a.x;
    if(b && t<b.t){
      const seconds=b.t-a.t, u=(t-a.t)/seconds;
      const delta=b.x-a.x;
      if(Math.abs(delta)<.00001)return a.x;
      const left=limit(a.vx*seconds/delta,0,2);
      const right=limit(b.vx*seconds/delta,0,2);
      return a.x+delta*u*(u*(3-2*u)+(1-u)*((1-u)*left-u*right));
    }
    const p=b||a;
    const age=t-p.t;
    if(lane)return projectLane(p,age).playerX;
    // In a long gap coast briefly and ease to a halt instead of extrapolating
    // through the other vehicle and snapping back on receipt of the next fix.
    const extra=Math.max(0,age-.13);
    const coast=Math.min(age,.13)+.18*-Math.expm1(-extra/.18);
    return limit(p.x+p.vx*coast,-14,14);
  }
}

// A speed-limited guide followed by two damped stages. The output keeps
// continuous velocity even when a delayed packet corrects the guide sharply.
class Axis {
  constructor(value,speed,rate,accel){
    this.guide=this.mid=this.x=value;
    this.v=0;
    this.midV=0;
    this.accel=accel;
    this.speed=speed;
    this.rate=rate;
  }
  step(target,h){
    const k=-Math.expm1(-this.rate*h);
    const shift=limit((target-this.guide)*(this.accel?Math.min(1,k*2):k),-this.speed*h,this.speed*h);
    this.guide+=shift;
    if(!this.accel){
      this.mid+=(this.guide-this.mid)*k;
      this.x+=(this.mid-this.x)*k;
      this.v=this.rate*(this.mid-this.x);
      return;
    }
    // Bound acceleration even after packet loss or a sudden reversal. Use
    // stopping distance so we ease off before reaching a stationary target.
    const delta=this.guide-this.mid;
    const soft=this.accel/this.rate;
    const desired=Math.sign(delta)*(Math.sqrt(soft*soft+2*this.accel*Math.abs(delta))-soft);
    this.midV+=limit(limit(desired,-this.speed,this.speed)-this.midV,-this.accel*h,this.accel*h);
    this.mid+=this.midV*h;
    this.x+=(this.mid-this.x)*k;
    this.v=this.rate*(this.mid-this.x);
  }
}

export class PartnerMotion {
  constructor(x,gap){
    this.lane=new Path();
    this.range=new Path();
    this.side=new Axis(x,8.5,50,72);
    this.depth=new Axis(gap,11,21,0);
    this.delay=.055;
  }
  update(time,step,packet,s,sign,direct){
    this.lane.push(packet);
    this.range.push({t:s.elapsed,x:sign*s.gap,vx:sign*s.v});
    // Slowly adjust the playout delay when the route changes. A temporary
    // switch to HTTP must not rewind the visual clock.
    const n=Math.max(1,Math.ceil(Math.min(step,.12)*240));
    const h=Math.min(step,.12)/n;
    for(let i=0;i<n;i++){
      const t=time-(n-1-i)*h;
      this.delay+=limit((direct ? .032 : .08)-this.delay,-.08*h,.08*h);
      this.side.step(this.lane.at(t-this.delay,true),h);
      this.depth.step(this.range.at(t-.09,false),h);
    }
  }
}
