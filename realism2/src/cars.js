import {photo} from './photo.js';
import {finishBody} from './bodywork.js';
import * as THREE from 'three';
import {contactShadow,softDiscTexture} from './textures.js';

// Low resolution reflection panorama shared by all vehicles in a run.
function reflections(night){
  if(night&&photo.night)return photo.night;
  const c=document.createElement('canvas');
  c.width=512;c.height=256;
  const g=c.getContext('2d'), sky=g.createLinearGradient(0,0,0,256);
  const colors=night?['#070b22','#24366e','#8a70d4','#1c1f36','#070912']:
    ['#324e94','#acc2fe','#ffb98a','#403547','#151520'];
  [0,.36,.48,.53,1].forEach((t,i)=>sky.addColorStop(t,colors[i]));
  g.fillStyle=sky;g.fillRect(0,0,512,256);
  // Crisp overhead highway light-strip ribbons that sweep across bodywork and hood.
  if(night){
    for(let i=0;i<8;i++){
      const y=22+i*11,x=(i*73)%512;
      const warm=i%3!==0;
      const glow=g.createLinearGradient(x,y,x+110,y);
      glow.addColorStop(0,'rgba(0,0,0,0)');
      glow.addColorStop(.5,warm?'rgba(255,213,150,0.46)':'rgba(142,238,255,0.42)');
      glow.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=glow;
      g.fillRect(x,y,110,warm?3:2.5);
      if(x+110>512)g.fillRect(x-512,y,110,warm?3:2.5);
    }
    const band=g.createLinearGradient(0,104,0,136);
    band.addColorStop(0,'rgba(255,140,180,0)');
    band.addColorStop(.5,'rgba(120,210,255,0.22)');
    band.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle=band;g.fillRect(0,104,512,32);
  }else{
    for(let i=0;i<5;i++){
      const y=26+i*16,x=(i*117)%512;
      const glow=g.createLinearGradient(x,y,x+140,y);
      glow.addColorStop(0,'rgba(255,255,255,0)');
      glow.addColorStop(.5,'rgba(255,244,225,0.34)');
      glow.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=glow;
      g.fillRect(x,y,140,4);
    }
  }
  const neonAccents=['#ff4b82','#49e8ff','#ffb454'];
  for(let i=0;i<128;i++){
    const x=i*4,h=6+24*Math.sin(i*13.7)**4+(i%5===0?9:0),top=124-h;
    g.fillStyle=night?'#10162d':'#28304a';
    g.fillRect(x,top,3.6,132-top);
    if(i%2===0){
      g.fillStyle=night?(i%7===0?neonAccents[(i/2)%3|0]:(i%3?'#ffdca3':'#7ceeff')):'rgba(255,235,205,0.65)';
      g.fillRect(x+.8,top+2,1.2,Math.max(2,126-top));
    }
  }
  const map=new THREE.CanvasTexture(c);
  map.mapping=THREE.EquirectangularReflectionMapping;
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

// Bake each traffic silhouette once, separating paint, trim and lit lenses.
const lensOffset=.298,stopOffset=.054,turnOffset=.145;
function bake(kind) {
  const coupe=kind==='coupe', wagon=kind==='wagon';
  const truck = kind === 'truck', van = kind === 'van'||kind==='cargo',sport=kind==='cross';
  const w = truck ? 1.14 : van ? 1 : coupe ? .962 : .93;
  const rear = truck ? 3.9 : van ? 2.2 : coupe ? 2.08 : 2;
  const r=truck?.44:van?.366:sport?.365:.34;
  const axles=truck?[-3,1.68,2.86]:van?[-1.42,1.43]:[-1.29,1.25];
  const black = 0x141921, steel = 0xa2abb3, glass = 0x263949;
  const batches = new Map();
  function add(g, color, x=0, y=0, z=0, lit=false, farFaces) {
    const key = typeof lit==='string' ? lit : lit ? 'lights' :
      color===null ? 'paint' : color===glass ? 'glass' : 'trim';
    if (!batches.has(key)) batches.set(key, {p:[], n:[], c:[], indices:[]});
    const b = batches.get(key), offset = b.p.length / 3;
    const tint = new THREE.Color(color ?? 0xffffff);
    g.translate(x,y,z);
    b.p.push(...g.attributes.position.array);
    b.n.push(...g.attributes.normal.array);
    for (let i=0; i<g.attributes.position.count; i++) b.c.push(tint.r,tint.g,tint.b);
    for (const i of g.index.array) b.indices.push(i+offset);
    // Keep silhouettes and full-size lights. Tiny handles, grille slats
    // and plate lettering are subpixel once the car is well ahead.
    if(!coupe&&(key==='paint'||key==='trim')){
      b.far??=[];
      const p=g.parameters;
      if(p?.width && Math.max(p.width,p.height,p.depth)<.20)return;
      if(g.type==='TorusGeometry'||g.type==='CylinderGeometry')return;
      for(const i of farFaces??g.index.array)b.far.push(i+offset);
    }
  }
  const box = (c,x,y,z,a,b,d,lit=false) => add(new THREE.BoxGeometry(a,b,d),c,x,y,z,lit);
  // Horizontal sections: elevation, half-width, nose, tail, corner radius.
  function shell(color, rows,arches=false) {
    const points=[], faces=[];
    for (const [y,width,front,back,corner] of rows) {
      for (let q=0;q<4;q++){
        for(let j=0;j<=4;j++){
          const a=(q+j/4)*Math.PI/2;
          points.push((q===0||q===3 ? 1:-1)*(width-corner)+corner*Math.cos(a), y,
            (q<2 ? back-corner : front+corner)+corner*Math.sin(a));
        }
        if(!arches||q%2===0)continue;
        // A longitudinal grid lets each sill turn in behind both wheels.
        const side=q===1?-1:1;
        for(let i=1;i<48;i++){
          const t=side<0?1-i/48:i/48;
          const z=front+corner+(back-front-2*corner)*t;
          const dz=Math.min(...axles.map(a=>Math.abs(z-a)));
          const dist=Math.hypot(dz,Math.max(0,y-r));
          const recess=Math.min(1,Math.max(0,(r+.079-dist)/.082));
          points.push(side*(width-.092*recess),y,z);
        }
      }
    }
    const stride=points.length/(3*rows.length),last=(rows.length-1)*stride;
    for(let k=0;k<last;k++) {
      const next=k%stride===stride-1?k-stride+1:k+1;
      faces.push(k,k+stride,next,next,k+stride,next+stride);
    }
    for(let i=1;i<stride-1;i++)faces.push(0,i,i+1,last,last+i+1,last+i);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    g.setIndex(faces);
    g.computeVertexNormals();
    let far;
    if(arches&&!coupe){
      // The dense arch grid only changes the side profile at wheel level.
      // Keep every corner and use the exact same normals at both distances.
      const ring=[];
      for(let q=0;q<4;q++){
        const start=q*5+(q>=2?47:0);
        for(let j=0;j<5;j++)ring.push(start+j);
        if(q%2)for(let j=6;j<48;j+=6)ring.push(start+4+j);
      }
      far=[];
      for(let base=0;base<last;base+=stride){
        for(let j=0;j<ring.length;j++){
          const a=base+ring[j],b=base+ring[(j+1)%ring.length];
          far.push(a,a+stride,b,b,a+stride,b+stride);
        }
      }
      for(let j=1;j<ring.length-1;j++){
        far.push(0,ring[j],ring[j+1],last,last+ring[j+1],last+ring[j]);
      }
    }
    add(g,color,0,0,0,false,far);
  }
  if(coupe){
    // Flared haunches, inset fastback glass, a swept roof and a two-post wing.
    if(photo.body)add(photo.body.clone(),null);
    else shell(null,[[.20,.83,-1.99,1.94,.18],[.32,.93,-2.08,2.06,.22],
      [.48,.966,-2.08,2.08,.22],[.607,.966,-2.066,2.08,.22],[.685,.962,-2.053,2.08,.22],[.72,.96,-2.04,2.08,.22],
      [.85,.942,-1.84,2.07,.24],[.94,.89,-1.12,1.99,.23]],true);
    shell(glass,[[.91,.866,-1.2,1.71,.21],[1.13,.77,-.73,1.18,.27],
      [1.31,.679,-.355,.696,.22],[1.34,.66,-.28,.6,.2]]);
    shell(null,[[1.30,.697,-.37,.74,.235],[1.354,.63,-.25,.62,.22],[1.37,.54,-.16,.52,.21]]);
    box(black,0,.776,2.077,1.68,.232,.045);
    box(0x383c46,0,.902,2.062,1.61,.021,.082);
    box(0x420910,0,.666,2.099,1.5,.018,.02);
    box(black,0,.32,2.04,1.64,.226,.083);
    box(black,0,.208,2.064,1.61,.044,.124);
    box(black,0,.365,-2.076,1.52,.185,.049);
    box(black,0,.207,-2.035,1.87,.047,.184);
    shell(null,[[1.143,.919,1.716,1.939,.052],[1.176,.929,1.697,1.952,.064],
      [1.191,.909,1.743,1.913,.049]]);
    box(black,0,1.192,1.925,1.81,.019,.027);
    box(black,0,1.135,1.824,1.78,.023,.20);
    box(0xff3023,0,1.165,1.948,.78,.034,.016,'brake');
    for(let i=-2;i<=2;i++)box(black,i*.177,.224,2.041,.023,.104,.22);
    for(const s of [-1,1]){
      box(black,.65*s,1.04,1.8,.062,.22,.155);
      box(null,.91*s,1.17,1.83,.038,.115,.281);
      box(black,.926*s,.23,0,.07,.092,1.87);
      box(steel,.964*s,.809,.55,.036,.027,.164);
      for(const x of [.455,.702]){
        add(new THREE.CylinderGeometry(.102,.102,.031,28).rotateX(Math.PI/2),0x650719,s*x,.78,2.104);
        add(new THREE.TorusGeometry(.079,.017,6,24),0xff2217,s*x,.78,2.125,true);
        // Concentric optical shoulders and a backlit core in each tail lens.
        add(new THREE.RingGeometry(.074,.081,24),0xff8772,s*x,.78,2.1425,true);
        add(new THREE.RingGeometry(.098,.106,20),0x6a6770,s*x,.78,2.122);
        add(new THREE.CircleGeometry(.058,24),0xff5842,s*x,.78,2.128,'brake');
      }
      box(0x390913,.74*s,.47,2.084,.245,.054,.016);
      box(0xff351a,.74*s,.47,2.095,.197,.012,.008,true);
      box(steel,.327*s,.693,2.10,.19,.012,.014);
      for(const x of [.535,.691]){
        add(new THREE.RingGeometry(.055,.067,20),0xb9c4c6,s*x,.32,2.144);
        add(new THREE.CylinderGeometry(.07,.07,.147,20).rotateX(Math.PI/2),steel,s*x,.32,2.066);
        add(new THREE.CircleGeometry(.054,20),0x08090a,s*x,.32,2.142);
      }
    }
  } else if (truck) {
    box(black,0,.63,0,1.97,.38,7.6);
    shell(null,[[.44,.98,-3.76,-1.79,.17],[.62,1.08,-3.9,-1.76,.18],[1.45,1.08,-3.9,-1.76,.18],[2.38,1,-3.63,-1.8,.22],[2.5,.9,-3.51,-1.9,.2]]);
    shell(glass,[[1.48,1.09,-3.91,-1.95,.2],[2.22,1.03,-3.71,-1.95,.2]]);
    box(0xe2ded2,0,1.99,1.13,2.28,2.26,5.54);
    box(black,0,1.98,3.91,2.24,2.2,.04);
    for(const s of [-1,1]) {
      box(0xcaced0,s*.55,1.98,3.94,1.075,2.14,.04);
      box(0x59626b,s*.28,2,3.99,.045,2.07,.06);
      for(const y of [1.15,2,2.8]) box(steel,s*.99,y,3.99,.25,.08,.05);
      box(black,s*.36,1.36,4.03,.25,.06,.06);
      for(let i=0;i<16;i++) box(steel,s*1.145,2,-1.5+i*.35,.022,2.12,.035);
      box(0xff4422,s*1,3.05,3.98,.12,.05,.04,true);
    }
  } else {
    shell(null,[[.23,w-.12,-rear+.15,rear-.1,.22],[.35,w-.02,-rear,rear,.19],[.49,w,-rear,rear,.18],[.621,w,-rear+.017,rear,.19],[.728,w,-rear+.031,rear,.20],[.8,w,-rear+.04,rear,.21],[.91,w-.025,-rear+.17,rear-.02,.23],[sport?1.034:.98,w-.09,van?-1.94:-1.43,rear-.15,.24]],true);
    if(wagon){
      shell(glass,[[.935,.887,-1.36,1.95,.19],[1.42,.78,-.63,1.78,.18],[1.51,.74,-.45,1.68,.18]]);
      shell(null,[[1.49,.78,-.53,1.79,.16],[1.565,.716,-.38,1.7,.16]]);
      box(black,0,1.51,1.79,1.56,.056,.21);
      for(const side of [-1,1])box(steel,.602*side,1.591,.62,.04,.055,1.85);
    }else if(!sport){
      shell(glass,van ? [[.94,.94,-1.82,2.12,.17],[1.65,.88,-1.19,2.04,.19],[1.81,.84,-1.02,1.98,.2]] : [[.94,.866,-1.34,1.62,.24],[1.33,.735,-.64,.91,.27],[1.42,.69,-.41,.66,.24]]);
      shell(null,van ? [[1.77,.87,-1.1,2.03,.18],[1.87,.84,-1,1.96,.18],[1.91,.73,-.91,1.85,.2]] : [[1.39,.72,-.53,.76,.22],[1.45,.65,-.38,.6,.21],[1.47,.54,-.26,.48,.17]]);
    }
    box(black,0,.345,rear,1.57,.17,.06);
    box(black,0,.8,rear,1.56,.14,.04);
    if(van||wagon||sport)box(0xff2727,0,van?1.77:sport?1.561:1.482,van?2.08:sport?1.601:1.9,.53,.026,.027,'brake');
    else box(0xff3527,0,1.017,1.505,.46,.025,.023,'brake');
    if(!van&&!wagon)box(0xff2734,0,.83,rear+.026,1.48,sport?.047:.021,.02,true);
    box(steel,0,.731,rear+.04,.106,.042,.018);
    if(van) box(black,0,1.8,2.04,1.66,.057,.2);
    if(kind==='cargo'){
      box(black,0,1.94,-.55,.92,.035,.22);
      for(const side of [-1,1])box(0xffa620,side*.26,1.955,-.55,.34,.048,.16,true);
    }
    for(const s of [-1,1]) {
      for(const z of [-.045,.726]) box(steel,s*(w-.009),.84,z,.035,.034,.17);
      if(van||wagon){
        const z=van?2.135:1.946;
        const lamp=new THREE.BoxGeometry(.128,van?.76:.43,.102).rotateX(van?-.124:-.35);
        add(lamp,0x640814,s*(van?.79:.743),van?1.248:1.105,z);
        for(let j=0;j<(van?6:3);j++)box(0xff2a30,s*(van?.79:.743),.991+j*.108,z+.086-j*(van?.014:.039),.095,.071,.024,true);
      }else{
        box(steel,s*.58,.32,2.04,.22,.085,.05);
        box(black,s*.58,.32,2.07,.18,.059,.02);
      }
    }
  }
  finishBody({kind,add,box,shell,w,rear,axles,r,glass});
  const lampY=truck?.64:.8;
  for(const s of [-1,1]) {
    const x=s*(w-lensOffset);
    if(!coupe){
      // Keep the outer amber chamber visible even when the driver brakes.
      const stopX=x-s*stopOffset;
      box(0xff2518,stopX,lampY,rear+.078,.274,.108,.016,'brake');
      for(const dy of [-.027,.027])
        box(0xff9680,stopX,lampY+dy,rear+.088,.248,.017,.007,'brake');
      box(0x620817,x,lampY,rear+.028,.425,.153,.065);
      box(0xff7456,stopX,lampY+.058,rear+.07,.266,.009,.009,true);
      box(0x8c939a,x,lampY-.083,rear+.048,.428,.009,.016);
      if(sport){
        for(let j=-1;j<=1;j++)box(0xe42023,stopX+j*.095,lampY,rear+.066,.078,.115,.018,true);
      }else if(wagon||van){
        box(0xe62025,stopX,lampY,rear+.066,.28,.053,.019,true);
      }else{
        for(const dy of [-.036,.035])box(0xe62025,stopX,lampY+dy,rear+.066,.28,.025,.018,true);
      }
      const turnX=x+s*turnOffset;
      box(0x66341c,turnX,lampY,rear+.067,.099,.112,.02,true);
      box(0xffb323,turnX,lampY,rear+.084,.095,.105,.012,s<0?'left':'right');
    }
    if(!truck){
      box(black,s*(w-.019),.257,0,.044,.058,1.81);
      box(0xd60f21,s*(w-.15),.425,rear+.022,.174,.031,.019,true);
    }else{
      for(let j=0;j<4;j++)box(0xffb226,s*1.152,.94,-1.28+1.53*j,.023,.064,.16,true);
      box(0xe4c591,s*.59,.87,3.966,.88,.054,.032);
    }
    if(!coupe)box(0xfff2d9,x,.68,-rear+.009,.36,.087,.076,true);
    for(const z of axles){
      const hub=coupe?'hub:'+s+':'+z:'axle:'+z;
      const base=coupe?.092:truck?w-.038:w;
      const rim=truck?.59:sport?.66:coupe?.755:.69;
      // Rounded shoulders, machined lip, rotor and centre lock.
      const tyre=new THREE.LatheGeometry([
        new THREE.Vector2(r*.74,-.125),new THREE.Vector2(r*.91,-.12),
        new THREE.Vector2(r,-.091),new THREE.Vector2(r,.087),
        new THREE.Vector2(r*.954,.114),new THREE.Vector2(r*rim,.13)
      ],coupe?32:20).rotateZ(-s*Math.PI/2);
      const wheelBatch=coupe?hub:'wheels';
      add(tyre,0x121418,coupe?0:s*(base-.092),coupe?0:r,coupe?0:z,wheelBatch);
      if(!coupe){
        // A single draw for all tyres and rims beyond the detail threshold.
        for(const [radius,depth,x,color] of [[r,.24,base-.09,0x101217],[r*rim,.023,base+.042,0x72787f]]){
          const cylinder=new THREE.CylinderGeometry(radius,radius,depth,12).rotateZ(Math.PI/2);
          add(cylinder,color,s*x,r,z,'distant');
        }
      }
      for(const [radius,depth,shift,c] of [[r*rim,.032,.025,steel],[r*(rim-.067),.022,.038,black],[r*(rim-.15),.012,.046,coupe?(photo.body?0x3c4653:0x6d7987):0x545e68],[r*.179,.026,.065,truck?steel:black]]){
        const metal=new THREE.CylinderGeometry(radius,radius,depth,20).rotateZ(Math.PI/2);
        add(metal,c,s*(base+shift),coupe?0:r,coupe?0:z,wheelBatch);
      }
      const count=truck?8:van?6:sport?5:coupe?10:7;
      for(let i=0;i<count;i++){
        const angle=i*2*Math.PI/count+(coupe&&i%2?(photo.body?.43:.24):0);
        const length=r*(rim-.14);
        const spoke=new THREE.BoxGeometry(.019,truck?.053:sport?.06:coupe?.02:.036,length);
        spoke.translate(0,0,r*.141+length/2).rotateX(angle);
        add(spoke,coupe?0xd4d8db:steel,s*(base+.065),0,0,hub);
      }
      if(coupe){
        add(new THREE.CylinderGeometry(.036,.036,.012,16).rotateZ(Math.PI/2),steel,s*.176,0,0,hub);
        for(let i=0;i<5;i++){
          const a=i*Math.PI*.4;
          add(new THREE.BoxGeometry(.014,.014,.014),black,s*.178,.048*Math.cos(a),.048*Math.sin(a),hub);
        }
        // Fixed performance caliper in its own batch so color stays static while the wheel spins.
        if(photo.body){
          const lip=new THREE.TorusGeometry(.244,.006,4,36).rotateY(Math.PI/2);
          add(lip,0xe3e6ee,s*.155,0,0,hub);
          for(let j=0;j<20;j++){
            const angle=j*Math.PI/10;
            add(new THREE.CircleGeometry(.007,5).rotateY(s*Math.PI/2),black,s*.147,.173*Math.sin(angle),.173*Math.cos(angle),hub);
          }
        }
        const rearAxle=z>0;
        const cz=z+(rearAxle?-.145:.145);
        add(new THREE.BoxGeometry(.026,.125,.072),null,s*(w+(photo.body?.047:.027)),r+.055,cz,'caliper');
        box(0x20242c,s*(w+.029),r+.055,cz+(rearAxle?.022:-.022),.02,.10,.05);
      }
    }
  }
  const plateBg=kind==='cargo'||truck?0x145332:kind==='van'?0xeec932:0xf0f1eb;
  const plateFg=kind==='cargo'||truck?0xf2f4ef:kind==='van'?0x171a20:0x185c37;
  box(black,0,.57,rear+.042,.47,.185,.045);
  box(plateBg,0,.57,rear+.068,.43,.16,.012);
  // Japanese top-row prefecture/class bars and mounting bolts.
  box(plateFg,-.075,.624,rear+.078,.09,.017,.006);
  box(plateFg,.065,.624,rear+.078,.065,.017,.006);
  for(const sx of [-.155,.155])box(0x9aa3ab,sx,.624,rear+.078,.014,.014,.007);
  if(!truck)box(0xeef6ff,0,.661,rear+.062,.18,.010,.012,true);
  const numbers={coupe:'5430',sedan:'2716',wagon:'6812',cross:'8350',van:'5727',cargo:'4582',truck:'9073'};
  const segments=[119,36,93,109,46,107,123,37,127,111];
  for(let i=0;i<4;i++){
    const digit=segments[Number(numbers[kind][i])],x=(i-1.5)*.082;
    for(let j=0;j<7;j++){
      if(!(digit&(1<<j)))continue;
      const horizontal=j%3===0;
      const dx=horizontal?0:(j%3===1?-.022:.022);
      const dy=horizontal?.036-j*.036/3:j<3?.018:-.018;
      box(plateFg,x+dx,.546+dy,rear+.078,horizontal?.048:.010,horizontal?.009:.036,.006);
    }
  }
  const surfaces=[];
  for(const [key,b] of batches) {
    const g=new THREE.BufferGeometry();
    for(const [name,data] of [['position',b.p],['normal',b.n],['color',b.c]]) g.setAttribute(name,new THREE.Float32BufferAttribute(data,3));
    g.setIndex(b.indices);
    let simple=null;
    if(b.far?.length){
      simple=new THREE.BufferGeometry();
      for(const [name,attribute] of Object.entries(g.attributes))simple.setAttribute(name,attribute);
      simple.setIndex(b.far);
    }
    surfaces.push({key,g,simple});
  }
  return {surfaces,w,r,rear,lampY};
}

// Only immutable, untextured geometry is retained between races. The
// renderer can release GPU buffers on disposal and re-upload them on reuse.
const models=new Map();
function geometry(kind){
  if(!models.has(kind))models.set(kind,bake(kind));
  return models.get(kind);
}

export function prepareVehicles(){
  if(!window.requestIdleCallback||!window.cancelIdleCallback)return;
  const queue=['coupe','sedan','wagon','cross','van','cargo','truck'].filter(k=>!models.has(k));
  if(!queue.length)return;
  let task;
  const next=deadline=>{
    if(deadline.timeRemaining()>10)geometry(queue.shift());
    if(queue.length)task=window.requestIdleCallback(next);
  };
  task=window.requestIdleCallback(next);
  return ()=>window.cancelIdleCallback(task);
}

// Two textured quads share a draw call. Reuse the template geometry
// across traffic, keeping visibility and turn direction local to each car.
function lampHalo(name,material,x,y,z,width,height){
  const pair=x!==0;
  const geometry=new THREE.PlaneGeometry(width,height,pair?3:1);
  if(pair){
    const {position,uv}=geometry.attributes;
    for(let i=0;i<8;i++){
      position.setX(i,(i%4<2?-x:x)+(i%2-.5)*width);
      uv.setX(i,i%2);
    }
    // Skip the centre strip spanning the licence plate.
    geometry.setIndex([0,4,1,4,5,1,2,6,3,6,7,3]);
  }
  const halo=new THREE.Mesh(geometry,material);
  halo.position.set(0,y,z);
  halo.name=name;
  halo.visible=false;
  return halo;
}

function build(kind,env){
  const group=new THREE.Group();
  const {surfaces,w,r}=geometry(kind);
  for(const {key,g,simple} of surfaces){
    const shiny=key==='paint'||key==='glass';
    const mat=key==='lights'||key==='brake'||key==='left'||key==='right' ? new THREE.MeshBasicMaterial({vertexColors:true}) :
      kind==='coupe'&&key==='paint'&&photo.body ? new THREE.MeshPhysicalMaterial({
        vertexColors:true,envMap:env,metalness:.48,roughness:.245,clearcoat:.65,clearcoatRoughness:.16}) :
      key==='caliper' ? new THREE.MeshStandardMaterial({vertexColors:true,color:0xd8202c,roughness:.35,metalness:.35}) :
      new THREE.MeshStandardMaterial({vertexColors:true,roughness:key==='glass'?.13:shiny?.245:.56,
        metalness:shiny?.48:.12,envMap:shiny?env:null,envMapIntensity:key==='glass'?1.5:1.04});
    if(photo.body&&key.startsWith('hub:')){
      mat.metalness=.45;
      mat.roughness=.34;
      mat.envMap=env;
    }
    const mesh=new THREE.Mesh(g,mat);
    if(key.startsWith('axle:')){
      mesh.position.set(0,r,Number(key.slice(5)));
    }
    if(key.startsWith('hub:')){
      const [,side,z]=key.split(':');
      mesh.position.set(Number(side)*(w-.092),.34,Number(z));
      mesh.rotation.order='YXZ';
    }
    mesh.name=key;
    mesh.visible=!['brake','left','right'].includes(key);
    group.add(mesh);
    if(simple){
      const far=new THREE.Mesh(simple,mat);
      far.name='far-'+key;
      group.add(far);
    }
  }
  return group;
}

export class VehicleKit {
  constructor(weather=0, replay=false) {
    this.env=replay?null:reflections(weather===4||weather===2||weather===5);
    this.shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),
      new THREE.MeshBasicMaterial({map:contactShadow(),color:0x000008,opacity:.94,depthWrite:false,transparent:true}));
    this.shadow.rotation.x=-Math.PI/2;
    this.shadow.position.y=.031;
    this.templates=new Map();
    this.count={sedan:0,van:0,truck:0,coupe:0};
  }

  make(kind,id=this.count[kind]++) {
    const model=kind==='sedan'?['sedan','wagon','cross'][id%3]:
      kind==='van'&&id%2===1?'cargo':kind;
    if(!this.templates.has(model)){
      const template=build(model,this.env);
      this.templates.set(model,template);
      if(kind!=='coupe'){
        const {w,rear,lampY}=geometry(model);
        const turnX=w-lensOffset+turnOffset;
        if(!this.stopGlow){
          const map=softDiscTexture();
          const glowMaterial=(color,opacity)=>new THREE.MeshBasicMaterial({map,color,transparent:true,
            blending:THREE.AdditiveBlending,opacity,depthWrite:false,toneMapped:false});
          this.stopGlow=glowMaterial(0xff2112,.66);
          this.indicator=glowMaterial(0xff9209,.86);
        }
        template.add(
          lampHalo('stop-halo',this.stopGlow,w-lensOffset-stopOffset,lampY,rear+.102,1.06,.68),
          lampHalo('hazard-halo',this.indicator,turnX,lampY,rear+.104,.92,.78),
          lampHalo('turn-halo',this.indicator,0,lampY,rear+.104,.92,.78)
        );
      }
    }
    const group=this.templates.get(model).clone();
    group.userData.model=model;
    if(this.env){
      const shadow=this.shadow.clone();
      shadow.scale.set(3.35,kind==='truck'?10:6,1);
      group.add(shadow);
    }
    const palette={coupe:[0xffb31b],sedan:[0xb72a28,0xd9dad6,0x23528a,0x444850,0x22655c,0xb6a38e],van:[0xe4ded2,0x60707c,0x323940,0x939da1],truck:[0x254971,0xab3927,0xe2b356]};
    const axles=group.children.filter(child=>/^(axle|hub):/.test(child.name));
    if(kind==='coupe'){
      const shell=new THREE.Group();
      for(const part of [...group.children]){
        if(!part.name || axles.includes(part))continue;
        shell.add(part);
      }
      group.add(shell);
      group.shell=shell;
      const caliper=group.getObjectByName('caliper');
      if(caliper){
        caliper.material=caliper.material.clone();
        caliper.material.color.setHex(0xd8202c);
      }
      for(const hub of axles)hub.material=hub.material.clone();
      group.suspend=(roll,pitch,steer)=>{
        shell.rotation.set(pitch,0,roll);
        // Roll centre sits just above the wheel hubs.
        shell.position.set(.4*roll,0,-.4*pitch);
        for(const hub of axles)if(hub.position.z<0)hub.rotation.y=-steer;
      };
    }
    group.seekWheels=distance=>{
      for(const axle of axles)axle.rotation.x=-distance/axle.position.y;
    };
    group.rollWheels=distance=>{
      for(const axle of axles)axle.rotation.x-=distance/axle.position.y;
    };
    if(kind!=='coupe'){
      const wheelLOD=new THREE.LOD(),detail=new THREE.Group();
      const distant=new THREE.Group();
      distant.add(group.getObjectByName('distant'));
      detail.add(group.getObjectByName('wheels'),...axles);
      for(const name of ['paint','trim']){
        const far=group.getObjectByName('far-'+name);
        if(!far)continue;
        detail.add(group.getObjectByName(name));
        distant.add(far);
      }
      distant.visible=false;
      wheelLOD.addLevel(detail,0);
      wheelLOD.addLevel(distant,38,.12);
      group.add(wheelLOD);
      const stop=group.getObjectByName('brake');
      const turnX=geometry(model).w-lensOffset+turnOffset;
      const glow=group.getObjectByName('stop-halo');
      group.brake=on=>{stop.visible=glow.visible=group.braking=on};
      group.brake(false);
      const left=group.getObjectByName('left'),right=group.getObjectByName('right');
      const flare=group.getObjectByName('turn-halo'),both=group.getObjectByName('hazard-halo');
      group.signal=direction=>{
        const hazard=direction===2;
        both.visible=hazard;
        flare.visible=!!direction&&!hazard;
        flare.position.x=hazard?0:direction*turnX;
        left.visible=hazard||direction<0;
        right.visible=hazard||direction>0;
        group.turn=direction;
      };
    }
    const body=group.getObjectByName('paint');
    body.material=body.material.clone();
    this.light?.bind(body.material,'paint');
    if(this.light)this.light.bind(group.getObjectByName('glass').material,'paint');
    const farPaint=group.getObjectByName('far-paint');
    if(farPaint)farPaint.material=body.material;
    body.material.color.setHex(palette[kind][id % palette[kind].length]);
    return group;
  }
}
