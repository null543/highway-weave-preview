import * as THREE from 'three';
import {PERIOD} from './route.js';
import {softDiscTexture} from './textures.js';
import {buildNearFacadeGeometry,createNearFacadeMaterial} from './gemini/nearFacades.js';

// Palette aligns with nearFacadeAtlases: even tiles carry muted signage,
// odd tiles are pure concrete/tile commercial facades with subtle window spill.
const palette=[0xc9436b,0xd4a46c,0xc78a3e,0x8cb8d6,0x3eaec4,0xd4a46c,0x7c6bc4,0x8cb8d6];
// Sculpted near-facade corridor enriched along 0..180 m before the Bay Tunnel.
// Keep the right-hand skyline open on the approach to the observation tower.
const slots=[14,42,72,102,134,170,194,409,445,474,529,741,781,825,871,914,951,988];
export const towerAt=148;
export function nearTower(distance){
  return Math.abs((distance+PERIOD)%PERIOD-towerAt)<23;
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
  const shape=buildNearFacadeGeometry();
  const tiles=new THREE.InstancedBufferAttribute(new Float32Array(32),1);
  shape.setAttribute('shop',tiles);
  const material=createNearFacadeMaterial(road);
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
      if(d< -35||d>265)continue;
      for(const side of [-1,1]){
        if(count>=32)break;
        if((k%3===1&&side===1)||(k%3===2&&side===-1))continue;
        const ahead=d+(side<0?0:4);
        if(side>0&&nearTower(road.scroll+ahead))continue;
        // Alternate selective muted signage (even) with pure architectural concrete (odd).
        const tile=(k*3+(side<0?0:1))%8;
        const hasSign=(tile%2)===0;
        const h=7.8+((k*3+side+6)%5)*1.15;
        const x=road.xAt(ahead)+side*(12.8+(k%2)*1.6);
        pose.position.set(x,h*.5-.4,-ahead);
        pose.rotation.y=-Math.atan(road.slopeAt(ahead));
        pose.scale.set(6.8,h,13.2);pose.updateMatrix();
        buildings.setMatrixAt(count,pose.matrix);
        tiles.setX(count,tile);
        const light=lamps[count];
        light.d=ahead-5;light.y=h*.76;light.x=road.xAt(light.d)+side*(9.3+(k%2)*1.6);
        light.tint=tints[tile];
        pose.position.set(light.x,light.y,-light.d+1.9);
        pose.rotation.y=-side*.64;
        pose.scale.set(hasSign?14:9,hasSign?8.5:5.5,1);pose.updateMatrix();
        halos.setMatrixAt(count,pose.matrix);halos.setColorAt(count,light.tint);
        count++;
      }
    }
    road.neonCount=buildings.count=halos.count=count;
    buildings.instanceMatrix.needsUpdate=tiles.needsUpdate=true;
    halos.instanceMatrix.needsUpdate=halos.instanceColor.needsUpdate=true;
    material.emissiveIntensity=.22+.78*s.lamp;
    material.roughness=.84-.22*s.wet;
    halos.material.opacity=(.08+.09*s.wet)*s.lamp;
    halos.visible=s.lamp>.05;
  };
}
