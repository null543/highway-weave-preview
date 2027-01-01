// Visual suspension. Sample velocity, not position corrections from the network.
// Positive lateral acceleration loads the left wheels, lifting the right sill.
const limit=(v,m)=>Math.max(-m,Math.min(m,v));
export class Ride {
  load=0;
  roll=0; pitch=0; steer=0; rollRate=0; pitchRate=0;
  update(dt,vx,speed,road,d=0){
    if(!(dt>0))return;
    const curve=(road.slopeAt(d+4)-road.slopeAt(d-4))/8;
    const ay=limit((vx-(this.vx??vx))/dt+speed*speed*curve,20);
    const ax=limit((speed-(this.speed??speed))/dt,15);
    this.speed=speed;
    this.vx=vx;
    const count=Math.ceil(dt*120), h=dt/count;
    const target=limit(ay*2.54/Math.max(300,speed*speed),.13);
    for(let i=0;i<count;i++){
      // Tyres pick up lateral load before the sprung mass settles. On a
      // reversal the body must unload before it rolls to the other side.
      this.load+=(ay-this.load)*-Math.expm1(-32*h);
      this.rollRate+=((this.load*.00258-this.roll)*191-this.rollRate*18.6)*h;
      this.pitchRate+=((ax*.00155-this.pitch)*128-this.pitchRate*16)*h;
      this.roll+=this.rollRate*h;
      this.pitch+=this.pitchRate*h;
      this.steer+=(target-this.steer)*-Math.expm1(-17*h);
    }
  }
}
