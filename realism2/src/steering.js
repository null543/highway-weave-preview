import {ROAD_HALF} from './highway.js';

const edge=ROAD_HALF-.95;
const clamp=x=>Math.max(-edge,Math.min(edge,x));

// One continuous road coordinate shared by touch, mouse and keyboard.
// Discard excess drag at the guardrail so reversing works immediately.
export class Steering {
  begin(x,width){
    this.last=x;
    this.metresPerPixel=ROAD_HALF/(2*Math.max(1,Math.min(120,width*.2)));
  }
  drag(target,x){
    const dx=x-this.last;
    this.last=x;
    return clamp(target+dx*this.metresPerPixel);
  }
  step(target,axis,dt){
    return clamp(target+axis*7.5*dt);
  }
}
