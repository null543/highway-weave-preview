import * as THREE from 'three';
import {bayOffset} from './route.js';
import {tunnelAt} from './tunnel.js';

// Broken highlights from the aggregate. Use a fixed texture so replay seeks
// and different frame rates don't turn the road into flickering noise.
export function glintTexture(){
  const w=64,h=256,pixels=new Uint8Array(w*h*4);
  let seed=9421;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<h;j++){
    const v=j/h*2-1;
    const spread=.18+.44*noise(),offset=(noise()-.5)*.24;
    const shine=(.35+.65*noise())*(1-v*v)**2;
    for(let i=0;i<w;i++){
      const n=(j*w+i)*4,u=i/w*2-1;
      const core=Math.exp(-((u-offset)**2)/(spread*spread));
      pixels[n]=pixels[n+1]=pixels[n+2]=255;
      pixels[n+3]=255*shine*(.68+.32*noise())*(.78*core+.22*(1-u*u));
    }
  }
  const map=new THREE.DataTexture(pixels,w,h);
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

const red=new THREE.Color(0xff2634),amber=new THREE.Color(0xffab29);
const cool=new THREE.Color(0x74eaff),gold=new THREE.Color(0xffbf7c);
const nitroBlue=new THREE.Color(0x45c8ff),backfire=new THREE.Color(0xff8430);
const bayCyan=new THREE.Color(0x4ce4ff),bayViolet=new THREE.Color(0x9588ff);
const headWarm=new THREE.Color(0xfff0d4);
const patrolRed=new THREE.Color(0xff1e38),patrolBlue=new THREE.Color(0x2288ff);
export class WetRoad{
  constructor(root){
    const material=new THREE.MeshBasicMaterial({map:glintTexture(),transparent:true,
      depthWrite:false,blending:THREE.AdditiveBlending,fog:false});
    this.mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),material,192);
    this.mesh.name='wet-reflections';
    this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count=0;
    this.pose=new THREE.Object3D();
    this.tint=new THREE.Color();
    root.add(this.mesh);
  }
  // Intersect the ray to a reflected light with the road plane. Clip the
  // footprint to the road edge, including the lateral sweep around bends.
  project(x,y,z,color,width,length,power,city=false){
    const eye=this.eye,dx=x-eye.x,dz=z-eye.z;
    if(this.mesh.count>=this.mesh.instanceMatrix.count||dz>=-.1||dz< -150)return;
    const ratio=eye.y/(eye.y+y);
    const px=eye.x+dx*ratio,pz=eye.z+dz*ratio;
    const centre=this.road.xAt(-pz),abs=Math.abs(px-centre);
    if(abs>5.28)return;
    const scale=Math.min(1,-dz/6.5)*(1-Math.max(0,(-dz-118)/32));
    if(scale<=0)return;
    const edgeFade=1-THREE.MathUtils.smoothstep(abs,4.25,5.28);
    if(edgeFade<=0.01)return;
    const surface=this.road.scroll-pz;
    const sMod=((surface%1008)+1008)%1008;
    const inTunnel=THREE.MathUtils.smoothstep(sMod,210,224)*(1-THREE.MathUtils.smoothstep(sMod,376,390));
    const viaDist=Math.abs(((sMod-168+168)%336+336)%336-168);
    const inViaduct=(1-THREE.MathUtils.smoothstep(viaDist,3.2,9.5))*(1-inTunnel);
    const cityFade=city?(1-inTunnel)*(1-inViaduct*.65)*(bayOffset(surface)>=0?0:1):1;
    if(cityFade<=0.01)return;
    const tunnelAtten=city?1:1-.52*inTunnel;
    const pose=this.pose,mesh=this.mesh;
    const angle=Math.atan2(dx,dz);
    const cross=Math.abs(Math.sin(angle)+this.road.slopeAt(-pz)*Math.cos(angle));
    const room=Math.max(.15,4.8-abs);
    pose.position.set(centre+THREE.MathUtils.clamp(px-centre,-4.47,4.47),.019,pz);
    pose.rotation.y=angle;
    pose.scale.set(Math.min(width,room*2.7),1,Math.min(length,2*room/(.07+cross),-dz*.88));
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count,pose.matrix);
    mesh.setColorAt(mesh.count++,this.tint.copy(color).multiplyScalar(power*scale*edgeFade*cityFade*tunnelAtten));
  }
  car(group,kind){
    if(!group.visible||group.position.z>this.eye.z-2.4)return;
    const truck=kind==='truck',coupe=kind==='coupe';
    const rear=truck?3.98:kind==='van'?2.29:coupe?2.135:2.08;
    const width=truck?.84:coupe?.58:.65;
    const cos=Math.cos(group.rotation.y),sin=Math.sin(group.rotation.y);
    // Project subtle warm headlight pool ahead of traffic before tail lights so rival brake order stays intact.
    if(!coupe&&group.position.z<this.eye.z-12&&group.position.z>this.eye.z-95){
      const front=truck?4.1:kind==='van'?2.35:2.15;
      this.project(group.position.x-sin*front,.68,group.position.z-cos*front,headWarm,truck?1.45:1.15,7.5,.42);
    }
    const brake=coupe?group.getObjectByName('brake').visible:group.braking;
    for(const side of [-1,1]){
      const x=group.position.x+sin*rear+side*width*cos;
      const z=group.position.z+cos*rear-side*width*sin;
      const turn=group.turn===side||group.turn===2;
      this.project(x,truck?.64:.79,z,turn?amber:red,brake?.91:.71,brake?9:6,brake?1.55:turn?1.18:.82);
    }
  }
  update(run){
    const {highway:road,weather}=run.cockpit,s=weather.current;
    const mesh=this.mesh;
    mesh.count=0;
    mesh.visible=s.wet>.04&&s.lamp>.04;
    if(!mesh.visible)return;
    this.eye=run.game.camera.position;
    this.road=road;
    mesh.material.opacity=(.13+.7*s.wet)*s.lamp*(1-.65*road.tunnel);
    for(let i=0;i<road.neonCount;i++){
      const light=road.neons[i];
      this.project(light.x,light.y,-light.d,light.tint,2.4,16,1.22,true);
    }
    for(let i=0;i<road.lampD.length;i+=2){
      const d=road.lampD[i],abs=road.scroll+d;
      if(d < -this.eye.z-2 || d > 145)continue;
      if(bayOffset(abs)>=0){
        for(const side of [-1,1]){
          this.project(road.xAt(d)+side*5.2,2.4,-d,side<0?bayCyan:bayViolet,1.15,13,.58);
        }
        continue;
      }
      const tube=tunnelAt(abs)>=0;
      for(const side of [-1,1]){
        this.project(road.xAt(d)+side*4.4,tube?4.7:6.78,-d,tube?cool:gold,.87,10,.63);
      }
    }
    const chase=run.chase;
    if(chase?.active&&chase.car?.visible){
      const car=chase.car,cos=Math.cos(car.rotation.y),sin=Math.sin(car.rotation.y);
      const boost=THREE.MathUtils.clamp(run.boostBlend??0,0,1);
      const flash=run.cockpit.power?.flash??0;
      const brake=chase.brake?.visible;
      for(const side of [-1,1]){
        const rx=car.position.x+sin*2.135+side*.58*cos;
        const rz=car.position.z+cos*2.135-side*.58*sin;
        this.project(rx,.78,rz,red,brake?.95:.62,brake?7.5:4.8,brake?1.3:.55);
        if(boost>.05||flash>.1){
          const ex=car.position.x+sin*2.21+side*.61*cos;
          const ez=car.position.z+cos*2.21-side*.61*sin;
          const hot=flash>.18;
          this.project(ex,.32,ez,hot?backfire:nitroBlue,.68+.28*boost,4.5+5*boost,Math.min(1.5,flash*.9+boost*.95));
        }
      }
    }
    for(const car of run.traffic)if(!car.smashed)this.car(car.group,car.kind);
    if(run.patrol?.group?.visible){
      this.car(run.patrol.group,'sedan');
      const pg=run.patrol.group,side=run.patrol.flashSide||-1;
      const cos=Math.cos(pg.rotation.y),sin=Math.sin(pg.rotation.y);
      this.project(pg.position.x+side*.35*cos+sin*.18,1.55,pg.position.z-side*.35*sin+cos*.18,
        side<0?patrolRed:patrolBlue,1.8,14,1.35);
    }
    const rival=run.partner||run.leader||run.boss;
    if(rival)this.car(rival.group,'coupe');
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
}
