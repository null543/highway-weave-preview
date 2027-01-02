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
  c.width=c.height=64;
  const g=c.getContext('2d');
  const fill=g.createRadialGradient(31,29,2,32,32,29);
  fill.addColorStop(0,'rgba(170,204,234,.03)');
  fill.addColorStop(.5,'rgba(22,39,60,.15)');
  fill.addColorStop(.78,'rgba(5,17,34,.48)');
  fill.addColorStop(.9,'rgba(141,199,255,.24)');
  fill.addColorStop(1,'rgba(129,195,255,0)');
  g.fillStyle=fill;
  g.beginPath();g.arc(32,32,30,0,Math.PI*2);g.fill();
  g.lineCap='round';
  // Dark underside and a crisp upper-left catchlight read as a spherical bead.
  for(const [a,b,width,color] of [[.82,1.9,5,'#b8e3fb9c'],[3.7,4.46,6,'#ffffffd8'],[3.78,4.15,2.5,'#ffffff']]){
    g.beginPath();g.arc(32,32,21,a,b);g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  g.fillStyle='#ffffffc8';
  g.beginPath();g.arc(24,21,3.2,0,Math.PI*2);g.fill();
  g.strokeStyle='#07142588';g.lineWidth=2;
  g.beginPath();g.arc(32,33,25,.25,2.7);g.stroke();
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
      // Condensation gathers near the A-pillars while the centre of the view stays legible.
      const nearPillar=this.random()<.72;
      let x;
      if(nearPillar){
        const side=this.random()<.5?-1:1;
        x=side*(.27+.445*Math.pow(this.random(),.62));
      }else{
        x=(this.random()*1.42-.71)*.9;
      }
      const edge=Math.min(1,Math.max(0,(Math.abs(x)-.28)/.43));
      const size=(.0052+.0145*this.random()**2)*(1-.18*(1-edge));
      drops.push({x,y:this.random()*.63,size,life:.6+this.random()*1.35});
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
let cachedFilm;
function filmPixels(pivots,w,h){
  const key=pivots.join(',');
  if(cachedFilm?.key===key)return cachedFilm.data;
  const data=new Uint8Array(w*h*4);
  let seed=3187;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(i+.5)/w*1.52-.76,y=(j+.5)/h*.65;
    const edgeWeight=Math.pow(Math.min(1,Math.abs(x)/.72),2.15);
    let mist=.025+.31*edgeWeight+.025*Math.pow(Math.max(0,(y-.52)/.13),1.5);
    let trace=0;
    for(const pivot of pivots){
      const dx=x-pivot;
      if(dx<.13*y||Math.abs(dx)>.65)continue;
      const r=Math.sqrt(dx*dx+y*y);
      if(r>.635||r<.1)continue;
      const line=Math.sin(r*475)*Math.sin(r*153);
      const clean=Math.min(1,Math.max(0,(.607-r)/.018));
      if(clean>0){
        const swept=.010+.035*(.5+.5*line)+.010*Math.sin(824*r);
        mist=mist*(1-clean)+Math.min(mist,swept)*clean;
      }
      // A thin wet ridge and uneven contact line left at the blade's outer tip.
      const ridge=Math.exp(-Math.pow((r-.607)/.0045,2));
      trace=Math.max(trace,ridge*(.13+.10*(.5+.5*line)));
    }
    mist=Math.min(1,mist+trace);
    const p=(j*w+i)*4;
    data[p]=149;data[p+1]=174;data[p+2]=194;
    data[p+3]=255*mist*(.34+.66*rand());
  }
  // Deterministic micro-beads cluster along both pillars in the static film.
  const cw=7,ch=7;
  const hash=(a,b)=>{let s=Math.imul(a+374761393,668265263)^Math.imul(b+1274126177,2246822519);s=(s^(s>>>13))*1274126177;return ((s^(s>>>16))>>>0)/4294967296;};
  for(let cy=0;cy<Math.floor(h/ch);cy++)for(let cx=0;cx<Math.floor(w/cw);cx++){
    const px=(cx+.18+.64*hash(cx,cy))*cw;
    const py=(cy+.16+.68*hash(cx+911,cy+37))*ch;
    const x=(px/w)*1.52-.76,y=(py/h)*.65;
    const edge=Math.min(1,Math.max(0,(Math.abs(x)-.29)/.38));
    if(edge<.03||hash(cx+503,cy+719)>.22+.52*edge)continue;
    const radius=.7+hash(cx+41,cy+97)*2.15;
    const cx0=Math.round(px),cy0=Math.round(py);
    const xmin=Math.max(0,Math.floor(cx0-radius-1)),xmax=Math.min(w-1,Math.ceil(cx0+radius+1));
    const ymin=Math.max(0,Math.floor(cy0-radius-1)),ymax=Math.min(h-1,Math.ceil(cy0+radius+1));
    for(let j=ymin;j<=ymax;j++)for(let i=xmin;i<=xmax;i++){
      const u=(i-cx0)/radius,v=(j-cy0)/radius,d2=u*u+v*v;
      if(d2>=1)continue;
      const rim=Math.pow(1-d2,.45);
      const hl=Math.max(0,1-Math.hypot(i-cx0+radius*.35,j-cy0+radius*.4)/Math.max(.6,radius*.55));
      const p=(j*w+i)*4;
      data[p]=Math.min(255,data[p]+30*hl+12*rim);
      data[p+1]=Math.min(255,data[p+1]+42*hl+18*rim);
      data[p+2]=Math.min(255,data[p+2]+54*hl+22*rim);
      data[p+3]=Math.min(255,data[p+3]+(18+92*edge)*rim*(.55+.45*hash(i,j)));
    }
  }
  cachedFilm={key,data};
  return data;
}

function film(pivots){
  // Reuse static pixels on restart, but keep disposable textures scene-local.
  const w=768,h=320;
  const map=new THREE.DataTexture(filmPixels(pivots,w,h),w,h);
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
