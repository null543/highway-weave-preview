import {nearTower} from './nightCity.js';
import {bayOffset} from './route.js';
import * as THREE from 'three';

// A single draw call for both banks of towers. Each block keeps its position
// relative to the bends as the road scrolls beneath the driver's seat.
export function skyline(root,random=Math.random){
  // Vary floor plans without advancing the route's random stream.
  let facadeSeed=1987;
  const pick=()=>((facadeSeed=Math.imul(facadeSeed,1664525)+1013904223>>>0)/4294967296);
  const texture=officeAtlas(pick);
  const material=new THREE.MeshBasicMaterial({map:texture});
  const geo=new THREE.BoxGeometry();
  const facade=new Float32Array(96*2);
  geo.setAttribute('facade',new THREE.InstancedBufferAttribute(facade,2));
  material.onBeforeCompile=shader=>{
    // Tall towers fading into mist should retain a hint of window light
    // above the horizon instead of turning into solid fog-coloured blocks.
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        float haze=smoothstep(fogNear,fogFar,vFogDepth);
        float elevation=smoothstep(0.,.55,vMapUv.y);
        vec3 mist=fogColor*(1.-.39*elevation);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,mist,haze*(.95-.12*elevation));
      #endif
    `);
    shader.vertexShader='attribute vec2 facade;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv=vec2((facade.x+.02+.96*vMapUv.x)/8.,1.-(1.-vMapUv.y)*facade.y);');
  };
  const towers=new THREE.InstancedMesh(geo,material,96);
  towers.name='towers';
  towers.frustumCulled=false;
  root.add(towers);
  towers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const blocks=Array.from({length:96},(_,i)=>{
    const h=10+random()**2*65;
    const m=towers.instanceMatrix.array,base=16*i;
    m[base]=12;m[base+5]=h;m[base+10]=13;m[base+13]=h/2-1;
    facade[2*i]=(5*i+Math.floor(i/4))%8;
    facade[2*i+1]=Math.min(1,Math.ceil(h/2.5)/31);
    towers.setColorAt(i,new THREE.Color().setHSL(.56+random()*.25,.38,.63+random()*.34));
    return {h,x:(i%2?1:-1)*(23+(i%4>1?35:0)+random()*15),d:Math.floor(i/4)*19+random()*7};
  });
  const detail=district(root,blocks);
  return (road,s)=>{
    material.color.setRGB(.72+.18*s.lamp,.83,.83+.08*s.night);
    const matrices=towers.instanceMatrix.array;
    for(let i=0;i<blocks.length;i++){
      const b=blocks[i];
      // The road curve is anchored to distance along the route. A block
      // only needs a new world X when its slot wraps, including rewinds.
      const lap=Math.ceil((road.scroll-b.d)/456);
      if(b.lap!==lap){
        b.lap=lap;
        b.at=b.d+lap*456-36;
        const setback=bayOffset(b.at)>=0?Math.sign(b.x)*58:
          b.x>0&&nearTower(b.at)?18:0;
        b.worldX=road.xAt(b.at-road.scroll)+b.x+setback;
        matrices[16*i+12]=b.worldX;
      }
      b.z=road.scroll-b.at;
      matrices[16*i+14]=b.z;
    }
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
  // Bake roof geometry and sign rotations once. Each item retains its
  // offset from the matching facade, even when crossing the bay.
  const parts=[],beacons=[];
  function attach(mesh,index,block,x,z){
    mesh.setMatrixAt(index,model.matrix);
    parts.push({block,x,z,array:mesh.instanceMatrix.array,offset:index*16+12});
  }
  function box(block,x,y,z,w,h,d,tint){
    model.position.set(0,y,0);
    model.rotation.y=0;
    model.scale.set(w,h,d);
    model.updateMatrix();
    attach(boxes,count,block,x,z);
    boxes.setColorAt(count++,color.setHex(tint));
  }
  let count=0,sign=0;
  for(let i=0;i<blocks.length;i++){
    const b=blocks[i],side=Math.sign(b.x),top=b.h-1;
    const tint=[0xff658c,0x71dfff,0xffb560,0xb780ff,0xff405d][i%5];
    if(i%3!==0){
      const h=1.5+(i%7)*.7;
      box(b,0,top+h/2,0,8,h,9,0x191d34);
      box(b,0,top+h,0,8.1,.24,9.1,tint);
      if(i%4<2){
        const height=Math.min(16,b.h-2);
        model.position.set(0,2+height*.5,0);
        model.rotation.y=-side*.64;
        model.scale.set(height*.19,height,1);
        model.updateMatrix();
        attach(signs,sign++,b,-side*5.8,6.85);
      }
    }else{
      box(b,0,top+4,0,.22,8,.22,0x393e59);
      beacons.push({index:count,phase:i*1.37});
      box(b,0,top+8,0,.56,.58,.56,0x4b101e);
      box(b,-side*5.92,top/2,6.52,.16,top,.16,tint);
    }
  }
  boxes.count=count;
  const on=new THREE.Color(0xff2b40),off=new THREE.Color(0x4b101e);
  return (road,s)=>{
    neon.color.setScalar(.36+.64*s.lamp);
    for(const part of parts){
      const {block,array,offset}=part;
      array[offset]=block.worldX+part.x;
      array[offset+2]=block.z+part.z;
    }
    boxes.instanceMatrix.needsUpdate=signs.instanceMatrix.needsUpdate=true;
    for(const beacon of beacons){
      const lit=Math.sin(road.clock*2.1+beacon.phase)>.25;
      if(lit===beacon.lit)continue;
      beacon.lit=lit;
      boxes.setColorAt(beacon.index,lit?on:off);
      boxes.instanceColor.needsUpdate=true;
    }
  };
}

// Subdivide floors in texture space. The walls still share one instanced draw.
function officeAtlas(random){
  const c=document.createElement('canvas');
  c.width=2048;c.height=1024;
  const g=c.getContext('2d');
  for(let k=0;k<8;k++){
    g.save();
    g.translate(k*256,0);
    const step=[31,25,36,22][k%4],cols=[10,14,7,9][k%4];
    const dx=248/cols;
    const gradient=g.createLinearGradient(0,0,0,1024);
    gradient.addColorStop(0,['#35445c','#264259','#453d50','#2d3853'][k%4]);
    gradient.addColorStop(.55,'#151e2f');gradient.addColorStop(1,'#0b111c');
    g.fillStyle=gradient;g.fillRect(0,0,256,1024);
    for(let y=8;y+step<1024;y+=step){
      const h=step*(k%2?.74:.6);
      const occupancy=random()**2*.82;
      const cool=random()<(k<4?.27:.74);
      g.fillStyle='#060b15';g.fillRect(0,y-1,256,h+4);
      g.fillStyle='#50607d';g.fillRect(0,y+h+3,256,1);
      const tint=cool?['#bedbeb','#89accd','#ddedff']:['#ffda9d','#fed0a3','#ffe8cb'];
      let lit=false;
      for(let j=0;j<cols;j++){
        const x=4+j*dx,w=dx-(k===2?5:2);
        if(random()<.63)lit=random()<occupancy;
        g.fillStyle=lit?tint[Math.floor(random()*3)]:'#233149';
        g.globalAlpha=lit?.38+random()*.61:.32+random()*.5;
        g.fillRect(x,y,w,h);
        g.globalAlpha=1;
        if(lit){
          g.fillStyle='#fffcec';g.fillRect(x+2,y+2,w*.68,1.3);
          g.fillStyle='rgba(12,21,36,.42)';
          g.fillRect(x,y+h*.45,w,h*.55);
          g.fillRect(x+random()*w*.45,y+h*.64,w*.38,h*.36);
          if(random()<.26){
            g.fillStyle='rgba(20,29,44,.53)';
            for(let u=0;u<h*.72;u+=2.5)g.fillRect(x,y+u,w,1.25);
          }
        }
        g.fillStyle='#111924';
        g.fillRect(x+w*.6,y,1,h);
      }
    }
    g.fillStyle='rgba(5,9,16,.47)';
    for(let x=0;x<256;x+=dx*(k%2?4:3))g.fillRect(x,0,4,1024);
    g.fillStyle=['#a0d8f1','#ffa472','#ffe3b7','#97afff'][k%4];
    g.fillRect(0,3,256,2);
    if(k%2)g.fillRect(8,0,2,1024);
    g.restore();
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
