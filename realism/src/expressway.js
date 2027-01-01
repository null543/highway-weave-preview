import * as THREE from 'three';

function map(width,height,paint){
  const c=document.createElement('canvas');
  c.width=width;c.height=height;
  paint(c.getContext('2d'));
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function carriage(){
  return map(1024,256,g=>{
    const steel=g.createLinearGradient(0,0,0,256);
    steel.addColorStop(0,'#677084');steel.addColorStop(.24,'#c7d7e5');
    steel.addColorStop(.78,'#8294a6');steel.addColorStop(1,'#313e5b');
    g.fillStyle=steel;g.fillRect(0,0,1024,256);
    g.fillStyle='#192338';g.fillRect(0,39,1024,110);
    g.fillStyle='#14bdce';g.fillRect(0,158,1024,17);
    g.fillStyle='#144478';g.fillRect(0,179,1024,6);
    for(let i=0;i<12;i++){
      const x=12+i*84;
      if(i%4===1){
        g.fillStyle='#55637c';g.fillRect(x-6,28,84,214);
        g.fillStyle='#8396a8';g.fillRect(x-4,31,80,209);
        g.fillStyle='#182039';g.fillRect(x+34,30,3,211);
      }
      g.fillStyle=i%3?'#ffe1ae':'#fff4d5';
      g.fillRect(x,54,69,76);
      g.fillStyle='#7c745f';g.fillRect(x+33,54,4,76);
      g.fillStyle='#383646';
      if(i%3!==0){
        g.beginPath();g.arc(x+19,99+(i%2)*8,10,0,Math.PI*2);g.fill();
        g.fillRect(x+6,108+(i%2)*8,26,22-(i%2)*8);
      }
    }
  });
}

function direction(jp,en,route){
  return map(512,192,g=>{
    g.fillStyle='#086450';g.fillRect(0,0,512,192);
    g.strokeStyle=g.fillStyle='#f2fff9';g.lineWidth=5;
    g.strokeRect(7,7,498,178);g.strokeRect(29,51,86,86);
    g.textAlign='center';g.font='bold 43px sans-serif';g.fillText(route,72,109);
    g.font='bold 61px sans-serif';g.fillText(jp,263,92,244);
    g.font='600 35px sans-serif';g.fillText(en,263,146,238);
    g.lineWidth=12;
    g.beginPath();g.moveTo(444,147);g.lineTo(444,50);
    g.moveTo(410,85);g.lineTo(444,47);g.lineTo(478,85);g.stroke();
  });
}

const routes=[['渋谷','Shibuya','3'],['銀座','Ginza','C1'],['新宿','Shinjuku','4'],['湾岸','Bayshore','B']];

function ledPanel(speed,text,accent){
  return map(256,128,g=>{
    g.fillStyle='#0c1018';g.fillRect(0,0,256,128);
    g.strokeStyle='#394354';g.lineWidth=6;g.strokeRect(3,3,250,122);
    // Speed limit ring on the left.
    g.strokeStyle='#ff3c30';g.lineWidth=7;
    g.beginPath();g.arc(54,60,34,0,Math.PI*2);g.stroke();
    g.fillStyle='#ffd56e';g.font='bold 34px sans-serif';
    g.textAlign='center';g.textBaseline='middle';
    g.fillText(speed,54,62);
    // LED matrix route line and lane arrows.
    g.fillStyle=accent;g.font='bold 24px sans-serif';
    g.fillText(text,172,42,138);
    g.fillStyle='#55ff9e';g.font='bold 26px sans-serif';
    g.fillText('↓  ↓  ↓  ↓',172,86);
  });
}

function etcBanner(){
  return map(512,96,g=>{
    g.fillStyle='#101522';g.fillRect(0,0,512,96);
    g.strokeStyle='#4e5970';g.lineWidth=4;g.strokeRect(2,2,508,92);
    const lanes=[
      {x:8,bg:'#4d2796',fg:'#f3e8ff',top:'ETC 専用',bot:'↓ OPEN',col:'#5affae'},
      {x:134,bg:'#4d2796',fg:'#f3e8ff',top:'ETC 専用',bot:'↓ OPEN',col:'#5affae'},
      {x:260,bg:'#135847',fg:'#e7fff6',top:'ETC / 一般',bot:'↓ 通過可',col:'#a6ffdb'},
      {x:386,bg:'#135847',fg:'#e7fff6',top:'ETC / 一般',bot:'↓ 通過可',col:'#a6ffdb'}
    ];
    for(const l of lanes){
      g.fillStyle=l.bg;g.fillRect(l.x,10,118,76);
      g.strokeStyle='#ffffff66';g.lineWidth=2;g.strokeRect(l.x,10,118,76);
      g.textAlign='center';g.textBaseline='middle';
      g.fillStyle=l.fg;g.font='bold 20px sans-serif';
      g.fillText(l.top,l.x+59,34,108);
      g.fillStyle=l.col;g.font='bold 18px sans-serif';
      g.fillText(l.bot,l.x+59,66,108);
    }
  });
}

// Each crossing has a stable world coordinate. All poses are functions of
// scroll and race time so rewinding never advances a second simulation.
export function expressway(root){
  const structure=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),204);
  const windows=new THREE.InstancedMesh(new THREE.PlaneGeometry(13,2.85),
    new THREE.MeshBasicMaterial({map:carriage()}),12);
  for(const mesh of [structure,windows]){
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(mesh);
  }
  structure.name='viaducts';windows.name='trains';
  const signs=routes.map(labels=>{
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.5,2.06),new THREE.MeshBasicMaterial({map:direction(...labels)}));
    root.add(sign);
    return sign;
  });
  const ledBoards=[
    new THREE.Mesh(new THREE.PlaneGeometry(3.1,1.15),new THREE.MeshBasicMaterial({map:ledPanel('60','C1 速度注意','#ffba4a')})),
    new THREE.Mesh(new THREE.PlaneGeometry(3.1,1.15),new THREE.MeshBasicMaterial({map:ledPanel('80','湾岸 順調','#66f2ff')}))
  ];
  for(const b of ledBoards){b.visible=false;root.add(b);}
  const etcSign=new THREE.Mesh(new THREE.PlaneGeometry(9.8,1.55),new THREE.MeshBasicMaterial({map:etcBanner()}));
  etcSign.visible=false;root.add(etcSign);
  const canvas=map(16,128,g=>{
    const shade=g.createLinearGradient(0,0,0,128);
    for(const [t,col] of [[0,'#00000000'],[.32,'#00000088'],[.68,'#00000088'],[1,'#00000000']])shade.addColorStop(t,col);
    g.fillStyle=shade;g.fillRect(0,0,16,128);
  });
  const shadows=new THREE.InstancedMesh(new THREE.PlaneGeometry(11,14).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({map:canvas,transparent:true,depthWrite:false}),2);
  shadows.frustumCulled=false;root.add(shadows);
  const pose=new THREE.Object3D(),color=new THREE.Color();
  let x,z,cos,sin,count;
  function place(dx,y,dz,w,h,l){
    pose.position.set(x+dx*cos+dz*sin,y,z-dx*sin+dz*cos);
    pose.scale.set(w,h,l);
    pose.updateMatrix();
  }
  function box(dx,y,dz,w,h,l,tint){
    place(dx,y,dz,w,h,l);
    structure.setMatrixAt(count,pose.matrix);
    structure.setColorAt(count++,color.setHex(tint));
  }
  function origin(road,d){
    x=road.xAt(d);z=-d;
    pose.rotation.y=-Math.atan(road.slopeAt(d));
    cos=Math.cos(pose.rotation.y);sin=Math.sin(pose.rotation.y);
  }
  return (road,weather,time)=>{
    count=windows.count=shadows.count=0;
    road.cover=0;
    for(const sign of signs)sign.visible=false;
    for(const b of ledBoards)b.visible=false;
    etcSign.visible=false;
    const first=Math.max(0,Math.floor((road.scroll-168)/336));
    for(let i=first;i<=first+2;i++){
      const d=168+i*336-road.scroll;
      if(d>420||d< -32)continue;
      origin(road,d);
      road.cover=Math.max(road.cover,Math.exp(-.018*d*d));
      place(0,.026,0,1,1,1);
      shadows.setMatrixAt(shadows.count++,pose.matrix);
      box(0,8.35,0,96,1.42,6.6,0x293049);
      box(0,9.12,0,96,.18,6.8,0x8597ae);
      box(0,7.77,3.34,96,.13,.11,i%2?0xffaa62:0x79deff);
      for(const side of [-1,1]){
        box(side*9.3,3.9,0,1.52,7.8,4,0x343b52);
        box(side*9.3,7,0,4.6,1.32,5.1,0x293047);
        box(side*8.51,3.6,2.03,.14,6.6,.12,0xffbb75);
        box(side*3,7.59,0,3.5,.09,1,0xffe6ba);
      }
      // A bidirectional commuter service at 72 km/h.
      const centre=(((time*20+i*53+43)%192)-96)*(i%2?-1:1);
      for(let j=0;j<6;j++){
        const dx=centre+(j-2.5)*13.28;
        if(Math.abs(dx)>53)continue;
        box(dx,10.82,0,13,2.86,2.7,0x43526c);
        box(dx,12.35,0,9.6,.29,2.15,0x7d8ca6);
        box(dx,9.3,0,11.8,.34,2,0x161a28);
        place(dx,10.82,1.37,1,1,1);
        windows.setMatrixAt(windows.count++,pose.matrix);
      }
    }
    const start=Math.max(0,Math.floor((road.scroll-78)/336));
    for(let i=start;i<=start+2;i++){
      const d=78+336*i-road.scroll;
      if(d>420||d< -28)continue;
      origin(road,d);
      for(const side of [-1,1]){
        box(side*5.84,3.69,0,.24,7.38,.29,0x455068);
        box(side*5.84,7.42,.24,1.2,.09,.08,side<0?0xffb547:0x60e4ff);
      }
      box(0,7.25,0,12.05,.34,.41,0x667995);
      const sign=signs[i%signs.length];
      place(i%2?-1.35:1.35,6.56,.26,1,1,1);
      sign.position.copy(pose.position);sign.rotation.copy(pose.rotation);
      sign.visible=true;
      const led=ledBoards[i%ledBoards.length];
      if(!led.visible){
        place(i%2?3.25:-3.25,6.56,.26,1,1,1);
        led.position.copy(pose.position);led.rotation.copy(pose.rotation);
        led.visible=true;
      }
    }
    // Iconic Shutoko ETC Toll Gate Arch placed deterministically once per 1008m loop.
    const etcFirst=Math.max(0,Math.floor((road.scroll-906)/1008));
    for(let i=etcFirst;i<=etcFirst+1;i++){
      const d=906+i*1008-road.scroll;
      if(d>420||d< -28)continue;
      origin(road,d);
      for(const side of [-1,1]){
        box(side*5.95,3.55,0,.42,7.1,.68,0x3c455c);
        box(side*5.35,1.2,.4,.16,2.2,.14,0xffb547);
      }
      box(0,6.95,0,12.6,1.65,2.6,0x252c3f);
      box(0,7.82,1.32,12.6,.12,.09,0x8d52ff);
      box(0,6.10,0,11.4,.08,.45,0xddf2ff);
      if(!etcSign.visible){
        place(0,6.95,1.33,1,1,1);
        etcSign.position.copy(pose.position);etcSign.rotation.copy(pose.rotation);
        etcSign.visible=true;
      }
    }
    windows.material.color.setScalar(1-.27*weather.night);
    shadows.material.opacity=.85-.4*weather.night;
    structure.count=count;
    for(const mesh of [structure,windows,shadows])mesh.instanceMatrix.needsUpdate=true;
    structure.instanceColor.needsUpdate=true;
  };
}
