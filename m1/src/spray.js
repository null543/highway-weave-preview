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
    const rain=outside*(1-run.cockpit.highway.tunnel);
    const cloud=this.cloud;
    cloud.visible=rain>.14;
    if(!cloud.visible)return;
    cloud.material.opacity=.32*rain;
    cloud.material.color.setScalar(1-.42*night);
    cloud.count=0;
    for(const c of run.traffic)this.trail(c.group,c.kind,time);
    const rival=run.partner||run.leader;
    if(rival)this.trail(rival.group,'coupe',time);
    if(player)this.trail(player,'coupe',time);
    cloud.instanceMatrix.needsUpdate=true;
    if(cloud.instanceColor)cloud.instanceColor.needsUpdate=true;
  }
  trail(group,kind,t){
    if(!group.visible||group.position.z>2||group.position.z< -58)return;
    const model=this.pose,cloud=this.cloud;
    const rear=kind==='truck'?3.96:kind==='van'?2.27:2.1;
    const angle=group.rotation.y,cos=Math.cos(angle),sin=Math.sin(angle);
    for(let i=0;i<12;i++){
      const side=i%2?1:-1;
      const u=(t*2.35+i*.421+rear)%1;
      const x=side*(.78+.49*u),z=rear+3.8*u;
      model.position.set(group.position.x+x*cos+z*sin,.12+.38*u,group.position.z+z*cos-x*sin);
      model.scale.set(.4+1.6*u,.24+1.1*u,1);
      const fade=Math.sin(Math.PI*u);
      model.scale.multiplyScalar(fade);
      model.updateMatrix();
      cloud.setMatrixAt(cloud.count,model.matrix);
      cloud.setColorAt(cloud.count++,this.tint.setRGB(.86,.66+u*.2,.75+.25*u));
    }
  }
}
