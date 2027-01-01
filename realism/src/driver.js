import {upholstery} from './trim.js';
import * as THREE from 'three';
import {batchCabin} from './cabinBatch.js';

// The fingertips curl behind the rim. Wrists stay fixed to the grips while
// the sleeves reach back towards the driver's elbows in cabin space.
export function driver(group,wheel){
  const grain=upholstery();
  const suede=new THREE.MeshStandardMaterial({map:grain,color:0x785f4a,roughness:.78,emissive:0x281910,bumpMap:grain,bumpScale:.0002});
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
    for(let i=0;i<4;i++){
      const y=.035-.024*i;
      curve(suede,.013-i*.0005,[.002,y,.036],[.027,y,.025],[.033,y,-.007],[.019,y,-.031],[-.008,y,-.033]);
      oval(suede,.002,y,.036,.014,.013,.013);
      oval(cuff,.031,y,.016,.009,.009,.012);
    }
    oval(suede,-.016,.005,.033,.02,.034,.02);
    curve(suede,.016,[-.021,0,.033],[-.032,.023,.024],[-.027,.049,.008]);
    oval(suede,-.027,.049,.008,.016,.017,.016);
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
