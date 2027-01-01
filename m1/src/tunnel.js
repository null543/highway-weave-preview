import * as THREE from 'three';

// Fits between a rail crossing and the next direction sign.
import {PERIOD} from './route.js';
export {PERIOD};
export const ENTRY=216, LENGTH=168;
export function tunnelAt(scroll){
  const n=Math.floor((scroll-ENTRY)/PERIOD);
  return n>=0 && scroll-ENTRY-n*PERIOD<LENGTH?n:-1;
}

function lining(){
  const c=document.createElement('canvas');
  c.width=1024;c.height=1024;
  const g=c.getContext('2d');
  // One strip of tiled wall, cove and soffit. The opposite side mirrors it.
  const grad=g.createLinearGradient(0,0,0,1024);
  for(const [at,color] of [[0,'#101625'],[.16,'#293350'],[.28,'#151931'],
    [.38,'#485777'],[.62,'#1c2441'],[.83,'#2b4760'],[1,'#111628']])grad.addColorStop(at,color);
  g.fillStyle=grad;g.fillRect(0,0,1024,1024);
  g.fillStyle='#070e2380';
  for(let x=0;x<1024;x+=64)g.fillRect(x,316,2,708);
  for(let y=316;y<1024;y+=32)g.fillRect(0,y,1024,2);
  for(let x=0;x<1024;x+=256)g.fillRect(x,0,9,1024);
  for(const y of [42,65,215,298,328,630,953]){
    g.fillStyle='#090e1f';g.fillRect(0,y,1024,12);
    g.fillStyle='#617087';g.fillRect(0,y,1024,2);
  }
  function strip(x,y,w,h,tint,glow){
    g.shadowColor=tint;g.shadowBlur=glow;g.fillStyle=tint;
    g.fillRect(x,y,w,h);g.fillRect(x,y,w,h);g.shadowBlur=0;
  }
  strip(0,149,1024,9,'#94ecff',37);
  strip(0,705,1024,11,'#22cfff',34);
  strip(0,879,1024,6,'#ffe9b0',18);
  for(const x of [44,556]){
    g.fillStyle='#080e1a';g.fillRect(x-9,248,431,50);
    strip(x,257,413,31,'#ffdea2',47);
    strip(x,266,413,12,'#fff8df',17);
  }
  g.fillStyle='#090f23';g.fillRect(219,466,586,144);
  g.fillStyle='#6be4ff';g.font='800 79px sans-serif';g.textAlign='center';
  g.fillText('BAY  /  01',512,566);
  // Subtle dark jet-fan ventilation housings in the upper soffit band.
  for(const fx of [180,512,844]){
    g.fillStyle='#080c18';g.fillRect(fx-48,78,96,54);
    g.strokeStyle='#394860';g.lineWidth=3;g.strokeRect(fx-48,78,96,54);
    g.fillStyle='#192438';g.fillRect(fx-34,88,68,34);
  }
  // Glowing green emergency exit sign (非常口 / EXIT).
  g.fillStyle='#071b16';g.fillRect(80,485,105,60);
  strip(84,489,97,52,'#19d67f',10);
  g.fillStyle='#072619';g.font='bold 18px sans-serif';
  g.fillText('非常口',144,513);
  g.font='bold 14px sans-serif';
  g.fillText('EXIT',144,533);
  g.beginPath();g.arc(98,505,5,0,Math.PI*2);g.fill();
  g.fillRect(94,511,8,18);
  // Amber emergency telephone alcove (SOS).
  g.fillStyle='#1b1309';g.fillRect(840,485,95,60);
  g.strokeStyle='#ffaa32';g.lineWidth=4;g.strokeRect(844,489,87,52);
  g.fillStyle='#ffcb6e';g.font='bold 24px sans-serif';
  g.fillText('SOS',887,524);
  for(let x=0;x<1024;x+=128)strip(x+19,786,68,16,'#f9b555',12);
  // Lower curb tire/soot darkening gradient.
  const soot=g.createLinearGradient(0,948,0,1024);
  soot.addColorStop(0,'rgba(5,7,14,0)');
  soot.addColorStop(1,'rgba(4,6,12,0.72)');
  g.fillStyle=soot;g.fillRect(0,948,1024,76);
  const texture=new THREE.CanvasTexture(c);
  texture.wrapS=THREE.RepeatWrapping;
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function gate(){
  const c=document.createElement('canvas');
  c.width=1024;c.height=128;
  const g=c.getContext('2d');
  g.fillStyle='#11182c';g.fillRect(0,0,1024,128);
  g.fillStyle='#4fd8ff';g.fillRect(0,3,1024,5);
  g.fillStyle='#ffcb74';g.fillRect(0,120,1024,5);
  g.textAlign='center';g.fillStyle='white';g.font='bold 48px sans-serif';
  g.fillText('東京湾トンネル  •  BAY TUNNEL',512,59);
  g.fillStyle='#8de4ff';g.font='bold 28px sans-serif';g.fillText('首都高 湾岸線  /  168 m',512,100);
  for(const x of [110,220,804,914]){
    g.strokeStyle='#6effc0';g.lineWidth=12;
    g.beginPath();g.moveTo(x,29);g.lineTo(x,93);g.moveTo(x-29,66);g.lineTo(x,96);g.lineTo(x+29,66);g.stroke();
  }
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

export function buildTunnel(road){
  const group=new THREE.Group();
  group.name='bay-tunnel';
  road.root.add(group);
  const geo=new THREE.BufferGeometry();
  const profile=[[6.12,-.1,0],[6.12,4.76,.66],[4.72,6.38,.8],[0,6.38,1]];
  const steps=LENGTH/3,verts=[],uv=[],indices=[];
  for(const side of [-1,1]){
    for(let i=0;i<=steps;i++){
      for(const [x,y,v] of profile){
        verts.push(side*x,y,-i*3);
        uv.push(side*i/8,v);
      }
      if(!i)continue;
      const base=verts.length/3-8;
      for(let j=base;j<base+3;j++)indices.push(j,j+1,j+4,j+1,j+5,j+4);
    }
  }
  const pos=new THREE.Float32BufferAttribute(verts,3);
  geo.setAttribute('position',pos);
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const shell=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:lining(),side:THREE.DoubleSide}));
  shell.frustumCulled=false;
  group.add(shell);
  const portal=new THREE.Mesh(new THREE.PlaneGeometry(12.38,1.55),new THREE.MeshBasicMaterial({map:gate()}));
  group.add(portal);
  const frame=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),6);
  frame.frustumCulled=false;
  group.add(frame);
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  let active=-1;
  return ()=>{
    const section=Math.max(0,Math.ceil((road.scroll-ENTRY-LENGTH-30)/PERIOD));
    const distance=ENTRY+section*PERIOD-road.scroll;
    group.visible=distance<420;
    road.tunnel=THREE.MathUtils.smoothstep(-distance,-4,9)*THREE.MathUtils.smoothstep(distance+LENGTH,-4,9);
    if(!group.visible)return;
    group.position.z=-distance;
    // The bend is a function of absolute road distance. Build the tube once
    // per occurrence and translate it as a rigid unit, including on rewind.
    if(section===active)return;
    active=section;
    for(let i=0;i<pos.count;i++)pos.setX(i,verts[3*i]+road.xAt(distance-verts[3*i+2]));
    pos.needsUpdate=true;
    const cx=road.xAt(distance);
    portal.position.set(cx,6.78,.41);
    let n=0;
    for(const side of [-1,1]){
      for(const [x,y,w,h,tint] of [[6.5,3.8,1.1,7.6,0x29354a],[5.99,3.06,.105,6.12,0xffbf5b],[6.5,7.61,1.15,.18,0x68dcff]]){
        dummy.position.set(cx+side*x,y,0);
        dummy.scale.set(w,h,.76);dummy.updateMatrix();
        frame.setMatrixAt(n,dummy.matrix);
        frame.setColorAt(n++,color.setHex(tint));
      }
    }
    frame.instanceMatrix.needsUpdate=frame.instanceColor.needsUpdate=true;
  };
}
