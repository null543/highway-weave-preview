// Lay out overtakes in relative metres. Each group closes the previous
// opening, but leaves a reachable adjacent lane clear for the next move.
export class WeaveTraffic {
  lane=1;
  direction=1;
  distance=65;
  index=0;
  constructor(random=Math.random,density=1){
    this.random=random;
    this.density=density;
  }
  next(speed){
    const from=this.lane,random=this.random;
    if(from===0||from===3)this.direction=from===0?1:-1;
    else if(this.index&&random()<.58)this.direction*=-1;
    const to=this.lane=from+this.direction;
    const rows=[{lane:from,offset:0}];
    const remaining=[0,1,2,3].filter(i=>i!==from&&i!==to);
    if(random()<.5)remaining.reverse();
    // Mix short packs, staggered diagonals and longer stretches of open road.
    const tight=this.index>0&&random()<[0,.27,.54][this.density];
    if(tight||random()<[.25,.75,.96][this.density])rows.push({lane:remaining[0],offset:2+random()*10});
    if(tight)rows.push({lane:remaining[1],offset:-2-random()*4});
    const d=this.distance;
    const difficulty=Math.min(1,this.index/15);
    const gap=Math.max(47,Math.min(38,speed*.54)*1.32)+random()**2*21+8*(1-difficulty);
    this.distance+=Math.max(42,gap*[1.35,1,.85][this.density]);
    this.index++;
    return {d,rows,to};
  }
  advance(speed,dt){
    const closing=Math.min(38,speed*.54);
    this.distance-=closing*dt;
    return speed-closing;
  }
}

// A completed pass counts once the tail is clear. Driving straight down
// the gap between two cars cannot give two steps of the same weave.
export function passChain(previous,now,x,side){
  const live=previous&&now-previous.time<4;
  const changed=live&&Math.abs(x-previous.x)>=1.55;
  const crossed=changed&&side!==previous.side;
  const count=changed?Math.min(8,previous.count+1):1;
  return {x,side,time:now,count,crossed:!!crossed};
}

// Intersect the lateral and longitudinal overlap intervals within one frame.
// On a slow phone, a corner contact may begin and end between two renders.
export function touches(x0,x1,d0,d1,width,front,back){
  const dz=d1-d0;
  let start=0,end=1;
  if(Math.abs(dz)<1e-8){
    if(d1>=front||d1<=-back)return false;
  }else{
    const t0=(front-d0)/dz,t1=(-back-d0)/dz;
    start=Math.max(0,Math.min(t0,t1));
    end=Math.min(1,Math.max(t0,t1));
    if(start>=end)return false;
  }
  const a=x0+(x1-x0)*start,b=x0+(x1-x0)*end;
  return Math.min(a,b)<width&&Math.max(a,b)>-width;
}
