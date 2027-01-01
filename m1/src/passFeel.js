import {haptic} from './haptics.js';

const unit=x=>Math.max(0,Math.min(1,x));
export function doppler(relative,d,dx){
  const radial=relative*d/Math.max(.1,Math.hypot(dx,d));
  return 343/(343-Math.max(-65,Math.min(65,radial)));
}
const side=()=>({level:0,tone:0,weight:0,pan:0,doppler:1,body:0,wind:0});

// Use the same clearance as the swept collision test. Sample the space
// beside the doors, so a last-second turn away cannot earn a precision pass.
export function clearance(car,x,lateral=car.lateral){
  return Math.abs(x-lateral)-car.hitW-.72;
}

function pulse(level){
  if(window.webkit?.messageHandlers?.milqHaptics)haptic('nearmiss');
  else if(typeof navigator!=='undefined'&&navigator.vibrate){
    try{navigator.vibrate(Math.round(6+level*13))}catch{}
  }
}

export class PassFeel{
  left=side();
  right=side();
  pressure=0;
  lean=0;
  nextPulse=0;
  constructor(feedback=pulse){this.feedback=feedback}
  trail=0;
  drift=0;
  surge=0;
  sample(car,x,relative,rival=false){
    if(!car.group.visible||car.smashed||Math.abs(car.d)>16)return 0;
    const dx=Math.abs(car.lateral-x);
    const gap=rival?dx-1.54:clearance(car,x);
    if(gap<0||gap>3.6)return 0;
    const rush=unit(Math.abs(relative)/38);
    const near=unit(3.6-gap)/(1+gap*1.35);
    const weight=car.kind==='truck'?1:car.kind==='van'?.67:.35;
    const span=2.3+weight*1.95;
    const distance=Math.hypot(dx,car.d);
    const level=near*(.12+.88*rush)*(.8+.34*weight)/(1+(car.d/span)**2);
    const ear=car.lateral<x?this.left:this.right;
    // The projected velocity reverses at the door, including rear approaches.
    if(level>ear.level){
      ear.level=level;
      ear.tone=rush*(.67+.33*car.d*Math.sign(relative)/distance);
      ear.weight=weight;
      ear.pan=.26+.68*dx/distance;
      ear.doppler=doppler(relative,car.d,dx);
      ear.body=rival||car.express?0:level;
    }
    const wind=level*unit((Math.abs(relative)-2)/12);
    ear.wind=Math.max(ear.wind,wind);
    return !rival&&gap<1.1&&((car.d<=0&&car.beforeD>0)||(car.d>=0&&car.beforeD<0))?wind:0;
  }
  update(run,dt){
    const {speed,playerX,traffic,time}=run;
    this.left.level=this.right.level=this.left.wind=this.right.wind=0;
    let tap=0;
    for(const car of traffic){
      tap=Math.max(tap,this.sample(car,playerX,speed-(car.worldSpeed??speed)));
    }
    const rival=run.partner||run.leader||run.opponent;
    if(rival)this.sample(rival,playerX,-(rival.rate??run.track?.depth.v??0),true);
    // Compare the current speed with a slower follower to catch acceleration
    // without differentiating network samples or reacting to the spawn speed.
    this.cruise??=speed;
    this.cruise+=(speed-this.cruise)*-Math.expm1(-dt*3);
    const pull=Math.tanh((speed-this.cruise)/9);
    this.surge+=(pull-this.surge)*-Math.expm1(-dt*9);
    if(tap>0&&time>=this.nextPulse){
      this.nextPulse=time+.19;
      this.feedback(unit(tap));
    }
    const l=this.left.wind,r=this.right.wind;
    // A slower envelope follows the pressure peak, then pulls back gently.
    this.trail+=(this.pressure-this.trail)*-Math.expm1(-dt*5);
    this.drift+=(this.lean-this.drift)*-Math.expm1(-dt*6);
    const target=unit(l+r);
    this.pressure+=(target-this.pressure)*-Math.expm1(-dt*(target>this.pressure?25:8));
    this.lean+=(l-r-this.lean)*-Math.expm1(-dt*17);
  }
}
