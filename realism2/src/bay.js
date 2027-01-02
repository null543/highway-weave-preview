import * as THREE from 'three';
import {PERIOD,BAY_START,BAY_LENGTH,JOINT} from './route.js';

// A deterministic strip of rippled light reflected by the harbour. Its time
// uniform is driven by the race clock so it can also run backwards.
function water(){
  const c=document.createElement('canvas');
  c.width=1024;c.height=1024;
  const g=c.getContext('2d');
  let seed=113;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  g.fillStyle='#132944';g.fillRect(0,0,1024,1024);
  for(let i=0;i<13000;i++){
    g.fillStyle=i%2?'#7eaade26':'#07092447';
    g.fillRect(random()*1024,random()*1024,random()*36,1+random()*2);
  }
  for(let i=0;i<54;i++){
    const x=random()*1024;
    g.fillStyle=['#64eeff','#ffbf75','#fa6096','#b0c9ff'][i%4];
    for(let j=0;j<175;j++){
      g.globalAlpha=random()**3*.83;
      g.fillRect(x+(random()-.5)*29,random()*1024,5+random()*17,1+random()*3);
    }
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.repeat.set(2,1);
  const material=new THREE.MeshBasicMaterial({map});
  const phase={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.bayTime=phase;
    shader.vertexShader='uniform float bayTime;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv.x+=.004*sin(uv.y*186.+bayTime)+.002*cos(uv.y*89.-bayTime*.7);');
  };
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(242,BAY_LENGTH,1,128),material);
  sea.name='bay-water';
  sea.rotation.x=-Math.PI/2;
  return {sea,phase};
}

export function buildBay(road,land){
  // Split the terrain at the two quays to leave the surface below the deck.
  const approach=land.clone();
  road.root.add(approach);
  const span=new THREE.Group();
  span.name='bay-bridge';
  road.root.add(span);
  const {sea,phase}=water();
  sea.position.set(0,-2.35,-BAY_LENGTH/2);
  span.add(sea);
  const steel=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),400);
  steel.frustumCulled=false;
  steel.name='bridge-steel';
  span.add(steel);
  // Separate distant harbor cranes & moored vessels so bridge-steel stays rewind-identical.
  const harbor=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),64);
  harbor.frustumCulled=false;
  harbor.name='bay-harbor';
  span.add(harbor);
  const pose=new THREE.Object3D(),color=new THREE.Color();
  const along=new THREE.Vector3(0,1,0),v=new THREE.Vector3();
  let count,hcount,origin,previous=-1;
  function hblock(u,dx,y,w,h,d,tint){
    if(hcount>=64)return;
    pose.position.set(x(u)+dx,y,-u);
    pose.rotation.set(0,0,0);
    pose.scale.set(w,h,d);
    pose.updateMatrix();
    harbor.setMatrixAt(hcount,pose.matrix);
    harbor.setColorAt(hcount++,color.setHex(tint));
  }
  function x(u){return road.xAt(origin+u-road.scroll)}
  function write(tint){
    pose.updateMatrix();
    steel.setMatrixAt(count,pose.matrix);
    steel.setColorAt(count++,color.setHex(tint));
  }
  function block(u,dx,y,w,h,d,tint){
    pose.position.set(x(u)+dx,y,-u);
    pose.rotation.set(0,0,0);
    pose.scale.set(w,h,d);
    write(tint);
  }
  function beam(a,b,ax,bx,ay,by,width,depth,tint){
    const from=x(a)+ax,to=x(b)+bx;
    v.set(to-from,by-ay,a-b);
    pose.position.set((from+to)/2,(ay+by)/2,-(a+b)/2);
    pose.scale.set(width,v.length(),depth);
    pose.quaternion.setFromUnitVectors(along,v.normalize());
    write(tint);
  }
  function rebuild(){
    count=0;
    for(const side of [-1,1]){
      const blue=side<0?0x4ce4ff:0x9588ff;
      for(const u of [44,132]){
        // Inward leaning legs, crosshead and fan of paired stay cables.
        beam(u,u,side*7.7,side*5.25,-2.5,28,1.48,2.1,0x596a92);
        beam(u-1.07,u-1.07,side*7.7,side*5.25,.25,28,.26,.1,blue);
        block(u,side*5.25,28.22,1.54,.48,2.2,0xf5ebd6);
        block(u,side*5.25,28.82,.38,.72,.38,0xff3d53);
        for(const direction of [-1,1]){
          for(let k=0;k<8;k++){
            const start=u+direction*(9+4.6*k);
            beam(start,u,side*6.17,side*(6.55-.16*k),.84,12+2.06*k,.09,.09,
              k%3===1?blue:0xd9e8ff);
            block(start,side*6.14,.55,.42,1.05,.64,0x98aaca);
          }
        }
      }
      for(let u=0;u<BAY_LENGTH;u+=4){
        beam(u,u+4,side*5.9,side*5.9,.84,.84,.12,.12,blue);
        beam(u,u+4,side*6,side*6,-.29,-.29,.34,.64,0x233d61);
        if(u%8===0)block(u,side*5.75,1.03,.22,.38,.29,0xffca77);
      }
    }
    for(const u of [44,132]){
      block(u,0,21,12,.98,1.65,0x536183);
      block(u,0,20.54,11,.16,1.76,0xbdeaff);
    }
    for(let u=0;u<=BAY_LENGTH;u+=JOINT){
      block(u,0,.022,9.58,.012,.16,0x152039);
      block(u,0,.027,9.58,.012,.033,0x8e9da9);
    }
    steel.count=count;
    steel.instanceMatrix.needsUpdate=steel.instanceColor.needsUpdate=true;
    // Rebuild distant port cranes and moored vessels over the bay water.
    hcount=0;
    for(const [u,side,shift] of [[32,-1,68],[86,-1,82],[62,1,70],[126,1,84]]){
      const cx=side*shift;
      hblock(u,cx,10,1.4,24,1.4,0xd63932);
      hblock(u,cx,22,1.6,2.2,1.6,0xf2f4f8);
      hblock(u,cx-side*8,21.5,18,1.2,1.3,0xe2473b);
      hblock(u,cx-side*16,23.2,.9,.9,.9,0xffb748);
      hblock(u,cx,15.5,1.6,2.2,1.6,0xf2f4f8);
      hblock(u,cx+side*2.2,-1.1,6.5,2.4,9,0x23314a);
    }
    for(const [u,side,shift] of [[24,1,52],[98,-1,54],[148,1,58]]){
      const sx=side*shift;
      hblock(u,sx,-1.2,4.8,2.1,26,0x1d2638);
      hblock(u,sx,.4,4.2,1.4,17,side<0?0x8a2c32:0x24557a);
      hblock(u,sx,2.2,3.4,2.4,3.4,0xe8edf5);
      hblock(u,sx,3.9,.5,.5,.5,0xffffff);
      hblock(u,sx-2.3,.6,-11,.55,.55,0xff3a40);
      hblock(u,sx+2.3,.6,-11,.55,.55,0x2cff88);
    }
    harbor.count=hcount;
    harbor.instanceMatrix.needsUpdate=harbor.instanceColor.needsUpdate=true;
  }
  return (s,time)=>{
    const section=Math.max(0,Math.ceil((road.scroll-BAY_START-BAY_LENGTH-40)/PERIOD));
    origin=BAY_START+section*PERIOD;
    const d=origin-road.scroll;
    land.position.z=-d-BAY_LENGTH-450;
    approach.position.z=450-d;
    span.position.z=-d;
    span.visible=d<420;
    if(!span.visible)return;
    if(previous!==section){rebuild();previous=section}
    phase.value=time*1.65;
    // Harmonize bay water, steel and harbor luminance with rainy midnight approaches.
    const rainDim=1-.18*(s.rain||0)*(s.night||0);
    sea.material.color.copy(s.skyHorizon).lerp(s.sunColor,.26).multiplyScalar((1.18+.14*(1-s.night))*rainDim);
    steel.material.color.setScalar((.68+.24*s.lamp)*rainDim);
    harbor.material.color.setScalar((.48+.42*s.lamp)*rainDim);
  };
}
