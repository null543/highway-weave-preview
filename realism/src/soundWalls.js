import * as THREE from 'three';
import {bayOffset} from './route.js';
import {tunnelAt} from './tunnel.js';

// Ribbed acoustic panels along the exposed approach sections. All panels
// share a single draw and are positioned by absolute distance for replay.
export function soundWalls(road){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=192;
  const g=canvas.getContext('2d');
  const face=g.createLinearGradient(0,0,0,192);
  face.addColorStop(0,'#383d49');
  face.addColorStop(.14,'#8894a5');
  face.addColorStop(.87,'#4c5868');
  face.addColorStop(1,'#2c3039');
  g.fillStyle=face;g.fillRect(0,0,512,192);
  for(let i=6;i<192;i+=5){
    g.fillStyle='#242933';g.fillRect(0,i,512,1);
    g.fillStyle='#a2abb9';g.fillRect(0,i+1,512,1);
  }
  for(const x of [0,256]){
    g.fillStyle='#1d2534';g.fillRect(x,0,16,192);
    g.fillStyle='#626e83';g.fillRect(x,0,11,192);
    g.fillStyle='#bac3c8';g.fillRect(x,0,2,192);
  }
  g.fillStyle='#171d2a';g.fillRect(0,0,512,7);
  g.fillStyle='#adc4ce';g.fillRect(0,0,512,3);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,roughness:.56});
  road.light.bind(mat,'rail');
  const walls=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),mat,116);
  walls.frustumCulled=false;
  walls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  walls.name='acoustic-panels';
  road.root.add(walls);
  const pose=new THREE.Object3D();
  return ()=>{
    let count=0;
    const first=Math.floor((road.scroll-22)/4.5);
    for(let i=first;i<first+58;i++){
      const start=i*4.5;
      if(bayOffset(start)>=0||bayOffset(start+4.5)>=0||tunnelAt(start)>=0||tunnelAt(start+4.5)>=0)continue;
      const d=start-road.scroll;
      const x=road.xAt(d),dx=road.xAt(d+4.5)-x;
      pose.rotation.y=-Math.atan2(4.5,dx);
      for(const side of [-1,1]){
        const phase=((i+(side<0?6:0))%23+23)%23;
        if(phase>=17)continue;
        const h=phase<2||phase>=15?.69:1.26;
        pose.position.set(x+dx*.5+side*6.11,.7+h*.5,-d-2.25);
        pose.scale.set(Math.hypot(4.5,dx)+.005,h,1);
        pose.updateMatrix();
        walls.setMatrixAt(count++,pose.matrix);
      }
    }
    walls.count=count;
    walls.instanceMatrix.needsUpdate=true;
  };
}
