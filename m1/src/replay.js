// Timeline in simulation seconds. Sampling can be irregular on mobile, so the
// camera and vehicles interpolate by timestamp, never by frame number.
const WINDOW = 4.5;

function vehicle(car) {
  if (!car || car.active === false) return null;
  const {position,rotation}=car.group;
  return {x:car.lateral,d:car.d,y:position.y,roll:car.ride?.roll??rotation.z,pitch:car.ride?.pitch,steer:car.ride?.steer,brake:car.group.braking,turn:car.group.turn,yaw:car.yaw||0};
}

export class ReplayRecorder {
  constructor() {
    this.frames=[];
    this.impact=null;
  }

  record(run) {
    const t=run.time;
    const hit=run.state==='over' && this.impact===null;
    if(hit)this.impact=t;
    const last=this.frames.at(-1);
    if(last && !hit && t-last.t<1/30-1e-6)return;
    const {highway,weather}=run.cockpit;
    const sky={};
    for(const [key,value] of Object.entries(weather.current)){
      sky[key]=value.isColor?value.clone():value;
    }
    const leader=vehicle(run.leader);
    if(leader){
      leader.brake=run.leader.group.getObjectByName('brake').visible;
      leader.signal=run.indicators.left[0].visible?-1:run.indicators.right[0].visible?1:0;
      leader.glow=run.leader.glow.opacity;
    }
    const opponent=vehicle(run.opponent);
    if(opponent){
      opponent.brake=!!run.opponent.braking;
      opponent.flash=run.opponent.flashSide;
      opponent.stage=run.stage;
    }
    const gate=run.nextCheckpoint??run.nextTrap;
    this.frames.push({
      opponent,gate:gate==null?null:gate-run.meters,
      roll:run.cockpit.ride.roll,pitch:run.cockpit.ride.pitch,steer:run.cockpit.ride.steer,
      yaw:run.chase.yaw,rpm:run.cockpit.power.rpm,shift:run.cockpit.power.shift,flash:run.cockpit.power.flash,gear:run.cockpit.power.gear,boost:run.boostBlend,
      t,scroll:highway.scroll,sky,speed:run.speed,px:run.playerX,vx:run.playerVX,
      wake:run.state==='playing'?{left:{...run.feel.left},right:{...run.feel.right}}:null,
      cars:run.traffic.map(vehicle),leader,
      coins:run.coins.map(c=>c.active?[c.lateral,c.d,c.spin]:null),
      pads:run.pads.map(p=>p.active?[p.lateral,p.d]:null)
    });
    if(this.impact===null){
      while(this.frames[0].t<t-WINDOW)this.frames.shift();
    }
  }
}
