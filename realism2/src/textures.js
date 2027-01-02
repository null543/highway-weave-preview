// Canvas-painted textures. Everything is drawn in code — there are no image
// files to load — and each factory returns a fresh texture so a scene's
// teardown can dispose it without touching another scene's copy.

import * as THREE from 'three';

/// A white disc fading to nothing at its edge. Tint it for shadows, light
/// pools, headlights — anything that needs a soft round falloff.
export function softDiscTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

// A seamless multi-scale aggregate. Cache pixels, but let each scene own
// its GPU texture. The route and traffic random streams are independent.
// R = band-limited aggregate tooth, G = heterogeneous patch/roughness variation,
// B = smooth puddle/drainage basin, A = subtle tar-sealed crack/repair variation.
let asphalt;
export function asphaltTexture(){
  const n=512;
  if(!asphalt){
    let seed=4721;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    asphalt=new Uint8Array(n*n*4);
    const field=new Float32Array(n*n).map(rand);
    function noise(x,y,period){
      const ix=Math.floor(x)%period,iy=Math.floor(y)%period;
      const a=x-Math.floor(x),b=y-Math.floor(y);
      const ax=a*a*(3-2*a),by=b*b*(3-2*b);
      const px=(ix+period)%period,py=(iy+period)%period;
      const row=n*py,next=n*((py+1)%period),k=(px+1)%period;
      return (1-by)*(field[row+px]*(1-ax)+field[row+k]*ax)+by*(field[next+px]*(1-ax)+field[next+k]*ax);
    }
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const index=(j*n+i)*4;
      // Band-limited multi-scale mineral grain reduces high-speed moire shimmer.
      const micro=noise(i/1.5,j/1.5,341);
      const stone=noise(i/2.5,j/2.5,204);
      const grit=rand();
      const coarse=noise(i/8,j/8,64);
      const patch=noise(i/24,j/12,21);
      const streak=noise(i/4,j/36,128);
      const water=noise(i/48,j/48,10);
      const basin=noise(i/16,j/16,32);
      // Tar-sealed longitudinal/meandering repair crack mask (mostly 1.0, drops on seams).
      const warp=noise(i/20,j/20,25)-.5;
      const crackWave=Math.abs(noise((i+warp*18)/14,(j+warp*10)/14,36)-.5);
      const crack=crackWave<.022?0.52+0.48*(crackWave/.022):1.0;
      const repair=patch>.72?.82:1.0;
      asphalt[index]=Math.round(255*(.34*grit+.38*micro+.28*stone));
      asphalt[index+1]=Math.round(255*(.38*coarse+.30*streak+.20*patch+.12*stone));
      asphalt[index+2]=Math.round(255*(.58*water+.26*basin+.16*coarse));
      asphalt[index+3]=Math.round(255*Math.min(1,crack*repair));
    }
  }
  const map=new THREE.DataTexture(asphalt,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

/// A soft bank of cloud, white on transparent, tinted by the weather.
export function cloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  for (let i = 0; i < 18; i++) {
    const x = 46 + Math.random() * 164;
    const y = 48 + Math.random() * 44;
    const r = 22 + Math.random() * 34;
    const grad = g.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/// The instrument cluster: two lit dials with needles, glazing in the dark.
export function instrumentTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const g = canvas.getContext('2d');

  g.fillStyle = '#05070c';
  g.fillRect(0, 0, 256, 96);

  const dial = (cx, cy, r, accent, needle) => {
    g.strokeStyle = 'rgba(120, 170, 255, 0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = accent;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, r - 6, Math.PI * 0.75, Math.PI * 1.85);
    g.stroke();

    g.strokeStyle = 'rgba(200, 225, 255, 0.8)';
    g.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (Math.PI * 1.1 * i) / 10;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.beginPath();
      g.moveTo(cx + c * (r - 8), cy + s * (r - 8));
      g.lineTo(cx + c * (r - 13), cy + s * (r - 13));
      g.stroke();
    }

    const na = Math.PI * 0.75 + Math.PI * 1.1 * needle;
    g.strokeStyle = '#ff5a78';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(na) * (r - 15), cy + Math.sin(na) * (r - 15));
    g.stroke();

    g.fillStyle = '#0b0e16';
    g.beginPath();
    g.arc(cx, cy, 5, 0, Math.PI * 2);
    g.fill();
  };

  dial(72, 56, 40, '#49e0ff', 0.62);
  dial(186, 56, 40, '#ff9a3c', 0.38);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}


/// Glowing chevrons painted on the tarmac: a boost strip, seen from above.
export function boostPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');

  // Chevrons whose point faces up the texture: forwards, away from the car.
  for (let i = 0; i < 3; i++) {
    const y = 30 + i * 76;
    g.strokeStyle = 'rgba(255, 190, 60, 0.32)';
    g.lineWidth = 26;
    g.beginPath();
    g.moveTo(12, y + 50);
    g.lineTo(64, y);
    g.lineTo(116, y + 50);
    g.stroke();

    g.strokeStyle = 'rgba(130, 240, 255, 0.95)';
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(14, y + 48);
    g.lineTo(64, y);
    g.lineTo(114, y + 48);
    g.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Cut-out street trees. Baking branches and leaf clusters avoids hundreds
// of small transparent meshes and avoids blending-order errors at night.
export function canopy(){
  const c=document.createElement('canvas');
  c.width=c.height=256;
  const g=c.getContext('2d');
  let s=43;
  const rand=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<42;i++){
    const a=rand()*6.283,r=Math.sqrt(rand());
    const x=128+93*Math.cos(a)*r,y=106+83*Math.sin(a)*r;
    g.strokeStyle='#352e28';g.lineWidth=2;
    g.beginPath();g.moveTo(128,255);
    g.quadraticCurveTo(128,145,x,y);g.stroke();
    for(let j=0;j<68;j++){
      const b=rand()*6.283,d=rand()*29;
      g.fillStyle=['#294033','#304c39','#40604b','#53704f'][j%4];
      g.fillRect(x+Math.cos(b)*d,y+Math.sin(b)*d,3+rand()*6,3+rand()*6);
    }
  }
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

export function barrier(){
  // 256×1024 seamless texture covering 4 precast concrete Jersey barrier slabs
  // (4 × 4.5 m = 18 m longitudinal repeat along Y). X=0 is base, X=256 is top.
  const c=document.createElement('canvas');
  c.width=256;c.height=1024;
  const g=c.getContext('2d');
  const shade=g.createLinearGradient(0,0,256,0);
  // Base splash grime -> Jersey toe bevel -> weathered concrete -> top coping reveal.
  for(const [x,color] of [
    [0,'#1f2024'],[.11,'#32343a'],[.22,'#50545d'],[.30,'#8d939c'],
    [.36,'#747983'],[.62,'#9aa0a9'],[.83,'#aeb4bc'],[.87,'#555963'],
    [.92,'#9ea5af'],[.96,'#c5cbd4'],[1,'#6d727e']
  ])shade.addColorStop(x,color);
  g.fillStyle=shade;g.fillRect(0,0,256,1024);

  let seed=5;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

  // Four distinct precast slab pour variations + chamfered anti-aliased expansion joints.
  for(let slab=0;slab<4;slab++){
    const sy=slab*256;
    const tone=[0,-9,7,-5][slab];
    g.fillStyle=tone>=0?`rgba(220,224,232,${tone/255})`:`rgba(20,22,28,${-tone/255})`;
    g.fillRect(0,sy,256,256);

    // Subtle rain runoff streaks from top coping down the concrete face.
    for(let i=0;i<16;i++){
      const yy=sy+8+random()*240;
      const len=45+random()*175;
      const thick=3+random()*9;
      g.fillStyle=`rgba(18,18,22,${.05+random()*.08})`;
      g.fillRect(256-len,yy,len,thick);
    }

    // Formwork tie-rod plugs at real scale (~2.5 cm recess).
    for(const ty of [sy+52,sy+204])for(const tx of [104,194]){
      g.fillStyle='rgba(26,28,34,.55)';
      g.beginPath();g.arc(tx,ty,4.2,0,Math.PI*2);g.fill();
      g.fillStyle='rgba(168,174,182,.35)';
      g.beginPath();g.arc(tx+1,ty+1,2.2,0,Math.PI*2);g.fill();
    }

    // Faint bumper-height tire/rub scuffs.
    for(let i=0;i<4;i++){
      g.fillStyle='rgba(18,16,16,.09)';
      g.fillRect(92+random()*48,sy+random()*220,8+random()*14,22+random()*56);
    }

    // Soft anti-aliased expansion joint (real ~2.5 cm chamfer) + base drainage notch.
    const jg=g.createLinearGradient(0,sy-5,0,sy+6);
    jg.addColorStop(0,'rgba(22,24,28,0)');
    jg.addColorStop(.5,'rgba(18,20,26,.68)');
    jg.addColorStop(1,'rgba(22,24,28,0)');
    g.fillStyle=jg;g.fillRect(0,sy-5,256,11);
    g.fillStyle='rgba(14,15,18,.78)';g.fillRect(0,sy+122,16,18);
    // Steel splice-plate bolts near top coping joint.
    for(const by of [sy+12,sy+242])for(const bx of [222,238]){
      g.fillStyle='#242830';g.fillRect(bx-1,by-1,6,6);
      g.fillStyle='#b4bcc6';g.fillRect(bx,by,4,4);
    }
  }

  // Mottled road-spray grime & wet residue at base contact with asphalt.
  for(let i=0;i<2200;i++){
    const gx=random()*66;
    const alpha=(1-gx/66)*(.08+random()*.22);
    g.fillStyle=`rgba(14,13,11,${alpha.toFixed(3)})`;
    g.fillRect(gx,random()*1024,4+random()*12,2+random()*6);
  }
  // Fine weathered concrete pitting across full height.
  g.fillStyle='rgba(16,14,12,.09)';
  for(let i=0;i<4200;i++)g.fillRect(random()*256,random()*1024,1+random()*4,1+random()*3);

  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapT=THREE.RepeatWrapping;
  texture.anisotropy=4;
  return texture;
}

export function contactShadow(){
  const n=96,data=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=Math.abs((i+.5)/n-.5),y=Math.abs((j+.5)/n-.5);
    const distance=Math.hypot(Math.max(0,x-.204),Math.max(0,y-.255));
    const tyre=Math.hypot(x-.26,y-.225);
    const v=Math.max(Math.exp(-76*distance*distance),Math.exp(-240*tyre*tyre));
    data.set([255,255,255,Math.round(v*255)],(i+j*n)*4);
  }
  const map=new THREE.DataTexture(data,n,n);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Integrate a downward widening light cone through a slice of mist once.
// Red holds the lamp core, green holds scattering, modulated by rainfall.
let beamPixels;
export function lampVolume(){
  const w=128,h=192;
  if(!beamPixels){
    beamPixels=new Uint8Array(w*h*4);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const u=(i+.5)/w,v=(j+.5)/h;
      const x=(u-.5)*7.2,down=6.9-v*8.8;
      const r2=x*x+down*down;
      // Smooth edge fade prevents rectangular quad clipping in thick rain haze.
      const edge=Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
      const edgeMask=Math.min(1,edge*edge*2.4);
      const core=(.78*Math.exp(-r2*2.2)+.62*Math.exp(-r2*14))*edgeMask;
      let scatter=0;
      if(down>0){
        const width=.32+down*.46;
        for(let k=0;k<16;k++){
          const z=(k+.5)*.22;
          const radius2=x*x+z*z;
          scatter+=.42*Math.exp(-2.6*radius2/(width*width))/(1.2+r2+z*z);
        }
        scatter*=Math.min(1,down*3.8,6.7-down)*edgeMask;
      }
      const p=4*(j*w+i);
      beamPixels[p]=255*Math.min(1,core);
      beamPixels[p+1]=255*Math.min(1,scatter);
      beamPixels[p+3]=255;
    }
  }
  const map=new THREE.DataTexture(beamPixels,w,h);
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}
