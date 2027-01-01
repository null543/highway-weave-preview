import * as THREE from 'three';

// Only rigid, opaque siblings sharing the exact same material. Moving
// assemblies (wheel, wipers, paddles) retain their own local coordinate space.
export function batchCabin(parent){
  const batches=new Map();
  for(const part of parent.children){
    const m=part.material;
    if(!part.isMesh||part.isInstancedMesh||!part.visible||part.children.length||
       part.name||Array.isArray(m)||m.transparent||!part.geometry.index)continue;
    const attrs=part.geometry.attributes;
    if(!attrs.position||!attrs.normal||!attrs.uv||Object.keys(attrs).length!==3)continue;
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(part);
  }
  for(const [material,parts] of batches){
    if(parts.length<2)continue;
    const vertices=parts.reduce((n,p)=>n+p.geometry.attributes.position.count,0);
    const indices=parts.reduce((n,p)=>n+p.geometry.index.count,0);
    const geo=new THREE.BufferGeometry();
    for(const key of ['position','normal','uv']){
      const stride=key==='uv'?2:3;
      geo.setAttribute(key,new THREE.BufferAttribute(new Float32Array(vertices*stride),stride));
    }
    const index=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
    const v=new THREE.Vector3(),normal=new THREE.Matrix3();
    let offset=0,cursor=0;
    for(const part of parts){
      part.updateMatrix();
      normal.getNormalMatrix(part.matrix);
      const {position,uv,normal:n}=part.geometry.attributes;
      for(let i=0;i<position.count;i++){
        v.fromBufferAttribute(position,i).applyMatrix4(part.matrix);
        geo.attributes.position.setXYZ(offset+i,v.x,v.y,v.z);
        v.fromBufferAttribute(n,i).applyNormalMatrix(normal);
        geo.attributes.normal.setXYZ(offset+i,v.x,v.y,v.z);
      }
      geo.attributes.uv.array.set(uv.array,offset*2);
      for(const i of part.geometry.index.array)index[cursor++]=offset+i;
      offset+=position.count;
      parent.remove(part);
      part.geometry.dispose();
    }
    geo.setIndex(new THREE.BufferAttribute(index,1));
    parent.add(new THREE.Mesh(geo,material));
  }
}
