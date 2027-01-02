import {photo} from './photo.js';
import {upholstery} from './trim.js';
import * as THREE from 'three';
import {batchCabin} from './cabinBatch.js';

// The fingertips curl behind the rim. Wrists stay fixed to the grips while
// the sleeves reach back towards the driver's elbows in cabin space.
export function driver(group,wheel){
  const grain=upholstery();
  const suede=new THREE.MeshStandardMaterial({map:grain,color:0x785f4a,roughness:.78,emissive:0x281910,bumpMap:grain,bumpScale:.0002});
  if(photo.leather){
    suede.normalMap=photo.leather;
    suede.normalScale.set(.26,.26);
    suede.bumpMap=null;
    suede.color.setHex(0x98633f);
  }
  const cuff=new THREE.MeshStandardMaterial({map:grain,color:0x282632,roughness:.74,emissive:0x0f1015});
  const seam=new THREE.MeshStandardMaterial({color:0xc46b35,roughness:.55,emissive:0x441d0d});
  const arms=[];
  for(const side of [-1,1]){
    const hand=new THREE.Group();
    hand.name=side<0?'left-grip':'right-grip';
    wheel.add(hand);
    hand.position.set(side*.176,.036,0);
    hand.rotation.z=side*.19;
    function oval(material,x,y,z,w,h,d){
      const o=new THREE.Mesh(new THREE.SphereGeometry(1,14,10),material);
      o.position.set(side*x,y,z);o.scale.set(w,h,d);hand.add(o);
      return o;
    }
    function curve(material,r,...coords){
      const path=new THREE.CatmullRomCurve3(coords.map(([x,y,z])=>new THREE.Vector3(x*side,y,z)));
      hand.add(new THREE.Mesh(new THREE.TubeGeometry(path,10,r,7,false),material));
    }
    oval(suede,.013,-.009,.028,.043,.062,.032).rotation.z=side*.32;
    oval(suede,.032,-.046,.059,.044,.042,.044);
    oval(cuff,.014,-.011,.05,.031,.042,.012).rotation.z=side*.32;
    // Scale each cross section along the bend, including the rounded tip.
    function digit(radii,coords){
      const path=new THREE.CatmullRomCurve3(coords.map(([x,y,z])=>new THREE.Vector3(side*x,y,z)));
      const segments=radii.length-1;
      const geo=new THREE.TubeGeometry(path,segments,1,10,false);
      const {position,normal}=geo.attributes;
      const v=new THREE.Vector3();
      for(let i=0;i<=segments;i++){
        const center=path.getPointAt(i/segments);
        for(let j=0;j<=10;j++){
          const k=i*11+j;
          v.fromBufferAttribute(normal,k).multiplyScalar(radii[i]*.001).add(center);
          position.setXYZ(k,v.x,v.y,v.z);
        }
      }
      geo.computeVertexNormals();
      hand.add(new THREE.Mesh(geo,suede));
    }
    for(let i=0;i<4;i++){
      const y=.035-.023*i, reach=[0,.003,.001,-.005][i];
      digit([14,15,14,13,12,12.8,12,11,10,10,9,7,0],
        [[.006,y,.035],[.026,y,.027],[.033,y,.006],[.029,y,-.016],
         [.013,y,-.031],[-.012-reach,y+.003,-.029]]);
    }
    digit([21,22,20,18,16,14,15,15,14,13,11,8,0],
      [[.005,-.019,.038],[-.017,.003,.036],[-.03,.026,.025],
       [-.037,.046,.011],[-.039,.057,-.004]]);
    for(const y of [.019,.024]){
      curve(cuff,.00085,[-.035,y,.033],[-.026,y+.003,.043],[-.018,y+.002,.041]);
    }
    for(const offset of [0,.006]){
      curve(seam,.0016,[-.008,-.034+offset,.058],[.015,-.018+offset,.063],[.029,.013+offset,.058]);
    }
    const band=new THREE.Mesh(new THREE.CylinderGeometry(.046,.05,.034,18),cuff);
    band.position.set(side*.038,-.055,.066);
    band.rotation.x=-.76;
    hand.add(band);
    for(const dy of [-.013,.012]){
      const stitch=new THREE.Mesh(new THREE.TorusGeometry(.048,.0015,5,20),seam);
      stitch.rotation.x=.81;
      stitch.position.set(side*.038,-.055+dy*.72,.066-dy*.69);
      hand.add(stitch);
    }
    batchCabin(hand);
    const wrist=new THREE.Vector3(side*.035,-.05,.062);
    const elbow=new THREE.Vector3(-.3+side*.31,.53,.27);
    const arm=new THREE.Mesh(new THREE.CylinderGeometry(.05,.081,1,18),cuff);
    arm.name='sleeve';
    group.add(arm);
    arms.push({hand,wrist,arm,elbow});
  }
  const up=new THREE.Vector3(0,1,0),point=new THREE.Vector3(),axis=new THREE.Vector3();
  return ()=>{
    wheel.updateMatrix();
    for(const {hand,wrist,arm,elbow} of arms){
      point.copy(wrist).applyQuaternion(hand.quaternion).add(hand.position).applyMatrix4(wheel.matrix);
      axis.subVectors(point,elbow);
      arm.scale.y=axis.length();
      arm.position.lerpVectors(elbow,point,.5);
      arm.quaternion.setFromUnitVectors(up,axis.normalize());
    }
  };
}
