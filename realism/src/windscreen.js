import * as THREE from 'three';

// Coordinates are in metres in the plane of the glass, relative to the pivots.
export function wiped(x,y,pivots,previous,current){
  for(const pivot of pivots){
    const dx=x-pivot, r2=dx*dx+y*y;
    if(r2<.115**2||r2>.605**2)continue;
    const angle=Math.atan2(y,dx)-Math.asin(.014/Math.sqrt(r2));
    if(angle>=Math.min(previous,current)-.018&&angle<=Math.max(previous,current)+.018)return true;
  }
  return false;
}

function bead(){
  const c=document.createElement('canvas');
  c.width=c.height=32;
  const g=c.getContext('2d');
  const fill=g.createRadialGradient(16,16,2,16,16,15);
  fill.addColorStop(0,'rgba(160,194,228,.04)');
  fill.addColorStop(.76,'rgba(5,19,39,.32)');
  fill.addColorStop(1,'rgba(129,195,255,0)');
  g.fillStyle=fill;
  g.fillRect(0,0,32,32);
  g.lineCap='round';
  for(const [a,b,width,color] of [[.85,2.1,3,'#a4d5edaa'],[3.8,4.52,4,'#ffffffed']]){
    g.beginPath();g.arc(16,16,10,a,b);g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

export class Windscreen{
  constructor({group,wiperL,wiperR}){
    const mount=wiperL.parent;
    this.pivots=[mount.position.x,wiperR.parent.position.x];
    this.drops=[];
    this.matrix=new THREE.Matrix4();
    this.mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),
      new THREE.MeshBasicMaterial({map:bead(),transparent:true,depthWrite:false,opacity:.8}),320);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled=false;
    this.mesh.position.set(0,mount.position.y,mount.position.z);
    this.mesh.rotation.copy(mount.rotation);
    this.mesh.count=0;
    this.mesh.renderOrder=8;
    this.previous=wiperL.rotation.z;
    this.credit=0;
    // Keep visual variation independent of traffic generation.
    let seed=2131;
    this.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
    this.sheet=film(this.pivots);
    this.sheet.position.copy(this.mesh.position);
    this.sheet.rotation.copy(mount.rotation);
    group.add(this.mesh,this.sheet);
  }
  update(dt,rain,speed,sweep,tint,light=0){
    this.sheet.visible=rain>.01;
    this.sheet.material.opacity=rain*(.36+.19*light);
    this.mesh.material.opacity=.7+.24*light;
    const {mesh,drops,matrix}=this;
    if(tint&&rain>0){
      mesh.material.color.setHex(0xffffff).lerp(tint,.32);
    }
    this.credit+=dt*rain*(120+speed*3);
    const spawn=Math.floor(this.credit);
    this.credit-=spawn;
    for(let i=0;i<spawn&&drops.length<320;i++){
      drops.push({x:this.random()*1.42-.71,y:this.random()*.63,
        size:.006+.017*this.random()**2,life:.65+this.random()*1.45});
    }
    let count=0;
    for(const drop of drops){
      drop.life-=dt;
      drop.y+=dt*(speed*.039-.5)*drop.size;
      drop.x+=dt*speed*.001*drop.x;
      if(drop.life<=0||drop.y>.63||drop.y<0||wiped(drop.x,drop.y,this.pivots,this.previous,sweep))continue;
      const size=drop.size*Math.min(1,drop.life*3);
      matrix.makeScale(size,size*(1+speed*.003),1);
      matrix.setPosition(drop.x,drop.y,-.014);
      drops[count]=drop;
      mesh.setMatrixAt(count++,matrix);
    }
    this.previous=sweep;
    drops.length=mesh.count=count;
    mesh.visible=count>0;
    if(count)mesh.instanceMatrix.needsUpdate=true;
  }
}

// A single, precomputed mask in glass coordinates. The two clean arcs share
// the pivots and blade length used by the droplet simulation.
function film(pivots){
  const w=768,h=320,data=new Uint8Array(w*h*4);
  let seed=3187;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(i+.5)/w*1.52-.76,y=(j+.5)/h*.65;
    let mist=.43;
    for(const pivot of pivots){
      const dx=x-pivot;
      if(dx<.13*y)continue;
      const r=Math.sqrt(dx*dx+y*y);
      if(r>.633||r<.1)continue;
      const line=Math.sin(r*475)*Math.sin(r*153);
      const streak=.065+.05*line+.024*Math.sin(824*r);
      const edge=Math.min(1,Math.abs(.60-r)*66);
      mist=Math.min(mist,(r>.606?.39:streak)*edge+.65*(1-edge));
    }
    const p=(j*w+i)*4;
    data[p]=149;data[p+1]=172;data[p+2]=190;
    data[p+3]=255*mist*(.33+.67*rand());
  }
  const map=new THREE.DataTexture(data,w,h);
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(1.52,.65).translate(0,.325,-.018),
    new THREE.MeshBasicMaterial({map,transparent:true,opacity:0,depthWrite:false}));
  sheet.renderOrder=7;
  // Transparent film is visual only, never a solid cabin surface.
  sheet.raycast=()=>{};
  return sheet;
}
