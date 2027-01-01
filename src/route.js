export const PERIOD=1008;
export const BAY_START=540, BAY_LENGTH=176, JOINT=22;
export function bayOffset(scroll){
  if(scroll<BAY_START)return -1;
  const u=(scroll-BAY_START)%PERIOD;
  return u<=BAY_LENGTH?u:-1;
}

// Absolute joint numbers prevent a frame boundary from playing a hit twice.
export function jointCrossed(before,after){
  if(!Number.isFinite(before)||!(after>before)||after-before>12)return false;
  const section=Math.floor((after-BAY_START)/PERIOD);
  if(section<0)return false;
  const entry=BAY_START+section*PERIOD;
  const n=Math.floor((after-entry)/JOINT);
  return n*JOINT<=BAY_LENGTH && before<entry+n*JOINT;
}
