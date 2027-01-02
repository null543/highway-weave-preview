import {photo} from './photo.js';
import {stitchedTrim,instrumentSpill} from './trim.js';
import {driver} from './driver.js';
import {batchCabin} from './cabinBatch.js';
import {Windscreen} from './windscreen.js';
import {Powertrain} from './powertrain.js';
import {Ride} from './ride.js';
import {cabinAccent,profile} from './profile.js';
// One bundle for everything that surrounds the driver: the lights, the weather,
// the sky, the road, the cabin and the camera that sits inside it. Both scenes
// drive the same cockpit; the menu just cruises it slowly with the weather
// pinned, and the run turns the weather loose.

import * as THREE from 'three';
import { Weather } from './weather.js';
import { Sky } from './sky.js';
import { Highway } from './highway.js';
import { createInterior } from './interior.js';


export class Cockpit {
  constructor(root, { weatherIndex = 0, holdWeather = true, seed } = {}) {
    this.root = root;
    this.ride=new Ride();
    this.tubeLight=new THREE.Color(0xc3deff);
    this.power=new Powertrain();

    this.ambient = new THREE.AmbientLight(0xffffff, 1.1);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2);
    root.add(this.ambient);
    root.add(this.sunLight);

    root.background = new THREE.Color(0x000000);
    root.fog = new THREE.Fog(0xffffff, 40, 300);

    const random=seed===undefined?Math.random:()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    this.weather = new Weather(weatherIndex, holdWeather,random);
    this.sky = new Sky(root);
    this.highway = new Highway(root,random);

    this.interior = createInterior();
    this.cabin = this.interior.group;
    root.add(this.cabin);

    this.highway.light.bind(this.interior.hood.material[0],'paint');

    this.shake = 0;
    this.dip = 0;
    this.dipV = 0;
    this.time = 0;
    this.wiperPhase = 0;
    this.wipersOn = false;
    this.headLean = 0;

    this.fovBase = 60;
    this.fov = 60;
    this.eye = new THREE.Vector3();
    this.look = new THREE.Vector3();
  }

  resize(camera, width, height) {
    const aspect = width / height;
    // A tall phone screen gets a wider eye: through a windscreen you have to
    // see the whole road from quite a way out, and the lane beside you at that.
    const narrow = THREE.MathUtils.clamp((1.05 - aspect) / 0.6, 0, 1);
    this.portrait=narrow;
    this.wide=THREE.MathUtils.smoothstep(aspect,.82,1.58);
    this.fovBase = 56 + narrow * 34 + this.wide*(photo.dash?5:10);
    this.fov = this.fovBase;
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }

  /// A crash: the view lunges, drops, and shakes it off.
  hit(power) {
    this.shake = Math.max(this.shake, power);
    this.dipV = -power * 3.4;
  }

  /// A blow that only rattles the view: a boost kicking in, a car clattered
  /// aside. No drop, so the driver keeps their eyes on the road.
  jolt(power) {
    this.shake = Math.max(this.shake, power);
  }

  /// `xRel` is the car's sideways offset from the centre of the road,
  /// `lean` is -1..1 of how hard it is steering, `speedRatio` is 0..1.
  update(dt, speed, camera, xRel, lean, speedRatio = 0, boost = 0, roadPosition) {
    this.time += dt;

    this.weather.update(dt);
    this.weather.apply(this.root, this.ambient, this.sunLight);
    this.highway.clock=this.time;
    if(roadPosition===undefined)this.highway.update(dt,speed,this.weather);
    else this.highway.update(1,roadPosition-this.highway.scroll,this.weather);
    if(photo.night){
      const weather=this.weather.current;
      const haze=weather.night*weather.rain;
      this.root.fog.near*=1-.62*haze;
      this.root.fog.far*=1-.28*haze;
      this.root.fog.color.lerp(this.tubeLight,.095*haze);
    }
    this.tunnelLight();

    // The car sits on the centreline of the road and follows its bend.
    const cx = this.highway.xAt(0) + xRel;
    this.cabin.position.set(cx, 0, 0);
    this.glance=(this.glance||0)+(lean*.038-(this.glance||0))*-Math.expm1(-11*dt);
    this.cabin.rotation.y = -Math.atan(this.highway.slopeAt(0))-this.glance;
    const ride=this.ride;
    ride.update(dt,lean*8,speed,this.highway);
    this.cabin.rotation.z=ride.roll*.48;
    this.cabin.rotation.x=ride.pitch*.42;

    const wheel=this.interior.wheel.rotation;
    wheel.z+=(-lean*.62-ride.steer*10-wheel.z)*-Math.expm1(-20*dt);
    this.power.update(dt,speed*3.6,boost);
    // Refresh the shared lamp phase before the cabin evaluates its glints.
    this.highway.light.update(this.highway,this.weather.current,xRel,this.glance);
    if(this.cabin.visible){
      if(!this.driveDisplay)this.driveDisplay=fitSportCabin(this.interior,this.highway);
      this.driveDisplay(dt,speed*3.6,this.time,this.power,boost,!!this.blindLeft,this.portrait);
    }

    const rain = this.weather.current.rain*(1-this.highway.tunnel);
    if (rain > 0.12) {
      this.wipersOn = true;
      this.wiperPhase += dt * 1.5;
    } else {
      if(this.wipersOn){
        const parked=Math.ceil(this.wiperPhase);
        this.wiperPhase=Math.min(parked,this.wiperPhase+dt*1.5);
        this.wipersOn=this.wiperPhase<parked;
      }
    }
    const sweep=(.5-.5*Math.cos(this.wiperPhase*Math.PI*2))*1.365+.035;
    this.interior.wiperL.rotation.z = sweep;
    this.interior.wiperR.rotation.z = sweep;
    if(this.cabin.visible&&(rain>.03||this.glass)){
      this.glass??=new Windscreen(this.interior);
      this.glass.update(dt,rain,speed,sweep,this.highway.wash?.color,Math.min(1,this.highway.wash.intensity/63));
    }else if(this.glass){
      this.glass.drops.length=0;
      this.glass.previous=sweep;
    }


    if(this.cabin.visible){
      this.sky.rain.position.z=0;
      this.frameCamera(dt,camera,lean,speedRatio+boost*.95);
    }else{
      this.shake=0;
      this.dip=this.dipV=0;
    }
    this.sky.update(dt,speed,this.weather,camera,this.highway.tunnel);
  }

  tunnelLight(){
    const t=this.highway.tunnel;
    this.ambient.color.lerp(this.tubeLight,t);
    this.ambient.intensity+=(.79-this.ambient.intensity)*t;
    this.sunLight.intensity*=1-.94*t;
  }

  frameCamera(dt, camera, lean, speedRatio) {
    const headTarget=lean*.052-this.ride.load*.00135;
    this.headLean+=(headTarget-this.headLean)*-Math.expm1(-dt*8);

    if (this.dip !== 0 || this.dipV !== 0) {
      this.dipV += 26 * dt;
      this.dip += this.dipV * dt;
      if (this.dip > 0) {
        this.dip = 0;
        this.dipV = 0;
      }
    }

    let shakeX = 0;
    let shakeY = 0;
    let shakeRoll = 0;
    if (this.shake > 0.002) {
      shakeX = (Math.random() - 0.5) * this.shake;
      shakeY = (Math.random() - 0.5) * this.shake * 0.7;
      shakeRoll = (Math.random() - 0.5) * this.shake * 0.12;
      this.shake *= Math.exp(-dt * 5);
    }

    this.cabin.updateMatrixWorld();
    this.interior.updateSpill?.();

    this.eye.set(
      this.interior.eyeX + this.headLean,
      this.interior.eyeY + this.dip + shakeY +(photo.dash?.076:.065)*(this.wide||0),
      this.interior.eyeZ+(photo.dash?.24:.22)*(this.wide||0)
    );
    this.eye.applyMatrix4(this.cabin.matrixWorld);
    camera.position.copy(this.eye);
    camera.position.x += shakeX;

    this.look.set(
      this.interior.eyeX + this.headLean * 1.5,
      this.interior.eyeY - 4.1 - 10.1*(this.wide||0) + this.dip,
      -70
    );
    this.look.applyMatrix4(this.cabin.matrixWorld);
    camera.lookAt(this.look);
    // A touch of roll into the turn, and a little from the crash.
    camera.rotation.z += this.ride.roll*.24 - lean*.012 + shakeRoll;

    const targetFov = this.fovBase + speedRatio * 5;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 3);
    if (Math.abs(camera.fov - this.fov) > 0.02) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }
}


// Dashboard instruments are physical surfaces in the cabin, not HUD overlays.
function fitSportCabin(interior, highway) {
  const {group,wheel,padding}=interior;

  const metal = new THREE.MeshStandardMaterial({color:0xc6cbd2, metalness:.38, roughness:.24});
  const black = new THREE.MeshBasicMaterial({color:0x080c12});
  const selected=profile().cabin;
  const ambientHex=cabinAccent(selected);
  const ambientBase = new THREE.Color(ambientHex);
  const metalBase = new THREE.Color(0x211d19);
  const shiftTone = new THREE.Color(0xff4a2b);
  const boostTone = new THREE.Color(0x88f4ff);
  const light = new THREE.MeshBasicMaterial({color:ambientBase.clone()});
  function put(parent, geo, mat, x,y,z) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function frame(parent,w,h,r,t,x,y,z,mat) {
    const outline = (p, a, b, radius) => {
      p.moveTo(-a+radius,-b); p.lineTo(a-radius,-b);
      p.quadraticCurveTo(a,-b,a,-b+radius); p.lineTo(a,b-radius);
      p.quadraticCurveTo(a,b,a-radius,b); p.lineTo(-a+radius,b);
      p.quadraticCurveTo(-a,b,-a,b-radius); p.lineTo(-a,-b+radius);
      p.quadraticCurveTo(-a,-b,-a+radius,-b);
    };
    const shape = new THREE.Shape();
    outline(shape,w/2,h/2,r);
    const hole = new THREE.Path();
    outline(hole,w/2-t,h/2-t,Math.max(.002,r-t));
    shape.holes.push(hole);
    return put(parent,new THREE.ExtrudeGeometry(shape,{depth:.004,bevelSize:.0011,bevelThickness:.0011,bevelSegments:2,curveSegments:5}),mat,x,y,z);
  }
  const box = (w,h,d) => new THREE.BoxGeometry(w,h,d);
  const panel = new THREE.Group();
  group.add(panel);
  panel.position.set(-.3,.991,-.385);
  panel.rotation.x = -.34;
  put(panel,box(.79,.159,.022),black,.19,0,0);
  put(panel,box(.79,.003,.003),metal,.19,-.079,.012);
  if(!photo.dash)put(group,box(1.55,.002,.003),light,0,.938,-.313);
  const ring = new THREE.TorusGeometry(.043,.004,10,44);
  const inner = new THREE.TorusGeometry(.036,.0016,6,40);
  const disk = new THREE.CircleGeometry(.043,40);
  const vanes = new THREE.InstancedMesh(box(.058,.002,.006),metal,24);
  const pose = new THREE.Object3D();
  let index=0;
  for(const x of [-.565,-.017,.094,.205]) {
    put(group,ring,metal,x,.879,-.305);
    put(group,inner,light,x,.879,-.303);
    put(group,disk,black,x,.879,-.309);
    put(group,new THREE.CircleGeometry(.011,20),metal,x,.879,-.295);
    for(let i=0;i<6;i++) {
      pose.position.set(x,.879,-.301);
      pose.rotation.z=i*Math.PI/6;
      pose.updateMatrix();
      vanes.setMatrixAt(index++,pose.matrix);
    }
  }
  group.add(vanes);
  const paddles=[];
  for(const side of [-1,1]) {
    const paddle=new THREE.Group();
    wheel.add(paddle);
    paddle.position.set(side*.119,.009,-.039);
    put(paddle,box(.036,.104,.009),metal,0,.024,0);
    put(paddle,box(.018,.003,.002),black,0,.062,.005);
    if(side>0) put(paddle,box(.003,.018,.002),black,0,.062,.005);
    paddles.push(paddle);
  }
  // Inlaid metal chevrons on the hub.
  put(wheel,new THREE.CircleGeometry(.029,48),black,0,0,.041);
  put(wheel,new THREE.TorusGeometry(.028,.002,8,48),metal,0,0,.042);
  for(const side of [-1,1]){
    put(wheel,box(.006,.032,.002),metal,.007*side,0,.043).rotation.z=-.42;
  }
  // Close the footwells and bridge the door pillars to the roof lining.
  put(group,box(1.86,.16,2.1),black,0,.38,.04);
  put(group,box(1.85,.49,.15),black,0,.65,-.71);
  for(const side of [-1,1]){
    put(group,box(.10,.30,.13),black,side*.658,1.56,-.366).rotation.x=.6;
    put(group,box(.125,.095,1.28),black,side*.735,1.595,.17);
  }
  put(group,box(1.73,.125,.18),black,0,1.59,-.41);
  // Keep the cluster above the rim and in front of the padded dash lip.
  wheel.scale.setScalar(photo.dash?.965:.86);
  wheel.position.set(-.3,.836,-.252);
  wheel.rotation.x=-.075;
  panel.name="driver-display";
  panel.position.set(-.3,1.028,-.363);
  panel.scale.setScalar(.59);
  panel.rotation.x=-.24;
  metal.emissive.setHex(0x282522);
  metal.roughness=.32;
  // A narrow specular ribbon on the rim follows the same lamp phase as the road.
  const glintMat=new THREE.MeshBasicMaterial({color:0xffe0b0,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
  const glint=new THREE.Mesh(new THREE.TorusGeometry(.1805,.0016,4,28,.46),glintMat);
  glint.position.z=.0212;
  glint.renderOrder=6;
  glint.visible=false;
  const glintFrame=new THREE.Group();
  glintFrame.add(glint);
  group.add(glintFrame);
  const rimDark=new THREE.Color(0x0b0705),rimWarm=new THREE.Color(0x4a2e16),glintWhite=new THREE.Color(0xffffff);
  for(const part of group.children) {
    if(!part.isMesh) continue;
    const {x,y,z}=part.position;
    if(x===-.3 && y>=.968 && z<-.45) part.visible=false;
    if(y===1.56 || y===1.6) part.position.y+=.11;
    if(y===.931) part.visible=false;
  }
  // Wrap-around ambient LED piping along door sills and centre console edges.
  for(const side of [-1,1]){
    put(group,box(.006,.005,1.05),light,side*.842,.962,-.1);
    put(group,box(.005,.004,.56),light,.1+side*.126,.812,-.16);
    const visor=put(group,box(.44,.02,.13),new THREE.MeshStandardMaterial({color:0x151820,roughness:.9}),side*.37,1.645,-.39);
    visor.rotation.x=.12;
  }
  // Ceramic frit fades out towards the clear part of the windscreen.
  const band=document.createElement('canvas');
  band.width=128;band.height=128;
  const inkBand=band.getContext('2d');
  const fade=inkBand.createLinearGradient(0,0,0,128);
  fade.addColorStop(0,'#060911');
  fade.addColorStop(.31,'#0d1729bd');
  fade.addColorStop(1,'#213d5a00');
  inkBand.fillStyle=fade;inkBand.fillRect(0,0,128,128);
  inkBand.fillStyle='#050910e6';
  for(let y=0;y<8;y++)for(let x=0;x<16;x++){
    inkBand.beginPath();inkBand.arc(4+x*8,13+y*7,4.1-.46*y,0,Math.PI*2);inkBand.fill();
  }
  const frit=new THREE.CanvasTexture(band);
  frit.colorSpace=THREE.SRGBColorSpace;
  frit.wrapS=THREE.RepeatWrapping;
  frit.repeat.x=10;
  put(group,new THREE.PlaneGeometry(1.48,.152),
    new THREE.MeshBasicMaterial({map:frit,transparent:true,depthWrite:false}),0,1.57,-.584).rotation.x=.58;
  // Overhead dome/SOS console tucked into the raised headliner.
  put(group,box(.16,.024,.11),new THREE.MeshStandardMaterial({color:0x14171f,roughness:.75}),0,1.645,-.35);
  const mapLight=new THREE.MeshBasicMaterial({color:0xffe2b0});
  for(const side of [-1,1])put(group,box(.018,.004,.01),mapLight,side*.045,1.632,-.365);
  // Subtle exterior left wing mirror visible outside the A-pillar, with blind-spot LED.
  const housingMat=new THREE.MeshStandardMaterial({color:0x12151c,roughness:.42,metalness:.4});
  put(group,box(.09,.024,.04),housingMat,-.846,1.06,-.685);
  put(group,box(.177,.102,.056),housingMat,-.966,1.082,-.65).rotation.y=.46;
  const wing=put(group,new THREE.PlaneGeometry(.145,.076),new THREE.MeshBasicMaterial({color:0xa2aec5}),-.958,1.08,-.609);
  wing.name='wing-mirror';
  wing.rotation.y=.46;

  wing.rotation.x=-.14;
  const bsmMat=new THREE.MeshBasicMaterial({color:0x2b1d0c});
  put(group,box(.018,.016,.004),bsmMat,-.893,1.098,-.612);
  const bsmOff=new THREE.Color(0x2b1d0c),bsmOn=new THREE.Color(0xffaa24);
  // Sequential 7-LED shift-light strip mounted across the top arc of the steering rim.
  const shiftLeds=new THREE.InstancedMesh(box(.011,.0045,.004),new THREE.MeshBasicMaterial(),7);
  shiftLeds.name='shift-lights';
  wheel.add(shiftLeds);
  const ledOff=new THREE.Color(0x141820);
  const ledColors=[0x2dff88,0x2dff88,0xffb82e,0xffb82e,0xffb82e,0xff2e38,0xff2e38].map(c=>new THREE.Color(c));
  const ledCyan=new THREE.Color(0x5aeaff);
  const ledRed=new THREE.Color(0xff2e38);
  const ledWhite=new THREE.Color(0xffffff);
  for(let i=0;i<7;i++){
    const a=-.3+.1*i;
    pose.position.set(Math.sin(a)*.181,Math.cos(a)*.181,.022);
    pose.rotation.z=-a;
    pose.updateMatrix();
    shiftLeds.setMatrixAt(i,pose.matrix);
    shiftLeds.setColorAt(i,ledOff);
  }
  shiftLeds.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const graphite=new THREE.MeshStandardMaterial({color:0x242932,emissive:0x101217,roughness:.48});
  function trim(parent,w,h,r,x,y,z,mat) {
    const shape=new THREE.Shape();
    const a=w/2,b=h/2;
    shape.moveTo(-a+r,-b); shape.lineTo(a-r,-b);
    shape.quadraticCurveTo(a,-b,a,-b+r); shape.lineTo(a,b-r);
    shape.quadraticCurveTo(a,b,a-r,b); shape.lineTo(-a+r,b);
    shape.quadraticCurveTo(-a,b,-a,b-r); shape.lineTo(-a,-b+r);
    shape.quadraticCurveTo(-a,-b,-a+r,-b);
    return put(parent,new THREE.ExtrudeGeometry(shape,{depth:.002,bevelSize:.0015,bevelThickness:.0015,bevelSegments:3,curveSegments:5}),mat,x,y,z);
  }
  panel.children[0].visible=false;
  panel.children[1].visible=false;
  trim(panel,.793,.164,.016,.19,0,.001,metal);
  trim(panel,.789,.16,.014,.19,0,.006,black);
  if(photo.dash){
    // A continuous strip follows the curved lip of the leather crash pad.
    const edge=(x,y)=>new THREE.Vector3(x,y,-.339+.087*Math.max(0,(Math.abs(x)-.54)/.29)**2);
    const path=new THREE.CatmullRomCurve3(Array.from({length:41},(_,i)=>edge(i*.04-.8,.929)));
    put(group,new THREE.TubeGeometry(path,48,.0031,6,false),metal,0,0,0);
    put(group,new THREE.TubeGeometry(path,48,.0013,5,false),light,0,-.005,0);
    for(const x of [-.565,-.017,.094,.205]){
      put(group,new THREE.CylinderGeometry(.047,.051,.056,32,1,true).rotateX(Math.PI/2),graphite,x,.879,-.332);
      put(group,new THREE.TorusGeometry(.049,.003,6,36),black,x,.879,-.31);
    }
  }else{
    // Woven fascia with a recessed luminous edge and double saddle stitch.
    const weave=document.createElement('canvas');
    weave.width=512; weave.height=128;
    const c=weave.getContext('2d');
    for(let j=0;j<128;j+=4) for(let i=0;i<512;i+=4){
      c.fillStyle=((i+j)%16<8)?'#252930':'#15181d'; c.fillRect(i,j,4,4);
      c.fillStyle='#ffffff12'; c.fillRect(i,j,3,1);
    }
    const wash=c.createLinearGradient(0,0,0,128);
    wash.addColorStop(0,'#010309fa'); wash.addColorStop(.15,ambientHex+'24');
    wash.addColorStop(.5,'#00000000'); wash.addColorStop(1,'#030405ef');
    c.fillStyle=wash; c.fillRect(0,0,512,128);
    c.fillStyle='#b49c82';
    for(let i=0;i<512;i+=10) for(const y of [96,102]) c.fillRect(i,y,6,1);
    const carbon=new THREE.CanvasTexture(weave);
    carbon.colorSpace=THREE.SRGBColorSpace; carbon.wrapS=THREE.RepeatWrapping; carbon.repeat.x=3;
    put(group,new THREE.PlaneGeometry(1.55,.143),new THREE.MeshBasicMaterial({map:carbon,color:0xb8c1ca}),0,.875,-.315);
    put(group,box(1.55,.002,.006),metal,0,.944,-.311);
  }
  // Instrument-grade spoke switch packs, textured thumb rollers and hub.
  const switchCanvas=document.createElement('canvas');
  switchCanvas.width=256; switchCanvas.height=100;
  const ink=switchCanvas.getContext('2d');
  ink.fillStyle='#090d12'; ink.fillRect(0,0,256,100);
  ink.fillStyle='#e0e9f3'; ink.font='bold 24px sans-serif'; ink.textAlign='center';
  ink.fillText('SET',42,40); ink.fillText('RES',42,78); ink.fillText('+',211,39); ink.fillText('−',211,80);
  for(let i=0;i<15;i++) {ink.fillStyle=i%2?'#656970':'#e0e1e4';ink.fillRect(91+i*5,32,5,38);}
  const switches=new THREE.CanvasTexture(switchCanvas); switches.colorSpace=THREE.SRGBColorSpace;
  const keys=new THREE.MeshBasicMaterial({map:switches});
  for(const side of [-1,1]) {
    const x=side*.114;
    // A real surround leaves the labelled key pad recessed behind a chamfered lip.
    put(wheel,new THREE.PlaneGeometry(.076,.031),black,x,.001,.0208);
    frame(wheel,.087,.04,.012,.0055,x,.001,.017,metal);
    put(wheel,new THREE.PlaneGeometry(.072,.027),keys,x,.001,.0223);
    put(wheel,new THREE.TorusGeometry(.018,.002,8,36),metal,side*.083,-.048,.024);
    put(wheel,new THREE.CircleGeometry(.017,32),black,side*.083,-.048,.024);
    put(wheel,new THREE.TorusGeometry(.013,.0014,6,32,4.7),light,side*.083,-.048,.026).rotation.z=-.78;
  }
  put(wheel,new THREE.TorusGeometry(.061,.0024,8,64),metal,0,-.005,.023);
  put(wheel,new THREE.TorusGeometry(.056,.0009,6,64),graphite,0,-.005,.028);
  for(const child of wheel.children) if(child.material?.map && child.material!==keys && child.material!==interior.rimMaterial){
    child.material.emissive.setHex(0x16181b); child.material.roughness=.48;
    child.material.bumpMap=child.material.map; child.material.bumpScale=.00035;
  }
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=192;
  const g=canvas.getContext('2d');
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.generateMipmaps=false;
  texture.minFilter=THREE.LinearFilter;
  put(panel,new THREE.PlaneGeometry(.768,.144),new THREE.MeshBasicMaterial({map:texture}),.19,0,.012);
  const dialColor=selected?ambientHex:photo.dash?'#ff7b26':'#ff9745', white='#ffe3ba', red='#ff4738', nitro='#66f2ff';
  const gradient=g.createLinearGradient(0,0,0,192);
  gradient.addColorStop(0,'#0b111c'); gradient.addColorStop(.55,'#03050a'); gradient.addColorStop(1,'#070d16');
  function text(str,x,y,size,color=white) {
    g.fillStyle=color; g.font=`600 ${size}px sans-serif`; g.textAlign='center'; g.fillText(str,x,y);
  }
  function gauge(x,value,max,label,accent) {
    g.save(); g.translate(x,96);
    const start=2.35, sweep=4.72;
    const ring=g.createRadialGradient(0,0,45,0,0,92);
    ring.addColorStop(0,'#100d0b');ring.addColorStop(.85,'#21160f');
    ring.addColorStop(.94,'#050504');ring.addColorStop(.98,'#71503a');ring.addColorStop(1,'#080706');
    g.fillStyle=ring;g.beginPath();g.arc(0,0,92,0,Math.PI*2);g.fill();
    g.shadowColor=accent;g.shadowBlur=6;
    for(let i=0;i<=40;i++) {
      const angle=start+sweep*i/40;
      g.save();g.rotate(angle);
      g.fillStyle=i>=35?red:accent;
      g.fillRect(i%5?74:65,-1.7,i%5?7:16,3.4);g.restore();
      if(i%5===0)text(i*max/40,52*Math.cos(angle),52*Math.sin(angle)+6,16,i>=35?red:white);
    }
    g.save(); g.rotate(start+sweep*Math.min(1,value/max));
    g.fillStyle='#ff4d25';g.fillRect(-13,-2,89,4);g.restore();
    g.fillStyle='#151110';g.beginPath();g.arc(0,0,9,0,Math.PI*2);g.fill();
    text(label,0,71,14,accent);
    g.restore();
  }
  stitchedTrim(group,padding,metal,black,light);
  const followHands=driver(group,wheel);
  batchCabin(wheel);
  batchCabin(group);
  interior.updateSpill=instrumentSpill(group,wheel,ambientBase,photo.dash&&highway.light.cabin);
  let nextDraw=0;
  let previousPortrait;
  return (dt,kmh,time,{gear,previous,shift,rpm},boost,blindLeft=false,portrait=0)=>{
    if(previousPortrait!==portrait){
      wheel.position.z=-.255+.003*portrait;
      wheel.position.y=.847-.011*portrait-(photo.dash?.008:0);
      // Keep the entire instrument cluster behind the steering wheel on phones.
      previousPortrait=portrait;
      panel.scale.set(.64-.19*portrait,.69-.10*portrait,.59);
      if(photo.dash){
        panel.scale.x+=.063*(1-portrait);
        panel.scale.y+=.056*(1-portrait);
      }
      panel.position.x=-.3-.19*panel.scale.x*portrait;
    }
    followHands();
    glintFrame.position.copy(wheel.position);
    glintFrame.rotation.set(wheel.rotation.x,0,0);
    glintFrame.scale.copy(wheel.scale);
    const lamp=highway?.light?.cabin;
    const wash=Math.max(0,Math.min(1,lamp?.wash??Math.min(1,(highway?.wash?.intensity||0)/63)));
    const pulse=Math.sin(Math.PI*shift/.32);
    paddles[0].rotation.x=previous>gear?pulse*.32:0;
    paddles[1].rotation.x=previous<gear?pulse*.32:0;
    bsmMat.color.copy(blindLeft&&Math.floor(time*10)%2===0?bsmOn:bsmOff);
    light.color.copy(ambientBase).lerp(boostTone,Math.min(1,boost)*.6).lerp(shiftTone,pulse*.9);
    light.color.multiplyScalar(.24+.54*boost);
    const redFlash=(rpm>7250||pulse>.25)&&Math.floor(time*18)%2===0;
    const sweepIdx=Math.floor((time*14)%7);
    for(let i=0;i<7;i++){
      if(boost>.25){
        const d=Math.abs(i-3)===Math.abs(sweepIdx-3);
        shiftLeds.setColorAt(i,d?ledWhite:ledCyan);
      }else if(redFlash){
        shiftLeds.setColorAt(i,pulse>.25?ledWhite:ledRed);
      }else{
        const on=rpm>=5200+i*375;
        shiftLeds.setColorAt(i,on?ledColors[i]:ledOff);
      }
    }
    shiftLeds.instanceColor.needsUpdate=true;
    const washLight=highway?.wash;
    if(washLight){
      const level=wash*.17;
      metal.emissive.copy(metalBase).lerp(washLight.color,level);
      glintMat.color.copy(washLight.color).lerp(glintWhite,.24);
    }
    const rim=interior.rimMaterial;
    if(rim){
      rim.roughness=.6-.14*wash;
      rim.emissive.copy(rimDark).lerp(rimWarm,wash*.72);
    }
    const lampPhase=(lamp?.phase||0)/(lamp?.step||18);
    glint.visible=wash>.015;
    glint.rotation.z=Math.PI*.5+(lampPhase-.5)*.9;
    glintMat.opacity=wash*(.13+.08*(.5+.5*Math.cos(lampPhase*Math.PI*2)));
    if(time<nextDraw) return;
    nextDraw=time+.04;
    const isBoost=boost>.2;
    const accent=isBoost?nitro:dialColor;
    g.fillStyle=gradient; g.fillRect(0,0,1024,192);
    // Subtle horizontal OLED scanlines and top accent hairline.
    g.fillStyle='#ffffff08';
    for(let y=24;y<192;y+=24)g.fillRect(0,y,1024,1);
    g.fillStyle=accent;
    g.fillRect(0,0,1024,2.5);
    gauge(101,kmh,320,'km/h',accent); gauge(417,rpm/1000,8,'×1000',accent);
    text(Math.round(kmh)+' km/h',259,38,24,accent);
    g.save(); g.beginPath(); g.rect(192,45,135,88); g.clip();
    const offset=(previous<gear?1:-1)*shift/.32*88;
    if(shift) text('D'+previous,259,113+offset-Math.sign(offset)*88,59);
    text('D'+gear,259,113+offset,59,pulse>.25?red:white); g.restore();
    for(let i=0;i<9;i++) {
      g.fillStyle=i<gear?accent:'#1f2a38'; g.fillRect(202+i*13,151,10,5);
    }
    // The small navigation display samples the same bend as the road mesh.
    // The route scrolls beneath a fixed arrow without a second 3D camera.
    g.save();
    g.beginPath();g.rect(540,5,280,183);g.clip();
    g.fillStyle='#111b24';g.fillRect(540,5,280,183);
    g.strokeStyle='#253849';g.lineWidth=3;
    const phase=highway.scroll%44;
    for(let i=-1;i<6;i++){
      const y=44*i+phase;
      g.beginPath();g.moveTo(540,y+27);g.lineTo(821,y-24);g.stroke();
      g.beginPath();g.moveTo(538+60*i,0);g.lineTo(573+60*i,192);g.stroke();
    }
    const here=highway.xAt(0);
    g.beginPath();
    for(let d=-52;d<165;d+=4)g.lineTo(680+3.1*(highway.xAt(d)-here),149-d);
    g.strokeStyle='#192334';g.lineWidth=17;g.stroke();
    g.strokeStyle='#88c5ef';g.lineWidth=7;g.stroke();
    g.translate(680,149);g.rotate(Math.atan(3.1*highway.slopeAt(0)));
    g.fillStyle='#ffd492';g.beginPath();g.moveTo(0,-18);g.lineTo(14,12);
    g.lineTo(0,6);g.lineTo(-14,12);g.fill();g.restore();
    const barVal=Math.min(2.1,Math.max(0,(rpm-2200)/5600*1.15+(kmh/320)*.2+boost*.75));
    text(isBoost?'NITRO':'BOOST',921,42,19,accent);
    text(barVal.toFixed(1),921,97,46,white);
    text('BAR',921,124,16,accent);
    for(let i=0;i<12;i++){
      g.fillStyle=i<barVal*6?accent:'#253041';
      g.fillRect(848+i*12,147,8,14);
    }
    texture.needsUpdate=true;
  };
}
