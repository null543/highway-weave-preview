import {WetRoad} from './wetRoad.js';
import * as THREE from 'three';
import {softDiscTexture} from './textures.js';

// Droplets are phased by simulation time so a replay can seek backwards.
export class Spray {
  constructor(root){
    this.reflections=new WetRoad(root);
    this.cloud=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),
      new THREE.MeshBasicMaterial({map:softDiscTexture(),transparent:true,depthWrite:false}),180);
    this.cloud.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cloud.frustumCulled=false;
    this.cloud.visible=false;
    this.pose=new THREE.Object3D();
    this.tint=new THREE.Color();
    root.add(this.cloud);
  }
  update(run,time,player){
    this.reflections.update(run);
    const {rain:outside,night}=run.cockpit.weather.current;
    const road=run.cockpit.highway;
    // Attenuate tire spray smoothly across viaduct shelters and tunnel portals.
    const shelter=(1-road.tunnel)*(1-.35*(road.cover||0));
    const rain=outside*shelter;
    const cloud=this.cloud;
    cloud.visible=rain>.14;
    if(!cloud.visible)return;
    cloud.material.opacity=.32*rain;
    cloud.material.color.setScalar(1-.42*night);
    cloud.count=0;
    for(const c of run.traffic){
      if(c.smashed||!c.group.visible)continue;
      const slip=Math.min(1,Math.abs(c.yaw||0)*6);
      this.trail(c.group,c.kind,time,slip,Math.sign(c.yaw||0));
    }
    const rival=run.partner||run.leader||run.opponent;
    if(rival){
      const slip=Math.min(1,Math.abs(rival.yaw||0)*6);
      this.trail(rival.group,rival.kind||'coupe',time,slip,Math.sign(rival.yaw||0));
    }
    if(player){
      const vx=run.playerVX||0;
      this.trail(player,'coupe',time,Math.min(1,Math.abs(vx)/7),Math.sign(vx));
    }
    cloud.instanceMatrix.needsUpdate=true;
    if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;
  }
  trail(group,kind,t,slip=0,dir=0){
    if(!group.visible||group.position.z>2||group.position.z< -58)return;
    const model=this.pose,cloud=this.cloud;
    if(cloud.count+12>cloud.instanceMatrix.count)return;
    const rear=kind==='truck'?3.96:kind==='van'?2.27:2.1;
    const angle=group.rotation.y,cos=Math.cos(angle),sin=Math.sin(angle);
    const boost=1+.28*slip;
    for(let i=0;i<12;i++){
      const side=i%2?1:-1;
      const u=(t*2.35+i*.421+rear)%1;
      const x=side*(.78+(.49+.24*slip)*u)-dir*slip*.38*u,z=rear+3.8*u;
      model.position.set(group.position.x+x*cos+z*sin,.12+.38*u,group.position.z+z*cos-x*sin);
      model.scale.set((.4+1.6*u)*boost,(.24+1.1*u)*boost,1);
      const fade=Math.sin(Math.PI*u);
      model.scale.multiplyScalar(fade);
      model.updateMatrix();
      cloud.setMatrixAt(cloud.count,model.matrix);
      cloud.setColorAt(cloud.count++,this.tint.setRGB(.86,.66+u*.2,.75+.25*u));
    }
  }
}
