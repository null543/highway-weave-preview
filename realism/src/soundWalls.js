import * as THREE from 'three';
import {bayOffset} from './route.js';
import {tunnelAt} from './tunnel.js';
import {acousticAtlas,enhanceSoundWallMaterial} from './gemini/roadside.js';

// Ribbed acoustic panels along the exposed approach sections. All panels
// share one instanced draw, all 3D H-beam uprights share a second draw,
// and every pose/variant is derived from absolute route distance for replay.
export function soundWalls(road){
  const map=acousticAtlas();
  const mat=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,roughness:.58,metalness:.14});
  road.light.bind(mat,'rail');
  enhanceSoundWallMaterial(mat);

  const wallCap=148,postCap=160;
  const geo=new THREE.PlaneGeometry(1,1);
  const variants=new Float32Array(wallCap);
  const variantAttr=new THREE.InstancedBufferAttribute(variants,1);
  geo.setAttribute('panelVariant',variantAttr);
  const walls=new THREE.InstancedMesh(geo,mat,wallCap);
  walls.frustumCulled=false;
  walls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  walls.name='acoustic-panels';
  road.root.add(walls);

  const postMat=new THREE.MeshStandardMaterial({color:0x3b4452,roughness:.58,metalness:.35});
  road.light.bind(postMat,'rail');
  const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),postMat,postCap);
  posts.frustumCulled=false;
  posts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  posts.name='acoustic-posts';
  road.root.add(posts);

  const pose=new THREE.Object3D();
  const postPose=new THREE.Object3D();
  return ()=>{
    let count=0,postCount=0;
    const first=Math.floor((road.scroll-24)/4.5);
    for(let i=first;i<first+74;i++){
      const start=i*4.5;
      if(bayOffset(start)>=0||bayOffset(start+4.5)>=0||tunnelAt(start)>=0||tunnelAt(start+4.5)>=0)continue;
      const d=start-road.scroll;
      const x=road.xAt(d),dx=road.xAt(d+4.5)-x;
      const yaw=-Math.atan2(4.5,dx);
      const span=Math.hypot(4.5,dx)+.008;
      pose.rotation.y=yaw;
      postPose.rotation.y=yaw;
      for(const side of [-1,1]){
        const phase=((i+(side<0?6:0))%23+23)%23;
        if(phase>=17)continue;
        if(count>=wallCap)continue;
        const h=phase<2||phase>=15?.69:1.26;
        const variant=(((Math.imul(i,2654435761)>>>0)+(side<0?1:3))&3);
        variants[count]=variant;
        pose.position.set(x+dx*.5+side*6.11,.7+h*.5,-d-2.25);
        pose.scale.set(span,h,1);
        pose.updateMatrix();
        walls.setMatrixAt(count++,pose.matrix);
        // Real-scale 3D H-beam upright at each panel joint.
        if(postCount<postCap){
          postPose.position.set(x+side*6.07,.72+h*.5,-d);
          postPose.scale.set(.11,h+.06,.13);
          postPose.updateMatrix();
          posts.setMatrixAt(postCount++,postPose.matrix);
        }
      }
    }
    walls.count=count;
    posts.count=postCount;
    walls.instanceMatrix.needsUpdate=true;
    variantAttr.needsUpdate=true;
    posts.instanceMatrix.needsUpdate=true;
  };
}
