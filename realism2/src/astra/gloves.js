import * as THREE from 'three';
import {photo} from '../photo.js';
import {upholstery} from '../trim.js';
import {batchCabin} from '../cabinBatch.js';

// The full pack supplies the sculpt before the first frame. The compact
// procedural grip uses the same wrist anchors in lite mode and offline.
const axisZ=new THREE.Vector3(0,0,1);
function ellipsoid(geometry,center,scale,rot=0,deform=null){
  const p=geometry.attributes.position;
  const c=Math.cos(rot),s=Math.sin(rot);
  for(let i=0;i<p.count;i++){
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(deform){[x,y,z]=deform(x,y,z)}
    x*=scale[0];y*=scale[1];z*=scale[2];
    p.setXYZ(i,center[0]+x*c-y*s,center[1]+x*s+y*c,center[2]+z);
  }
  p.needsUpdate=true;
  geometry.computeVertexNormals();
  return geometry;
}

function tube(points,radii,radial=10){
  const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const segments=radii.length-1;
  const geo=new THREE.TubeGeometry(path,segments,1,radial,false);
  const position=geo.attributes.position,normal=geo.attributes.normal,v=new THREE.Vector3();
  for(let i=0;i<=segments;i++){
    const center=path.getPointAt(i/segments);
    for(let j=0;j<=radial;j++){
      const k=i*(radial+1)+j;
      v.fromBufferAttribute(normal,k).multiplyScalar(radii[i]).add(center);
      position.setXYZ(k,v.x,v.y,v.z);
    }
  }
  position.needsUpdate=true;
  geo.computeVertexNormals();
  return {geo,path};
}

function line(parent,points,radius,material,segments=12){
  const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const mesh=new THREE.Mesh(new THREE.TubeGeometry(path,segments,radius,5,false),material);
  parent.add(mesh);
  return mesh;
}

export function createGloveRig(group,wheel,options={}){
  const grain=upholstery();
  const leather=new THREE.MeshStandardMaterial({
    map:grain,color:0x785f4a,roughness:.78,emissive:0x281910,bumpMap:grain,bumpScale:.0002
  });
  if(photo.leather){
    leather.normalMap=photo.leather;
    leather.normalScale.set(.28,.28);
    leather.bumpMap=null;
    leather.color.setHex(0x98633f);
  }
  const cuffMat=new THREE.MeshStandardMaterial({map:grain,color:0x282632,roughness:.74,emissive:0x0f1015});
  const foldMat=new THREE.MeshStandardMaterial({map:grain,color:0x4b3122,roughness:.86,emissive:0x170b06,bumpMap:grain,bumpScale:.00025});
  if(photo.leather){foldMat.normalMap=photo.leather;foldMat.normalScale.set(.3,.3);foldMat.bumpMap=null}
  const thread=new THREE.MeshStandardMaterial({color:0xc46b35,roughness:.55,emissive:0x441d0d});
  const model=options.model??photo.glove;
  function addFallback(hand,side){
    const sculpt=new THREE.Group();
    sculpt.name='glove-sculpt';
    hand.add(sculpt);
    const mirror=points=>side<0?points.map(([x,y,z])=>[-x,y,z]):points;
    const addOval=(material,center,scale,rotation=0,detail=[12,8],deform=null)=>{
      const geometry=ellipsoid(new THREE.SphereGeometry(1,detail[0],detail[1]),center,scale,rotation,deform);
      const mesh=new THREE.Mesh(geometry,material);sculpt.add(mesh);return mesh;
    };
    // Continuous padded palm and thenar pad; taper toward the wrist and swell at knuckles.
    addOval(leather,[side*.013,-.009,.028],[.043,.062,.032],side*.32,[16,10],(x,y,z)=>{
      const taper=.84+.16*Math.sin((y+1)*Math.PI/4);
      const dorsal=Math.max(0,z);
      const knuckle=.035*dorsal*Math.exp(-Math.pow((y-.42)/.25,2))*(.58+.42*Math.cos(x*Math.PI*2.7));
      const tendon=.012*dorsal*Math.exp(-Math.pow((x+.14)/.26,2))*Math.exp(-Math.pow((y+.15)/.55,2));
      return [x*taper,y,z*(.93+.07*Math.cos(y*1.7))+knuckle+tendon];
    });
    addOval(leather,[side*.032,-.046,.059],[.044,.042,.044]);
    addOval(cuffMat,[side*.014,-.011,.05],[.031,.042,.012],side*.32);

    const fingerY=[.035,.012,-.011,-.034],reach=[0,.003,.001,-.005],factor=[1,.985,.95,.92];
    for(let i=0;i<4;i++){
      const y=fingerY[i],r=reach[i],f=factor[i];
      const points=mirror([[.006,y,.035],[.026,y,.027],[.033,y,.006],[.029,y,-.016],[.013,y,-.031],[-.012-r,y+.003,-.029]]);
      const radii=[.014,.0153,.0148,.0138,.0128,.0124,.0114,.0098,.002].map(a=>a*f);
      const {geo,path}=tube(points,radii,10);
      sculpt.add(new THREE.Mesh(geo,leather));
      // Two subtle cross-grain creases ride over the knuckle bends.
      for(const t of [.26,.55]){
        const center=path.getPointAt(t),tangent=path.getTangentAt(t).normalize();
        const fingerRadius=radii[Math.round(t*(radii.length-1))]*1.02;
        const ring=new THREE.Mesh(new THREE.TorusGeometry(fingerRadius,.00072,4,8),foldMat);
        ring.position.copy(center);
        ring.quaternion.setFromUnitVectors(axisZ,tangent);
        sculpt.add(ring);
      }
    }
    const thumbPoints=mirror([[.005,-.019,.038],[-.017,.003,.036],[-.03,.026,.025],[-.037,.046,.011],[-.039,.057,-.004]]);
    const thumbRadii=[.021,.0225,.022,.0208,.0188,.0172,.0155,.012,.002];
    const thumb=tube(thumbPoints,thumbRadii,10);
    sculpt.add(new THREE.Mesh(thumb.geo,leather));
    for(const t of [.34,.62]){
      const ring=new THREE.Mesh(new THREE.TorusGeometry(thumbRadii[Math.round(t*(thumbRadii.length-1))]*1.02,.0008,4,8),foldMat);
      ring.position.copy(thumb.path.getPointAt(t));
      ring.quaternion.setFromUnitVectors(axisZ,thumb.path.getTangentAt(t).normalize());
      sculpt.add(ring);
    }
    line(sculpt,mirror([[-.035,.019,.033],[-.026,.022,.043],[-.018,.021,.041]]),.00085,cuffMat,8);
    line(sculpt,mirror([[-.035,.024,.033],[-.026,.027,.043],[-.018,.023,.041]]),.00085,cuffMat,8);
    line(sculpt,mirror([[-.018,-.04,.052],[-.032,-.021,.061],[-.029,.004,.064]]),.00105,foldMat,10);
    line(sculpt,mirror([[-.008,-.034,.058],[.015,-.018,.063],[.029,.013,.058]]),.0016,thread,10);
    line(sculpt,mirror([[-.008,-.028,.058],[.015,-.012,.063],[.029,.019,.058]]),.0016,thread,10);

    const bandPosition=new THREE.Vector3(side*.038,-.055,.066);
    const bandQuat=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.76,0,0));
    const cuff=new THREE.Mesh(new THREE.CylinderGeometry(.047,.05,.034,24,2,true),cuffMat);
    cuff.position.copy(bandPosition);
    cuff.quaternion.copy(bandQuat);
    sculpt.add(cuff);
    for(const y of [-.013,0,.013]){
      const rib=new THREE.Mesh(new THREE.TorusGeometry(.0485,.0011,4,16).rotateX(Math.PI/2),cuffMat);
      rib.position.copy(bandPosition).add(new THREE.Vector3(0,y,0).applyQuaternion(bandQuat));
      rib.quaternion.copy(bandQuat);
      sculpt.add(rib);
    }
    for(const y of [-.012,.012]){
      const stitch=new THREE.Mesh(new THREE.TorusGeometry(.048,.0014,4,16).rotateX(Math.PI/2),thread);
      stitch.position.copy(bandPosition).add(new THREE.Vector3(0,y,0).applyQuaternion(bandQuat));
      stitch.quaternion.copy(bandQuat);
      sculpt.add(stitch);
    }
    batchCabin(sculpt);
  }
  const entries=[];
  for(const side of [-1,1]){
    const hand=new THREE.Group();
    hand.name=side<0?'left-grip':'right-grip';
    hand.position.set(side*.176,.036,0);
    hand.rotation.z=side*.19;
    wheel.add(hand);
    if(model){
      // Three flips winding for a negative world determinant. Share one
      // immutable geometry per part across hands and through replay.
      const glove=model.clone();
      glove.name='glove-asset';
      glove.scale.x*=side;
      glove.traverse(part=>{
        if(!part.isMesh)return;
        const id=part.material.name.toLowerCase();
        part.material=id.includes('cuff')?cuffMat:id.includes('thread')?thread:
          id.includes('fold')?foldMat:leather;
        if(part.material===leather)leather.vertexColors=!!part.geometry.attributes.color;
      });
      hand.add(glove);
    }else{
      addFallback(hand,side);
    }
    const wrist=new THREE.Vector3(side*.035,-.05,.062);
    const elbow=new THREE.Vector3(-.3+side*.31,.53,.27);
    const arm=new THREE.Mesh(new THREE.CylinderGeometry(.05,.081,1,18),cuffMat);
    arm.name='sleeve';
    group.add(arm);
    entries.push({hand,wrist,arm,elbow});
  }
  const up=new THREE.Vector3(0,1,0),point=new THREE.Vector3(),delta=new THREE.Vector3();
  return ()=>{
    wheel.updateMatrix();
    for(const {hand,wrist,arm,elbow} of entries){
      point.copy(wrist).applyQuaternion(hand.quaternion).add(hand.position).applyMatrix4(wheel.matrix);
      delta.subVectors(point,elbow);
      arm.scale.y=delta.length();
      arm.position.lerpVectors(elbow,point,.5);
      arm.quaternion.setFromUnitVectors(up,delta.normalize());
    }
  };
}
