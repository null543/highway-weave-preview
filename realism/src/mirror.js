import * as THREE from 'three';
import {bayOffset} from './route.js';

const heights={coupe:1.37,sedan:1.47,wagon:1.57,cross:1.68,van:1.91,cargo:1.91,truck:3.12};

// A small projected rear view avoids rendering the whole city a second time.
export class RearView {
  constructor(cabin){
    const c=document.createElement('canvas');
    c.width=384;c.height=104;
    this.g=c.getContext('2d');
    if(!this.g.roundRect)this.g.roundRect=this.g.rect;
    this.texture=new THREE.CanvasTexture(c);
    this.texture.colorSpace=THREE.SRGBColorSpace;
    this.texture.generateMipmaps=false;
    this.texture.minFilter=THREE.LinearFilter;
    const wing=cabin.getObjectByName('wing-mirror');
    if(wing)wing.material.map=this.texture;
    this.frame=new THREE.Group();
    const mirror=new THREE.Mesh(new THREE.PlaneGeometry(.246,.0666),
      new THREE.MeshBasicMaterial({map:this.texture,alphaTest:.5,toneMapped:false}));
    const stalk=new THREE.Mesh(new THREE.BoxGeometry(.016,.36,.016),
      new THREE.MeshStandardMaterial({color:0x151820}));
    stalk.position.set(0,.199,-.012);
    this.frame.add(mirror,stalk);
    cabin.add(this.frame);
    this.timer=1;
    this.cars=new Map();
    this.ordered=[];
    this.centers=new Float32Array(32);
    this.skyline=document.createElement('canvas');
    this.skyline.width=492;this.skyline.height=48;
    const g=this.skyline.getContext('2d');
    for(let i=-3;i<38;i++){
      const x=i*12+36,top=18+12*Math.sin(i*37);
      g.fillStyle='#1f2944';g.fillRect(x,top,13,48-top);
      g.fillStyle='#ffcb8977';
      for(let y=top+3;y<44;y+=7)g.fillRect(x+2,y,6,2);
    }
  }
  update(run,dt){
    const {cockpit,playerX,traffic}=run;
    const road=cockpit.highway,s=cockpit.weather.current;
    const tall=THREE.MathUtils.clamp((1.1-run.game.camera.aspect)/.65,0,1);
    this.frame.position.set(.085-.35*tall,1.435+.046*tall,-.535);
    this.frame.scale.setScalar(1-.12*tall);
    this.frame.rotation.y=-.32+.25*tall;
    // Carry fractional frames so a 50 Hz display still samples at 30 Hz.
    this.elapsed=(this.elapsed||0)+dt;
    this.timer+=dt;
    if(this.timer<1/30-1e-6)return;
    const elapsed=this.elapsed;
    this.elapsed=0;
    this.timer=this.timer>.1?0:Math.max(0,this.timer-1/30);
    // Keep passed cars receding briefly after the forward traffic pool reuses them.
    for(const [car,view] of this.cars){
      view.d-=elapsed*view.closing;
      if(view.d< -60||car.smashed||car.express&&car.d>0)this.cars.delete(car);
    }
    for(const car of traffic){
      if(!car.group.visible||car.smashed||car.d>0)continue;
      this.track(car,run.partner?run.speed*.46:run.speed-car.worldSpeed);
    }
    const rival=run.partner||run.leader||run.opponent;
    if(rival){
      if(rival.d<0)this.track(rival,0);
      else this.cars.delete(rival);
    }
    const g=this.g;
    const slope=road.slopeAt(0),origin=road.xAt(0)+playerX;
    const scale=d=>206/(d+2.6);
    const center=d=>192+(road.xAt(-d)-origin+d*slope)*scale(d);
    const ground=d=>44+1.35*scale(d);
    const tube=road.tunnel>.5;
    g.clearRect(0,0,384,104);
    g.save();
    g.beginPath();g.roundRect(0,0,384,104,19);g.clip();
    g.fillStyle='#0d111a';g.fillRect(0,0,384,104);
    g.strokeStyle='#242c3c';g.lineWidth=3;
    g.beginPath();g.roundRect(1.5,1.5,381,101,18);g.stroke();
    g.fillStyle='#2ef28a';
    g.beginPath();g.arc(192,100,1.6,0,Math.PI*2);g.fill();
    g.beginPath();g.roundRect(5,5,374,94,15);g.clip();
    const sky=g.createLinearGradient(0,0,0,48);
    sky.addColorStop(0,tube?'#131a23':s.skyTop.getStyle());
    sky.addColorStop(1,tube?'#717985':s.skyHorizon.getStyle());
    g.fillStyle=sky;g.fillRect(0,0,384,104);
    if(!tube&&bayOffset(road.scroll)<0){
      g.drawImage(this.skyline,slope*100-36,0);
    }
    const line=(x,y,X,Y,w,color)=>{
      g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();
    };
    const asphalt=g.createLinearGradient(0,44,0,104);
    asphalt.addColorStop(0,tube?'#45474d':s.skyHorizon.getStyle());
    asphalt.addColorStop(.32,'#252936');
    asphalt.addColorStop(1,'#141720');
    g.fillStyle=asphalt;g.fillRect(0,44,384,60);
    // Four filled strips replace 124 separately stroked segments.
    const centers=this.centers;
    for(let i=0;i<32;i++)centers[i]=center(i*2);
    const strip=(offset,width,height)=>{
      g.beginPath();
      for(let i=31;i>=0;i--){
        const k=scale(i*2);
        g.lineTo(centers[i]+(offset-width)*k,44+(1.35-height)*k);
      }
      for(let i=0;i<32;i++){
        const k=scale(i*2);
        g.lineTo(centers[i]+(offset+width)*k,44+(1.35-height)*k);
      }
      g.fill();
    };
    for(const side of [-1,1]){
      g.fillStyle='#ccd5e2';strip(side*4.58,.16,0);
      g.fillStyle='#535966';strip(side*5.8,.85,.55);
      g.fillStyle='#939aa6';strip(side*5.8,.15,.78);
    }
    for(let d=(road.scroll+24)%12;d<60;d+=12){
      for(const l of [-2.4,0,2.4])line(center(d)+l*scale(d),ground(d),
        center(d+4)+l*scale(d+4),ground(d+4),.1*scale(d),'#bebec7');
    }
    for(let d=(road.scroll+24)%18;d<62;d+=18){
      const k=scale(d);
      for(const side of [-1,1]){
        const x=center(d)+side*4.5*k,y=ground(d)-(tube?4.7:6.8)*k;
        g.fillStyle=tube?'#bcf7ff':'#ffe6b4';
        g.fillRect(x-k*.48,y,k,.22*k);
        g.fillStyle='#fff3c42b';g.fillRect(x-k*.8,y-k*.16,k*1.6,.6*k);
        if(s.wet>.2){
          line(x,ground(d),x,ground(d)+k,k*.2,'#ffd3904d');
          if(!tube&&s.lamp>.2)line(x+side*k*.25,ground(d),x+side*k*.25,ground(d)+k*1.8,k*.14,side<0?'#49e8ff33':'#ff4b8233');
        }
      }
    }
    this.ordered.length=0;
    for(const car of this.cars.values())this.ordered.push(car);
    this.ordered.sort((a,b)=>a.d-b.d);
    for(const car of this.ordered){
      const d=-car.d;
      this.drawCar(center(d)+car.x*scale(d),ground(d),scale(d),car,s.wet);
    }
    const tint=g.createLinearGradient(0,0,384,80);
    tint.addColorStop(0,'#83deff30');tint.addColorStop(.4,'#c7e3ff0a');tint.addColorStop(1,'#33528844');
    g.fillStyle=tint;g.fillRect(0,0,384,104);g.restore();
    this.texture.needsUpdate=true;
  }
  track(car,closing){
    const view=this.cars.get(car)||{color:car.group.getObjectByName('paint').material.color.getStyle()};
    Object.assign(view,{d:car.d,x:car.lateral,closing,model:car.group.userData.model,flashSide:car.flashSide,flashing:!!car.flashing});
    this.cars.set(car,view);
  }
  drawCar(x,y,k,car,wet){
    const g=this.g,h=heights[car.model]??1.4;
    const truck=car.model==='truck';
    g.save();g.translate(x,y);g.scale(k*(truck?1.23:h>1.8?1.1:1),k);
    g.fillStyle='#090c14';g.fillRect(-.9,-.6,1.8,.6);
    if(truck){
      g.fillStyle='#ced4da';g.fillRect(-.94,-h,1.88,1.5);
    }
    const roof=truck?2.45:h;
    g.fillStyle=car.color;
    g.beginPath();g.roundRect(-.9,-roof,1.8,roof-.17,[.36,.36,.1,.1]);g.fill();
    if(car.flashSide){
      g.fillStyle=car.flashSide<0?'#ff2638':'#387bff';
      g.fillRect(car.flashSide*.29-.26,-roof-.13,.52,.13);
      g.globalAlpha=.38;
      g.fillRect(car.flashSide*.29-.55,-roof-.3,1.1,.42);
      g.globalAlpha=1;
    }
    g.fillStyle='#151c2d';g.fillRect(-.74,-roof+.12,1.48,roof-(truck?1.5:.95));
    g.fillRect(-.41,-.56,.82,.32);
    for(const side of [-1,1]){
      const x=side*.645;
      if(car.flashing){
        g.fillStyle='#d8f4ff88';g.fillRect(x-.54,-1.08,1.08,.92);
        g.fillStyle='#f4fbff';g.fillRect(x-.31,-.81,.62,.36);
      }else{
        g.fillStyle='#95ceff48';g.fillRect(x-.29,-.83,.58,.42);
        g.fillStyle='#f6ffff';g.fillRect(x-.19,-.69,.38,.13);
      }
      if(wet>.2)g.fillRect(x-.09,.06,.18,.27*wet);
    }
    g.restore();
  }
}
