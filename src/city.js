import {nearTower} from './nightCity.js';
import {bayOffset} from './route.js';
import * as THREE from 'three';

// A single draw call for both banks of towers. Each block keeps its position
// relative to the bends as the road scrolls beneath the driver's seat.
export function skyline(root,random=Math.random){
  // Vary floor plans without advancing the route's random stream.
  let facadeSeed=1987;
  const pick=()=>((facadeSeed=Math.imul(facadeSeed,1664525)+1013904223>>>0)/4294967296);
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const g=canvas.getContext('2d');
  for(let k=0;k<8;k++){
    const style=k%4,left=k*128;
    const base=g.createLinearGradient(0,0,0,512);
    base.addColorStop(0,['#494674','#233a60','#634965','#293357'][style]);
    base.addColorStop(.64,'#141b35');base.addColorStop(1,'#0c1026');
    g.fillStyle=base;g.fillRect(left,0,128,512);
    const step=[16,12,20,10][style];
    const warm=k<4?['#ffb16b','#ffe3aa','#ffdbb0']:['#bdeaff','#84aeff','#c6cefc'];
    for(let y=9;y<510;y+=step){
      const floor=pick();
      if(style===0||style===2){
        g.fillStyle='#0c1128';g.fillRect(left,y-2,128,step-3);
      }
      const col=[12,8,21,10][style];
      for(let x=3;x<127-col;x+=col){
        const lit=pick()<(style===0?floor*.83:.36);
        g.fillStyle=lit?warm[Math.floor(pick()*3)]:'#273551';
        g.fillRect(left+x,y,col-(style===0?1:4),step*.49);
        if(style===2){
          g.fillStyle='#080d1e';g.fillRect(left+x+8,y,2,12);
          g.fillStyle='#525671';g.fillRect(left+x-1,y+11,col,2);
        }
      }
    }
    const accent=['#46dafa','#ff825e','#ffd0a1','#b685ff'][style];
    g.fillStyle=accent;
    g.fillRect(left,3,128,3);
    if(style===1||style===3){
      for(const x of [3,122])g.fillRect(left+x,0,2,512);
    }
    if(style===0)for(let y=90;y<500;y+=128)g.fillRect(left,y,128,2);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshBasicMaterial({map:texture});
  const geo=new THREE.BoxGeometry();
  const facade=new Float32Array(96*2);
  geo.setAttribute('facade',new THREE.InstancedBufferAttribute(facade,2));
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 facade;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv=vec2((facade.x+.02+.96*vMapUv.x)/8.,1.-(1.-vMapUv.y)*facade.y);');
  };
  const towers=new THREE.InstancedMesh(geo,material,96);
  towers.name='towers';
  towers.frustumCulled=false;
  root.add(towers);
  const model=new THREE.Object3D();
  const blocks=Array.from({length:96},(_,i)=>{
    const h=10+random()**2*65;
    facade[2*i]=(5*i+Math.floor(i/4))%8;
    facade[2*i+1]=Math.min(1,Math.ceil(h/2.5)/31);
    towers.setColorAt(i,new THREE.Color().setHSL(.56+random()*.25,.38,.63+random()*.34));
    return {h,x:(i%2?1:-1)*(23+(i%4>1?35:0)+random()*15),d:Math.floor(i/4)*19+random()*7};
  });
  const detail=district(root,blocks);
  return (road,s)=>{
    material.color.setRGB(.86+.14*s.lamp,.94,.88+.12*s.night);
    blocks.forEach(({h,x,d},i)=>{
      const ahead=((d-road.scroll)%456+456)%456-36;
      const setback=bayOffset(road.scroll+ahead)>=0?Math.sign(x)*58:
        x>0&&nearTower(road.scroll+ahead)?18:0;
      model.position.set(road.xAt(ahead)+x+setback,h/2-1,-ahead);
      blocks[i].worldX=model.position.x;
      blocks[i].z=-ahead;
      model.scale.set(12,h,13);
      model.updateMatrix();
      towers.setMatrixAt(i,model.matrix);
    });
    towers.instanceMatrix.needsUpdate=true;
    detail(road,s);
  };
}

// A small atlas shared by all the signs on the expressway.
function signAtlas(){
  const c=document.createElement('canvas');
  c.width=512;c.height=512;
  const g=c.getContext('2d');
  const words=['TOKYO','NEON','夜行','湾岸','星空','NIGHT','東京','首都高'];
  g.textAlign='center';
  g.textBaseline='middle';
  words.forEach((word,i)=>{
    const x=i*64;
    const tint=['#ff5389','#5cefff','#ffb54d','#ae90ff'][i%4];
    g.fillStyle='#100c27';
    g.fillRect(x,0,64,512);
    g.strokeStyle=g.shadowColor=tint;
    g.shadowBlur=8;
    g.lineWidth=3;
    g.strokeRect(x+5,6,54,500);
    g.fillStyle=tint;
    for(let j=0;j<3;j++){
      g.fillRect(x+17,21+j*8,30,3);
      g.fillRect(x+17,470+j*8,30,3);
    }
    g.font='900 41px sans-serif';
    for(let j=0;j<word.length;j++){
      const y=256+(j-(word.length-1)/2)*Math.min(96,392/word.length);
      g.fillText(word[j],x+32,y,45);
    }
    g.shadowBlur=0;
  });
  const atlas=new THREE.CanvasTexture(c);
  atlas.colorSpace=THREE.SRGBColorSpace;
  return atlas;
}

function district(root,blocks){
  const boxes=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),blocks.length*4);
  // One strip of eight panels, indexed by the instance via the atlas offset.
  const plane=new THREE.PlaneGeometry(1,1);
  const panels=blocks.filter((b,i)=>i%4<2 && i%3!==0);
  const columns=new Float32Array(panels.length);
  for(let i=0;i<columns.length;i++)columns[i]=(i*5)%8;
  plane.setAttribute('column',new THREE.InstancedBufferAttribute(columns,1));
  const neon=new THREE.MeshBasicMaterial({map:signAtlas(),side:THREE.DoubleSide});
  neon.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float column;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv.x=(column+.025+.95*vMapUv.x)/8.;');
  };
  const signs=new THREE.InstancedMesh(plane,neon,columns.length);
  for(const mesh of [boxes,signs]){
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
  }
  const model=new THREE.Object3D(),color=new THREE.Color();
  let count,sign;
  function box(x,y,z,w,h,d,tint){
    model.position.set(x,y,z);
    model.scale.set(w,h,d);
    model.updateMatrix();
    boxes.setMatrixAt(count,model.matrix);
    boxes.setColorAt(count++,color.setHex(tint));
  }
  return (road,s)=>{
    count=sign=0;
    neon.color.setScalar(.36+.64*s.lamp);
    for(let i=0;i<blocks.length;i++){
      const b=blocks[i],side=Math.sign(b.x),top=b.h-1;
      const x=b.worldX,z=b.z;
      const tint=[0xff658c,0x71dfff,0xffb560,0xb780ff,0xff405d][i%5];
      model.rotation.y=0;
      if(i%3!==0){
        const h=1.5+(i%7)*.7;
        box(x,top+h/2,z,8,h,9,0x191d34);
        box(x,top+h,z,8.1,.24,9.1,tint);
        if(i%4<2){
          const height=Math.min(16,b.h-2);
          model.position.set(x-side*5.8,2+height*.5,z+6.85);
          model.rotation.y=-side*.64;
          model.scale.set(height*.19,height,1);
          model.updateMatrix();
          signs.setMatrixAt(sign++,model.matrix);
        }
      }else{
        box(x,top+4,z,.22,8,.22,0x393e59);
        const strobe=Math.sin(road.clock*2.1+i*1.37)>.25?0xff2b40:0x4b101e;
        box(x,top+8,z,.56,.58,.56,strobe);
        box(x-side*5.92,top/2,z+6.52,.16,top,.16,tint);
      }
    }
    boxes.count=count;
    boxes.instanceMatrix.needsUpdate=signs.instanceMatrix.needsUpdate=true;
    boxes.instanceColor.needsUpdate=true;
  };
}
