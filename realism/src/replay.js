// Timeline in simulation seconds. Sample on a time grid so irregular display
// intervals don't permanently reduce a 30 Hz recording to 20 Hz.
const WINDOW=4.5,STEP=1/30;

function vehicle(car,out){
  if(!car||car.active===false)return null;
  out??={};
  out.x=car.lateral;out.d=car.d;out.y=car.group.position.y;
  out.smashed=!!car.smashed;
  out.roll=car.ride?.roll??car.group.rotation.z;
  out.pitch=car.ride?.pitch;out.steer=car.ride?.steer;
  out.brake=car.group.braking;out.turn=car.group.turn;out.yaw=car.yaw||0;
  return out;
}

function props(pool,out){
  for(let i=0;i<pool.length;i++){
    const item=pool[i];
    if(!item.active){out[i]=null;continue}
    const pose=out[i]??=[];
    pose[0]=item.lateral;pose[1]=item.d;pose[2]=item.spin;
  }
}

export class ReplayRecorder {
  constructor(){
    this.frames=[];
    this.impact=null;
    this.next=0;
  }

  record(run){
    const t=run.time;
    const hit=run.state==='over'&&this.impact===null;
    if(hit)this.impact=t;
    if(!hit&&t+1e-6<this.next)return;
    this.next=hit||!this.frames.length?t+STEP:this.next+STEP;
    if(this.next<=t+1e-6)this.next=t+STEP;

    // Recycle only expired snapshots. The entire lead-in is pinned on impact.
    let f;
    if(this.impact===null){
      while(this.frames.length&&this.frames[0].t<t-WINDOW)f=this.frames.shift();
    }
    f??={sky:{},cars:[],coins:[],pads:[]};
    const {highway,weather,ride,power}=run.cockpit;
    const sky=weather.current;
    for(const key in sky){
      const value=sky[key];
      if(value.isColor){
        if(f.sky[key])f.sky[key].copy(value);
        else f.sky[key]=value.clone();
      }else f.sky[key]=value;
    }
    f.leader=vehicle(run.leader,f.leader);
    if(f.leader){
      this.brake??=run.leader.group.getObjectByName('brake');
      f.leader.brake=this.brake.visible;
      f.leader.signal=run.indicators.left[0].visible?-1:run.indicators.right[0].visible?1:0;
      f.leader.glow=run.leader.glow.opacity;
    }
    f.opponent=vehicle(run.opponent,f.opponent);
    if(f.opponent){
      f.opponent.brake=!!run.opponent.braking;
      f.opponent.flash=run.opponent.flashSide;
      f.opponent.stage=run.stage;
    }
    const gate=run.nextCheckpoint??run.nextTrap;
    f.gate=gate==null?null:gate-run.meters;
    f.roll=ride.roll;f.pitch=ride.pitch;f.steer=ride.steer;
    f.turn=run.cockpit.glance||0;
    f.yaw=run.chase.yaw;f.rpm=power.rpm;f.shift=power.shift;
    f.flash=power.flash;f.gear=power.gear;f.boost=run.boostBlend;
    f.t=t;f.scroll=highway.scroll;f.speed=run.speed;f.px=run.playerX;f.vx=run.playerVX;
    if(run.state==='playing'){
      f.wake??={left:{},right:{}};
      Object.assign(f.wake.left,run.feel.left);
      Object.assign(f.wake.right,run.feel.right);
    }else f.wake=null;
    for(let i=0;i<run.traffic.length;i++)f.cars[i]=vehicle(run.traffic[i],f.cars[i]);
    props(run.coins,f.coins);
    props(run.pads,f.pads);
    this.frames.push(f);
  }
}
