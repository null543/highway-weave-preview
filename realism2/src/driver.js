import {createGloveRig} from './astra/gloves.js';

// Keep the original driver API so cockpit and its sleeve anchors stay unchanged.
export function driver(group,wheel){
  return createGloveRig(group,wheel);
}
