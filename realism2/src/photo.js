import * as THREE from 'three';

// The pack is immutable after startup. A failed component falls back independently
// to the procedural art, without replacing geometry in the middle of a race.
export const photo={};
const shared=new WeakSet();
export const isPhotoResource=resource=>shared.has(resource);
const file=name=>new URL('../assets/p2/'+name,import.meta.url).href;
function repeat(texture,x,y){
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(x,y);
  texture.anisotropy=2;
  return texture;
}
async function loadModel(url){
  const [{GLTFLoader},{MeshoptDecoder}]=await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),import('three/addons/libs/meshopt_decoder.module.js')]);
  const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  return scene;
}
async function gloveModel(){
  const glove=await loadModel(new URL('../assets/astra/driver-glove.glb',import.meta.url).href);
  if(!glove.getObjectByName('Palm')?.isMesh)throw Error('Missing glove palm');
  glove.traverse(part=>{if(part.geometry)shared.add(part.geometry)});
  return {glove};
}
async function models(){
  const scene=await loadModel(file('night-gt.glb'));
  const body=scene.getObjectByName('GTBody').geometry;
  const dash=scene.getObjectByName('GTDash').geometry;
  if(!body.index||!dash.attributes.color||!dash.attributes.uv)throw Error('Incomplete GT mesh');
  return {body,dash};
}
async function environment(){
  const {HDRLoader}=await import('three/addons/loaders/HDRLoader.js');
  const night=await new HDRLoader().loadAsync(file('night.hdr'));
  // Three prefilters this HDR once with PMREM for the various paint finishes.
  // The source includes naked bulbs > 19000. Limit their energy before
  // convolution so one texel cannot turn the entire bonnet pink.
  const pixels=night.image.data;
  const {fromHalfFloat:read,toHalfFloat:write}=THREE.DataUtils;
  for(let i=0;i<pixels.length;i+=4){
    const peak=Math.max(pixels[i],pixels[i+1],pixels[i+2]);
    if(peak<=0x4400)continue;
    const gain=1/(1+(read(peak)-4)/85);
    for(let c=i;c<i+3;c++)pixels[c]=write(read(pixels[c])*gain);
  }
  night.mapping=THREE.EquirectangularReflectionMapping;
  return {night};
}
async function surfaces(renderer){
  const {KTX2Loader}=await import('three/addons/loaders/KTX2Loader.js');
  const loader=new KTX2Loader().setWorkerLimit(2).detectSupport(renderer);
  try{
    const [road,leather]=await Promise.allSettled(['asphalt_03','leather_red_02'].map(name=>loader.loadAsync(file(name+'.ktx2'))));
    const result={};
    if(road.value)result.road=repeat(road.value,3,4);
    if(leather.value)result.leather=repeat(leather.value,1,1);
    for(const entry of [road,leather])if(entry.reason)console.warn(entry.reason);
    return result;
  }finally{loader.dispose()}
}
async function aggregate(){
  const albedo=repeat(await new THREE.TextureLoader().loadAsync(file('asphalt.webp')),3,4);
  albedo.colorSpace=THREE.SRGBColorSpace;
  return {albedo};
}
export async function preparePhoto(renderer){
  const pending={};
  const jobs=[models(),gloveModel(),environment(),surfaces(renderer),aggregate()].map(task=>
    task.then(loaded=>Object.assign(pending,loaded)).catch(error=>console.warn('Photo fallback',error)));
  let timer;
  await Promise.race([Promise.all(jobs),new Promise(resolve=>{timer=setTimeout(resolve,15000)})]);
  clearTimeout(timer);
  for(const [key,value] of Object.entries(pending)){
    photo[key]=value;
    shared.add(value);
  }
  Object.freeze(photo);
}
