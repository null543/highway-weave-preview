import * as THREE from 'three';
import {PERIOD} from './route.js';
import {softDiscTexture} from './textures.js';

const palette=[0xd93664,0x30bdd4,0xd98f3a,0x7d6bd6,0x3bc9a4,0xd95640,0x2eb4d4,0xd97830];
const labels=[
  ['夜桜','SAKURA','FM  82.4'],['湾岸','BAYSIDE','P  /  24H'],
  ['食堂','RAMEN','OPEN  24H'],['銀河','GALAXY','ARCADE'],
  ['緑茶','MATCHA','TEA ROOM'],['赤坂','AKASAKA','HOTEL'],
  ['深夜','MIDNIGHT','TUNING'],['湾岸','WANGAN','PA / 24H']
];
// Slots follow the same absolute route as the bridge, the train and tunnel.
// Keep the right-hand skyline open on the approach to the observation tower.
const slots=[15,49,89,116,192,409,445,474,529,741,781,825,871,914,951,988];
export const towerAt=148;
export function nearTower(distance){
  return Math.abs((distance+PERIOD)%PERIOD-towerAt)<23;
}

function facades(){
  const c=document.createElement('canvas');
  c.width=2048;c.height=512;
  const g=c.getContext('2d');
  for(let i=0;i<8;i++){
    const [jp,title,tag]=labels[i],neon='#'+palette[i].toString(16).padStart(6,'0');
    g.save();g.translate(256*i,0);
    // Weathered dark Tokyo concrete / tile facade base.
    g.fillStyle=i%2?'#0c101c':'#101320';g.fillRect(0,0,256,512);
    g.fillStyle='#060810';
    g.fillRect(0,208,256,14);
    for(let j=0;j<5;j++){
      const y=222+j*58;
      g.fillStyle='#1e2434';g.fillRect(0,y,256,7);
      g.fillStyle='#050811';g.fillRect(0,y+7,256,6);
      // Darker unlit floor gap every 3rd level for natural night rhythm.
      const floorDark=(j+i)%4===2;
      for(let n=0;n<10;n++){
        const x=6+25*n;
        const lit=!floorDark&&((n*31+j*19+i)%7<3);
        g.fillStyle=lit?['#e0b475','#8fc4e0','#e8dfc0'][(j+i)%3]:'#162030';
        g.globalAlpha=lit?.34+.38*((n*37+j*17+i)%13)/12:.62;
        g.fillRect(x,y+15,20,28);
        g.globalAlpha=1;
        g.fillStyle='rgba(5,8,16,.56)';
        g.fillRect(x,y+32,20,11);
        g.fillRect(x+(n*7)%10,y+27,7,9);
        if((i+j+n)%4===0)for(let l=0;l<6;l++)g.fillRect(x,y+15+l*2,20,1);
        g.fillStyle='#111726';g.fillRect(x,y+20,20,3);
        g.fillRect(x+10,y+15,2,28);
      }
    }
    // Recessed dark signage housing.
    g.fillStyle='#060912';g.fillRect(7,6,242,200);
    g.shadowColor=neon;g.shadowBlur=7;
    g.strokeStyle=g.fillStyle=neon;g.lineWidth=3.5;
    g.strokeRect(12,13,232,188);
    g.textAlign='center';g.textBaseline='middle';
    g.font='900 81px sans-serif';g.fillText(jp,128,73,200);
    g.font='900 39px sans-serif';g.fillText(title,128,136,204);
    g.fillRect(24,166,208,24);
    g.fillStyle='#182032';g.fillRect(0,282,256,2);g.fillRect(0,456,256,2);
    g.shadowBlur=0;g.fillStyle='#0a0d19';g.font='900 19px sans-serif';
    g.fillText(tag,128,179,182);
    g.fillStyle='#07091255';
    for(let y=16;y<200;y+=5)g.fillRect(12,y,231,1);
    g.restore();
  }
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}

// Build the lattice once. The entire tower moves as a single landmark.
function observationTower(root){
  const tower=new THREE.Group(),pose=new THREE.Object3D();
  tower.name='observation-tower';
  const beams=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),260);
  const up=new THREE.Vector3(0,1,0),dir=new THREE.Vector3(),color=new THREE.Color();
  let n=0;
  function beam(a,b,w,tint){
    dir.subVectors(b,a);
    pose.position.lerpVectors(a,b,.5);
    pose.scale.set(w,dir.length(),w);
    pose.quaternion.setFromUnitVectors(up,dir.normalize());
    pose.updateMatrix();
    beams.setMatrixAt(n,pose.matrix);beams.setColorAt(n++,color.setHex(tint));
  }
  const levels=[[0,6],[5,4.6],[10,3.54],[15,2.77],[20,2.15],[25,1.8],[30,1.55],[36,1.24],[42,.98],[48,.71],[53,.53]];
  for(let j=1;j<levels.length;j++){
    const [y0,r0]=levels[j-1],[y1,r1]=levels[j];
    const red=j%3===0?0xffefe3:0xff4821;
    for(let k=0;k<4;k++){
      const corner=(y,r,i)=>new THREE.Vector3(i%4<2?r:-r,y,(i+1)%4<2?r:-r);
      const a=corner(y0,r0,k),b=corner(y1,r1,k),c=corner(y1,r1,k+1);
      beam(a,b,.22+r1*.056,red);
      beam(b,c,.19,0xff9951);
      beam(a,c,.105,0xff773f);
      beam(corner(y0,r0,k+1),b,.105,0xff773f);
    }
  }
  for(const [y,r] of [[26,4.26],[45,2.03]]){
    for(const [offset,width,height,tint] of [[0,r,2.5,0x20243b],[1.3,r+.22,.35,0xffdd9d],[-1.28,r+.16,.37,0xff5934],[0,r+.04,.93,0xffb200]]){
      pose.quaternion.identity();pose.position.set(0,y+offset,0);
      pose.scale.set(width*2,height,width*2);pose.updateMatrix();
      beams.setMatrixAt(n,pose.matrix);beams.setColorAt(n++,color.setHex(tint));
    }
    for(let i=-5;i<=5;i++)beam(new THREE.Vector3(i*r/6,y-.6,r+.06),new THREE.Vector3(i*r/6,y+.6,r+.06),.12,0x322940);
  }
  for(let i=0;i<7;i++)beam(new THREE.Vector3(0,53+2*i,0),new THREE.Vector3(0,55+2*i,0),.64-.07*i,i%2?0xfff0da:0xff3635);
  beams.count=n;
  const tip=new THREE.Sprite(new THREE.SpriteMaterial({map:softDiscTexture(),color:0xff3d35,
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));
  tip.scale.set(4,4,1);tip.position.y=67;
  tower.add(beams,tip);root.add(tower);
  return (road,s)=>{
    const d=(towerAt-road.scroll+40)%PERIOD;
    const ahead=(d+PERIOD)%PERIOD-40;
    tower.visible=ahead<400;
    if(!tower.visible)return;
    tower.position.set(road.xAt(ahead)+17,0,-ahead);
    beams.material.color.setScalar(.52+.48*s.lamp);
    tip.material.opacity=.35+.65*Math.cos(road.clock*2.35)**8;
  };
}

export function nightCity(road){
  const tower=observationTower(road.root);
  const shape=new THREE.BoxGeometry();
  const tiles=new THREE.InstancedBufferAttribute(new Float32Array(32),1);
  shape.setAttribute('shop',tiles);
  const material=new THREE.MeshBasicMaterial({map:facades()});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float shop;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv.x=(shop+.009+.982*vMapUv.x)/8.;\n if(abs(normal.x)>.5)vMapUv.y*=.55;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        // Dim distant signage softly into haze so approaching frontages never pop.
        float distFade=smoothstep(85.,230.,vFogDepth);
        float luma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(luma)*.72,distFade*.52);
        float haze=smoothstep(fogNear,fogFar,vFogDepth);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze*.96);
      #endif
    `);
  };
  const buildings=new THREE.InstancedMesh(shape,material,32);
  const haloMat=new THREE.MeshBasicMaterial({map:softDiscTexture(),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true});
  haloMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      #ifdef USE_FOG
        float hFade=1.-smoothstep(65.,210.,vFogDepth);
        outgoingLight*=hFade;
      #endif
      #include <opaque_fragment>
    `);
  };
  const halos=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),haloMat,32);
  // Allocate explicitly because only a portion of one loop is visible.
  buildings.name='night-frontages';
  for(const mesh of [buildings,halos]){
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    road.root.add(mesh);
  }
  const pose=new THREE.Object3D();
  const lamps=road.neons=[];
  const tints=palette.map(hex=>new THREE.Color(hex));
  for(let i=0;i<32;i++)lamps.push({d:0,x:0,y:0,tint:null});
  return s=>{
    tower(road,s);
    let count=0;

    for(let k=0;k<slots.length;k++){
      const d=((slots[k]-road.scroll+35)%PERIOD+PERIOD)%PERIOD-35;
      if(d< -35||d>360)continue;
      for(const side of [-1,1]){
        if((k%3===1&&side===1)||(k%3===2&&side===-1))continue;
        const ahead=d+(side<0?0:4);
        const tile=(k*5+(side<0?0:2))%8;
        const h=7.6+((k*3+side+6)%5)*1.12;
        const x=road.xAt(ahead)+side*(12.7+(k%2)*1.6);
        pose.position.set(x,h*.5-.4,-ahead);
        pose.rotation.y=-Math.atan(road.slopeAt(ahead));
        pose.scale.set(6.6,h,13);pose.updateMatrix();
        buildings.setMatrixAt(count,pose.matrix);
        tiles.setX(count,tile);
        const light=lamps[count];
        light.d=ahead-5;light.y=h*.79;light.x=road.xAt(light.d)+side*(9.3+(k%2)*1.6);
        light.tint=tints[tile];
        pose.position.set(light.x,light.y,-light.d+1.9);
        pose.rotation.y=-side*.64;pose.scale.set(15,9,1);pose.updateMatrix();
        halos.setMatrixAt(count,pose.matrix);halos.setColorAt(count,light.tint);
        count++;
      }
    }
    road.neonCount=buildings.count=halos.count=count;
    buildings.instanceMatrix.needsUpdate=tiles.needsUpdate=true;
    halos.instanceMatrix.needsUpdate=halos.instanceColor.needsUpdate=true;
    material.color.setScalar(.48+.24*s.lamp);
    halos.material.opacity=(.10+.11*s.wet)*s.lamp;
    halos.visible=s.lamp>.05;
  };
}
