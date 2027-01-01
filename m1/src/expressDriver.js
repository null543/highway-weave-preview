import {LANES} from './highway.js';

// One dedicated driver travels up an outside lane and settles into the
// slower flow. The clock is in relative metres so nitro cannot move a
// neighbouring pack through the driver between two frames.
const clearAhead=126;
const palette=[0x20b2b1,0xdbe6f2,0x3b4858,0x1c63d6,0x9b2740];
export class ExpressDriver {
  due=3;
  spawnIndex=0;
  constructor(run){
    const group=run.kit.make('sedan',3);
    group.visible=false;
    group.getObjectByName('paint').material.color.setHex(palette[0]);
    this.car={group,kind:'sedan',hitW:.8,hitL:1.85,active:false,express:true,yaw:0,flashing:false};
    run.root.add(group);
    run.traffic.push(this.car);
  }

  // Occasionally leave a gap in the optional side traffic. The primary
  // obstacle and every intended exit stay intact.
  reserve(rows,to,time){
    if(time>=this.due-2&&!this.car.active&&this.remaining===undefined){
      this.lane=to<2?3:0;
      this.remaining=3;
    }
    if(!this.remaining)return;
    if(to===this.lane||rows[0].lane===this.lane){
      this.remaining=0;
      return;
    }
    this.remaining--;
    const i=rows.findIndex(row=>row.lane===this.lane);
    if(i>0)rows.splice(i,1);
    return this.lane;
  }

  start(run){
    if(this.car.active||run.time<this.due||run.boostTime>0)return;
    for(const lane of this.lane===3?[3,0]:[0,3]){
      const x=LANES[lane];
      if(this.blocked(run,x))continue;
      if(run.traffic.some(c=>c.active&&c.d<clearAhead&&
        (c.plan?.exit===lane||c.plan?.start===lane||c.plan?.lane===lane||Math.abs(c.lateral-x)<2)))continue;
      if(run.route?.some(r=>r.d<clearAhead&&(r.from===lane||r.to===lane)))continue;
      const car=this.car;
      car.group.getObjectByName('paint').material.color.setHex(palette[this.spawnIndex++%palette.length]);
      Object.assign(car,{d:-21,lateral:x,active:true,passed:false,nearMissed:false,
        smashed:false,smashT:0,worldSpeed:run.speed,progress:0,yielding:false,flashing:false});
      car.group.visible=true;
      car.group.rotation.set(0,0,0);
      run.placeTrafficCar(car);
      this.remaining=undefined;
      this.due=run.time+10+Math.random()*6;
      return;
    }
    if(this.remaining===0)this.remaining=undefined;
  }

  blocked(run,x){
    return Math.min(Math.abs(run.playerX-x),Math.abs(run.targetX-x),
      Math.abs(run.playerX+.23*run.playerVX-x),Math.abs((run.leader?.lateral??0)-x))<2.1;
  }

  move(run,dt,closing){
    const car=this.car,old=car.d;
    if(!car.yielding&&old< -4.5&&(this.blocked(run,car.lateral)||run.boostTime>0)){
      car.yielding=true;
      car.rate=.61;
    }
    if(car.yielding){
      const distance=closing*dt;
      // Shed the approach speed early, always leaving the rear bumper clear.
      car.rate=Math.max(-.56,car.rate-distance*.064);
      car.d=Math.min(-4.5,old+distance*car.rate);
      car.group.brake(true);
      car.flashing=false;
    }else{
      car.progress+=closing*dt;
      const p=car.progress;
      // Integrate a smooth velocity transition from +0.61 to -1.
      const u=Math.min(1,Math.max(0,(p-56)/38));
      car.d=-21+.61*p-1.61*(38*u*u*u*(1-.5*u)+Math.max(0,p-94));
      car.group.brake(u>.02&&u<.95);
      const pulse=(run.time*4.5)%3;
      car.flashing=car.d< -3&&car.d> -19&&(pulse<.45||(pulse>.7&&pulse<1.15));
    }
    car.worldSpeed=run.speed+(car.d-old)/Math.max(dt,.00001);
    const done=car.yielding?car.d< -24:car.progress>94&&car.d< -8;
    if(done)car.flashing=false;
    return done;
  }
}
