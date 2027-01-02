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
    // Depth-plane contrast separation: foreground towers stay crisp and dark,
    // distant towers desaturate and compress into cool Tokyo night haze while
    // retaining faint elevated window pinpoints above the horizon.
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        float haze=smoothstep(fogNear,fogFar,vFogDepth);
        float farPlane=smoothstep(65.,210.,vFogDepth);
        float elevation=smoothstep(0.,.58,vMapUv.y);
        float luma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        // Compress contrast and cool distant planes so foreground reads clearly.
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(luma)*vec3(.88,.96,1.10),farPlane*.42);
        float baseBounce=(1.-smoothstep(.0,.18,vMapUv.y))*(1.-farPlane)*.055;
        gl_FragColor.rgb+=vec3(1.,.64,.36)*baseBounce;
        vec3 mist=fogColor*(1.-.42*elevation);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,mist,haze*(.96-.14*elevation));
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
    const isBack=i%4>1;
    const w=10+pick()*5.5;
    const dep=10+pick()*6;
    const m=towers.instanceMatrix.array,base=16*i;
    m[base]=w;m[base+5]=h;m[base+10]=dep;m[base+13]=h/2-1;
    facade[2*i]=(5*i+Math.floor(i/4))%8;
    facade[2*i+1]=Math.min(1,Math.ceil(h/2.5)/31);
    const hue=.56+random()*.25;
    const sat=isBack?.24:.34;
    const light=(isBack?.48:.60)+random()*(isBack?.22:.30);
    towers.setColorAt(i,new THREE.Color().setHSL(hue,sat,light));
    return {h,x:(i%2?1:-1)*(23+(isBack?35:0)+random()*15),d:Math.floor(i/4)*19+random()*7};
  });
  const detail=district(root,blocks);
  return (road,s)=>{
    material.color.setRGB(.64+.16*s.lamp,.74,.78+.08*s.night);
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
    const tint=['#d94674','#46b9d1','#cf9142','#8d73d6'][i%4];
    g.fillStyle='#090b17';
    g.fillRect(x,0,64,512);
    // Subtle dark metal housing ribs.
    g.fillStyle='#14192a';
    g.fillRect(x,0,4,512);g.fillRect(x+60,0,4,512);
    g.strokeStyle=g.shadowColor=tint;
    g.shadowBlur=6;
    g.lineWidth=2.5;
    g.strokeRect(x+6,7,52,498);
    g.fillStyle=tint;
    for(let j=0;j<3;j++){
      g.fillRect(x+17,22+j*8,30,2.5);
      g.fillRect(x+17,468+j*8,30,2.5);
    }
    g.font='900 40px sans-serif';
    for(let j=0;j<word.length;j++){
      const y=256+(j-(word.length-1)/2)*Math.min(96,388/word.length);
      g.fillText(word[j],x+32,y,43);
    }
    g.shadowBlur=0;
    // Slight weathered grille over backlit panel.
    g.fillStyle='rgba(5,7,14,.22)';
    for(let y=18;y<496;y+=7)g.fillRect(x+6,y,52,1);
  });
  const atlas=new THREE.CanvasTexture(c);
  atlas.colorSpace=THREE.SRGBColorSpace;
  return atlas;
}

function district(root,blocks){
  const boxes=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),blocks.length*4);
  // One strip of eight panels, indexed by the instance via the atlas offset.
  const plane=new THREE.PlaneGeometry(1,1);
  const panels=blocks.filter((b,i)=>i%4<2 && i%3!==0 && i%5!==0);
  const columns=new Float32Array(panels.length);
  for(let i=0;i<columns.length;i++)columns[i]=(i*5)%8;
  plane.setAttribute('column',new THREE.InstancedBufferAttribute(columns,1));
  const neon=new THREE.MeshBasicMaterial({map:signAtlas(),side:THREE.DoubleSide});
  neon.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float column;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv.x=(column+.025+.95*vMapUv.x)/8.;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        // Attenuate distant neon brightness and saturation so signs never drown
        // out traffic brake lights or lane markings ahead.
        float signFade=smoothstep(75.,220.,vFogDepth);
        float signLuma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(signLuma)*.68,signFade*.62);
        float signHaze=smoothstep(fogNear,fogFar,vFogDepth);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,signHaze*.94);
      #endif
    `);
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
    const isBack=i%4>1;
    const tint=(isBack?[0x463244,0x2e4e63,0x594435,0x3c3758,0x4d2a37]:[0xc94e72,0x52aac9,0xcc8e4d,0x8661c9,0xc93850])[i%5];
    if(i%3!==0){
      const h=1.5+(i%7)*.7;
      box(b,0,top+h/2,0,8,h,9,0x111524);
      box(b,0,top+h,0,8.1,.24,9.1,tint);
      if(!isBack&&i%4<2&&i%5!==0){
        const height=Math.min(16,b.h-2);
        model.position.set(0,2+height*.5,0);
        model.rotation.y=-side*.64;
        model.scale.set(height*.19,height,1);
        model.updateMatrix();
        attach(signs,sign++,b,-side*5.8,6.85);
      }
    }else{
      box(b,0,top+4,0,.22,8,.22,0x2b3044);
      beacons.push({index:count,phase:i*1.37});
      box(b,0,top+8,0,.56,.58,.56,0x4b101e);
      box(b,-side*5.92,top/2,6.52,.16,top,.16,tint);
    }
  }
  boxes.count=count;
  const on=new THREE.Color(0xff2b40),off=new THREE.Color(0x4b101e);
  return (road,s)=>{
    neon.color.setScalar(.26+.44*s.lamp);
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

// Subdivide floors in texture space. Eight distinct Tokyo archetypes with
// dark mechanical/louver floors, structural cores and muted night color temps.
function officeAtlas(random){
  const c=document.createElement('canvas');
  c.width=2048;c.height=1024;
  const g=c.getContext('2d');
  const wallTop=['#232f42','#1c2d3d','#2d2838','#1f273b','#161e2d','#282d38','#1d2a3a','#222836'];
  const accentTop=['#7bb6d4','#d68a5c','#d4b98d','#7c8fd9','#c99b6a','#6fa8c9','#98c2e0','#d47864'];
  const steps=[32,26,38,24,30,34,28,22];
  const colCounts=[10,14,6,8,10,9,12,13];
  for(let k=0;k<8;k++){
    g.save();
    g.translate(k*256,0);
    const step=steps[k],cols=colCounts[k];
    const dx=244/cols;
    const gradient=g.createLinearGradient(0,0,0,1024);
    gradient.addColorStop(0,wallTop[k]);
    gradient.addColorStop(.52,'#101622');
    gradient.addColorStop(1,'#070a12');
    g.fillStyle=gradient;g.fillRect(0,0,256,1024);
    // Vertical dark structural core / corner piers for authentic sky gaps.
    g.fillStyle='#05080f';
    g.fillRect(0,0,k===2?14:8,1024);
    g.fillRect(k===2?242:248,0,k===2?14:8,1024);
    if(k===3||k===5)g.fillRect(122,0,12,1024);

    let floor=0;
    for(let y=10;y+step<1024;y+=step,floor++){
      const mech=(floor===6||floor===15||floor===24||(k===6&&floor===11));
      if(mech){
        // Mechanical / technical louver floor (технический этаж).
        g.fillStyle='#060910';g.fillRect(0,y-2,256,step+2);
        g.fillStyle='#1b2434';
        for(let ly=y+3;ly<y+step-4;ly+=4)g.fillRect(8,ly,240,2);
        g.fillStyle='#3c4b62';g.fillRect(0,y,256,1);g.fillRect(0,y+step-2,256,1);
        // Subtle technical service indicator lamps.
        g.fillStyle=k%2?'rgba(255,148,72,.38)':'rgba(110,196,255,.32)';
        g.fillRect(18,y+step/2-1,4,2);g.fillRect(234,y+step/2-1,4,2);
        continue;
      }
      const h=step*(k%2?.68:.54);
      const darkBand=random()<.24;
      const occupancy=darkBand?0.05:random()**1.9*.72;
      const cool=random()<(k===0||k===6||k===7?.72:k===4?.18:.42);
      g.fillStyle='#04070d';g.fillRect(0,y-2,256,h+5);
      g.fillStyle=k===2||k===5?'#39455c':'#283349';g.fillRect(0,y+h+3,256,1);
      // Realistic Tokyo night color temperatures (2700K / 3500K / 5500K).
      const tint=cool?['#a6c6d8','#7e9db8','#c6dae8']:['#e6bb7f','#d9a672','#ebd2aa'];
      let lit=false;
      for(let j=0;j<cols;j++){
        const x=6+j*dx,w=dx-(k===2?6:k===3?4:2.2);
        if(w<=2)continue;
        if(random()<.58)lit=random()<occupancy;
        g.fillStyle=lit?tint[Math.floor(random()*3)]:'#151e2e';
        g.globalAlpha=lit?.30+random()*.52:.48+random()*.42;
        g.fillRect(x,y,w,h);
        g.globalAlpha=1;
        if(lit){
          g.fillStyle='#fff6e0';g.globalAlpha=.45;
          g.fillRect(x+1.5,y+1.5,w*.62,1.2);
          g.globalAlpha=1;
          g.fillStyle='rgba(7,12,22,.50)';
          g.fillRect(x,y+h*.48,w,h*.52);
          g.fillRect(x+random()*w*.45,y+h*.62,w*.4,h*.38);
          if(random()<.30){
            g.fillStyle='rgba(12,18,30,.58)';
            for(let u=0;u<h*.76;u+=2.5)g.fillRect(x,y+u,w,1.2);
          }
        }
        g.fillStyle='#0a0f19';
        g.fillRect(x+w*.58,y,1.2,h);
        if(k===3){
          // Residential balcony railing bar.
          g.fillStyle='#242e40';g.fillRect(x-1,y+h-3,w+2,2.5);
        }
      }
    }
    g.fillStyle='rgba(4,6,12,.58)';
    const pillarStep=dx*(k%2?4:3);
    for(let x=0;x<256;x+=pillarStep)g.fillRect(x,0,k===2?6:4,1024);
    g.fillStyle=accentTop[k];g.globalAlpha=.62;
    g.fillRect(0,3,256,2);
    if(k%2)g.fillRect(10,0,1.5,1024);
    g.globalAlpha=1;
    g.restore();
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
