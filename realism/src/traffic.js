import {LANES} from './highway.js';

// Reference distance is shared by the pack. Bounded speed differences let
// neighbours trade places without catching the preceding pack. All paths
// cross -5 together with their reference, preserving the room's pass count.
export function trafficPose(car,d,closing,speed,time,viewOffset=0){
  const plan=car.plan;
  const drift=Math.tanh((d+5)/51);
  car.d=d+plan.pace*drift+viewOffset;
  car.worldSpeed=speed-closing*(1+plan.pace*(1-drift*drift)/51);
  // Drivers approaching a slower group brake and then ease back onto the
  // throttle. The offset and its derivative vanish before the pass zone.
  const reaction=plan.reaction||0;
  const phase=Math.min(1,Math.max(0,(112-d)/78));
  const wave=Math.sin(Math.PI*phase);
  car.d-=reaction*wave*wave;
  car.worldSpeed-=reaction*closing*Math.PI/78*Math.sin(2*Math.PI*phase);
  car.braking=reaction>0&&phase>0&&phase<.32;
  car.group.brake?.(car.braking);
  const finish=plan.finish;
  // A cautious driver waits a moment before committing to a merge.
  // Warp the phase and its derivative together so yaw follows the wheels.
  const t=Math.min(1,Math.max(0,(finish+57-d)/57));
  const delay=reaction*.018;
  const u=t-delay*Math.sin(Math.PI*t)**2;
  const rate=1-delay*Math.PI*Math.sin(2*Math.PI*t);
  const shift=LANES[plan.lane]-LANES[plan.start];
  const vx=shift*30*u*u*(1-u)*(1-u)*closing*rate/57;
  car.yaw=vx===0?0:Math.atan2(vx,Math.max(14,car.worldSpeed));
  const path=u===1?LANES[plan.lane]:LANES[plan.start]+shift*u*u*u*(10+u*(6*u-15));
  // A small correction toward the lane centre under braking. Ease out
  // before the close pass so the driver cannot swerve into the player.
  const correction=plan.correction||0;
  const f=Math.min(1,Math.max(0,(109-d)/54));
  car.lateral=path+plan.bias+correction*Math.sin(Math.PI*f)**2;
  car.yaw+=Math.atan2(correction*closing*Math.PI/54*Math.sin(2*Math.PI*f),Math.max(14,car.worldSpeed));
  if(shift!==0){
    const blink=d<finish+84&&d>finish&&time%.64<.35;
    car.group.signal(blink?Math.sign(shift):0);
  }else if(car.braking&&plan.hazard&&d>24){
    car.group.signal(time%.56<.28?2:0);
  }else{
    car.group.signal(0);
  }
}

// A manoeuvre only uses an empty neighbouring lane. Never start halfway
// through the indicator sequence when spawning the first nearby vehicles.
export function planPack(rows,d,random=Math.random,reserved){
  const taken=new Set(rows.map(r=>r.lane));
  taken.add(reserved);
  for(const row of rows){
    row.start=row.lane;
    row.finish=38+random()*11;
    if(d+row.offset<row.finish+84||random()>.56)continue;
    const left=row.lane-1,right=row.lane+1;
    const spare=[left,right].filter(i=>i>=0&&i<4&&!taken.has(i));
    if(!spare.length)continue;
    row.start=spare[Math.floor(random()*spare.length)];
    taken.add(row.start);
  }
  return rows;
}

export function assignDriver(car,row,random=Math.random){
  const truck=car.kind==='truck';
  const style=random();
  const fast=style<.28&&!truck&&car.kind==='sedan';
  const cautious=style>.72;
  const pace=truck?5+3*random():car.kind==='van'?1+4*random():fast?-10+random()*6:-8+random()*9;
  const spread=truck?.05:fast?.12:cautious?.26:.22;
  car.plan={lane:row.lane,start:row.start,finish:row.finish??42,pace,bias:(random()-.5)*spread};
  car.plan.exit=row.exit;
  car.plan.reaction=row.reaction??0;
  car.plan.hazard=truck?car.plan.reaction>=3.8:cautious&&car.plan.reaction>=4;
  if(car.plan.reaction&&row.start===row.lane)car.plan.correction=-car.plan.bias*.9;
  car.reference=car.d;
  car.yaw=0;
  car.group.signal(0);
  car.lateral=LANES[row.start]+car.plan.bias;
}

// Resolve both seats from the same road coordinate and room seed. The two
// vehicles never share either their starting lanes or their destinations.
export function duoDriver(car,k,lane,other,second){
  const side=(k&256)?1:-1;
  const start=lane+side;
  const merge=second && start>=0 && start<4 && start!==other && (k&32);
  car.plan??={};
  car.plan.lane=lane;
  car.plan.start=merge?start:lane;
  car.plan.pace=second?5+(k%4):-5-(k%4);
  car.plan.bias=0;
  car.plan.finish=52;
  car.plan.reaction=second&&(k&16)?4.5:0;
}
