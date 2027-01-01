export const boostThreshold=.18;
export const liftBursts=[
  {at:0,gain:.38,rate:1.08,side:1,light:1},
  {at:.087,gain:.25,rate:.83,side:0,light:.73},
  {at:.193,gain:.15,rate:1.21,side:1,light:.44}
];
export function liftFlash(age,dt){
  let light=0;
  for(const burst of liftBursts){
    if(age>=burst.at&&age-dt<burst.at)light=burst.light;
  }
  return light;
}

const limits=[0,46,79,112,134,160,190,225,271,345];

// The tachometer, paddles and exhaust all observe this one shift clock.
export class Powertrain {
  gear=0; previous=0; shift=0; rpm=0;
  flash=0; boosting=false; release=1;
  update(dt,kmh,boost){
    const roadSpeed=kmh/(1+.095*boost);
    const nitro=boost>boostThreshold;
    this.flash*=Math.exp(-dt*26);
    if(this.boosting&&!nitro){this.release=0;this.flash=1;}
    this.boosting=nitro;
    if(this.release<.21){
      this.release+=dt;
      this.flash=Math.max(this.flash,liftFlash(this.release,dt));
    }
    if(!this.gear){
      this.gear=limits.findIndex((v,i)=>i>0&&v>=roadSpeed);
      if(this.gear<0)this.gear=9;
      this.previous=this.gear;
    }
    this.shift=Math.max(0,this.shift-dt);
    if(!this.shift){
      this.previous=this.gear;
      if(this.gear<9&&roadSpeed>limits[this.gear])this.gear++;
      else if(this.gear>1&&roadSpeed<limits[this.gear-1]-8)this.gear--;
      if(this.previous!==this.gear){
        this.shift=.32;
        this.flash=this.gear>this.previous?.85:.43;
      }
    }
    const cut=Math.min(1,Math.max(0,(this.shift-.19)/.058));
    const blip=this.gear<this.previous?570:-485;
    const target=Math.max(850,Math.min(7850,roadSpeed/limits[this.gear]*5100+boost*1740+cut*blip));
    this.rpm+=(target-this.rpm)*-Math.expm1(-dt*14);
  }
}
