import {duoDriver,trafficPose} from '../traffic.js';
import {touches} from '../weave.js';
import {Ride} from '../ride.js';
import {applyPaint} from '../profile.js';
import {PartnerMotion} from '../motion.js';
import * as THREE from 'three';
import {DriveScene} from './DriveScene.js';
import {el} from '../ui.js';
import {motor,unlock,driveSound,effect} from '../sound.js';
import {button} from '../duo.js';
import {haptic} from '../haptics.js';
import {softDiscTexture} from '../textures.js';

const {clamp}=THREE.MathUtils;
const approach=(a,b,k,dt)=>a+(b-a)*-Math.expm1(-k*dt);
const distance=t=>t*46-156*(1-Math.exp(-t/13));

export class DuoScene extends DriveScene {
  constructor(game,net){
    super(game);
    this.net=net;
    this.round=net.s.round;
    this.seat=net.s.seat;
    this.sign=this.seat?-1:1;
    this.seed=(net.s.seed+this.round*173)>>>0;
  }
  create(){
    super.create();
    const s=this.net.s;
    this.state='waiting';
    this.playerX=this.targetX=this.net.x=s.players[this.seat].x;
    this.gap=this.sign*s.gap;
    this.partner={ride:new Ride(),group:this.kit.make('coupe'),d:this.gap,lateral:s.players[1-this.seat].x};
    const color=applyPaint(this.partner.group,s.players[1-this.seat].paint);
    this.lights=new THREE.MeshBasicMaterial({map:softDiscTexture(),color:0xff2912,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:.6});
    for(const side of [-1,1]){
      const light=new THREE.Mesh(new THREE.PlaneGeometry(1.05,.5),this.lights);
      light.position.set(side*.59,.78,2.16);
      this.partner.group.shell.add(light);
    }
    this.root.add(this.partner.group);
    this.placeTrafficCar(this.partner);
    this.radar=el('div','hud-text radar');
    this.dot=el('b');this.you=el('em');
    this.dot.style.background=color;
    this.dot.style.boxShadow="0 0 9px "+color;
    this.radar.append(this.dot,this.you);
    this.cue=el('div','hud-text cue');
    this.count=el('div','hud-text duo-count');
    document.getElementById('hud').append(this.radar,this.cue,this.count);
    this.hintEl.textContent='Обгоняйте вместе! Смените полосу и нажмите ⚡';
    this.bestEl.textContent='ВМЕСТЕ';
    this.time=Math.max(0,s.elapsed);
    this.cockpit.highway.update(1,distance(this.time)-this.gap/2+7,this.cockpit.weather);
    this.cockpit.update(0,0,this.game.camera,this.playerX,0,0);
    this.carsAt(this.time,false,0);
    this.chase.track=this.playerX;
    this.chase.update(this,0);
    this.busy=false;
    this.syncLabelAt=0;
    this.baseRatio=this.game.renderer.getPixelRatio?.();
    this.frameSeconds=0;
    this.frameCount=0;
    this.fastWindows=0;
    this.track=new PartnerMotion(this.partner.lateral,this.gap);
    this.brake=this.partner.group.getObjectByName('brake');
    this.visualSpeed=34;
  }
  // Only reduce the 3D buffer after sustained frame drops. Keep HUD text
  // at native resolution and restore the original scale when leaving the room.
  tuneResolution(dt){
    if(!this.baseRatio || dt<=0 || dt>=.1 || document.hidden)return;
    this.frameCount++;
    this.frameSeconds+=dt;
    if(this.frameSeconds<2.5)return;
    const fps=this.frameCount/this.frameSeconds;
    this.frameSeconds=this.frameCount=0;
    this.fastWindows=fps>56?this.fastWindows+1:0;
    const renderer=this.game.renderer;
    const ratio=renderer.getPixelRatio();
    const next=clamp(ratio+(fps<43?-.2:this.fastWindows>=4?.1:0),Math.min(1,this.baseRatio),this.baseRatio);
    if(Math.abs(ratio-next)>.01){
      renderer.setPixelRatio(next);
      this.fastWindows=0;
    }
  }
  dispose(){
    if(this.baseRatio && this.game.renderer.getPixelRatio()!==this.baseRatio)
      this.game.renderer.setPixelRatio(this.baseRatio);
    super.dispose();
  }
  startBoost(){
    if(this.state!=='playing'||this.turbo<.99)return;
    this.net.queue('boost');
    this.turbo=0;haptic('turbo');
  }
  togglePause(){
    if(this.net.s.phase==='drive'&&!this.busy){
      this.busy=true;this.net.queue('pause');motor(0);
    }
  }
  crash(){
    if(this.busy)return;
    this.busy=true;
    this.net.queue('crash');
    haptic('impact');motor(0);effect('impact');
  }
  panel(kind){
    if(kind===this.panelKind)return;
    this.panelKind=kind;
    this.layer?.remove();
    if(!kind)return;
    motor(0);this.pointerId=null;this.state='waiting';
    const layer=this.layer=el('div','room'),box=el('div','room-card');
    const s=this.net.s;
    const over=kind==='over',lost=kind==='lost';
    const title=lost?'Нет связи':over?(s.wreck===this.seat?'Ты разбился':'Друг разбился'):'Общая пауза';
    this.msg=el('p');
    box.append(el('h2','',title),el('strong','room-number',Math.floor(distance(Math.max(0,s.elapsed)))+' м'),el('p','','Обогнали вместе · '+(s.chain||0)),this.msg);
    this.ready=button(over?'Ещё заезд':'Продолжить',()=>{unlock();this.net.queue('ready')},'primary');
    if(!lost)box.append(this.ready);
    box.append(button('Выйти из комнаты',()=>this.net.exit(),'quiet'));
    layer.append(box);
    document.getElementById('hud').append(layer);
  }
  // Both screens evaluate the same road in world metres. Pool indices are
  // chosen from the row number, so car model and colour match on both phones.
  carsAt(time,check,dt){
    const shared=distance(time)*.46;
    const progress=shared-this.gap/2;
    const speed=46-12*Math.exp(-time/13);
    const spacing=this.net.s.spacing??88;
    const first=Math.max(0,Math.floor((progress-115)/spacing));
    for(const c of this.traffic)c.group.visible=false;
    for(let n=first;n<first+4;n++){
      let k=(Math.imul(n+1,0x45d9f3b)^this.seed)>>>0;
      k=Math.imul(k^(k>>>16),0x45d9f3b)>>>0;
      const a=k%4,b=(a+1+((k>>>8)%3))%4;
      for(let j=0;j<2;j++){
        const reference=115+n*spacing+(j?9+(k>>>12)%10:0)-shared;
        const d=reference+this.gap/2;
        if(d>185||d< -10)continue;
        const car=j?(k%5===0?this.pools.truck[n%3]:this.pools.van[n%4]):this.pools.sedan[n%6];
        const oldX=car.lateral,oldD=car.d;
        duoDriver(car,k,j?b:a,a,j);
        trafficPose(car,reference,speed*.46,speed,time,this.gap/2);
        car.group.visible=true;
        this.placeTrafficCar(car);
        car.group.rotation.y-=car.yaw;
        if(car.d<110)car.group.rollWheels(car.worldSpeed*dt);
        const continuous=Math.abs(oldD-car.d)<5;
        car.beforeD=continuous?oldD:car.d;
        if(check&&touches((this.beforeX??this.playerX)-(continuous?oldX:car.lateral),this.playerX-car.lateral,
          continuous?oldD:car.d,car.d,car.hitW+.72,car.hitL+2,car.hitL+.5))this.crash();
      }
    }
  }
  update(dt){
    const net=this.net,s=net.s;
    const age=(performance.now()-net.received)/1000;
    const friend=s.players[1-this.seat],me=s.players[this.seat];
    const lost=age>2.3;
    if(lost||s.phase!=='drive'){
      this.busy=false;
      this.panel(lost?'lost':s.phase);
      this.ready.disabled=me.ready||friend.age>3500;
      this.msg.textContent=lost?'Пробуем восстановить соединение…':friend.age>3500?'Ждём подключения друга…':
        me.ready?'Ждём друга…':friend.ready?'Друг готов!':'Чтобы ехать вместе, оба нажмите кнопку.';
      return;
    }
    this.panel('');
    if(this.busy){motor(0);return}
    const latency=net.clock?net.clock.age(s,performance.now()):age+net.lag;
    const delay=s.delay/1000-latency;
    const clock=s.elapsed-delay;
    if(delay>0||clock<0){
      this.count.textContent=String(Math.ceil(Math.max(delay,-clock)));
      this.state='waiting';return;
    }
    if(this.count.textContent)this.count.textContent='';
    this.state='playing';
    this.tuneResolution(dt);
    const seconds=clock-this.time;
    // Slew gently toward server time instead of replaying every jitter spike.
    const step=seconds>.6?seconds:dt*clamp(1+(seconds-dt)*3,.88,1.12);
    this.time+=step;
    const old=this.gap;
    const direct=net.peer?.active && net.peer.frame?.round===s.round;
    const http=friend.motion ? {...friend.motion,x:friend.x} :
      {x:friend.x,vx:0,t:s.elapsed-(friend.age||0)/1000};
    const latest=direct?net.peer.frame:net.fast?.t>http.t?net.fast:http;
    if(net.peer?.samples?.length){
      for(const sample of net.peer.samples)if(sample.round===s.round)this.track.lane.push(sample);
      net.peer.samples.length=0;
    }
    this.track.update(this.time,step,latest,s,this.sign,direct);
    this.gap=this.track.depth.x;
    const delta=distance(this.time)-distance(this.time-step)-(this.gap-old)/2;
    this.speed=clamp(delta/Math.max(.001,step),0,58);
    this.meters=distance(this.time);
    this.mileage.track(this.meters);
    this.beforeX=this.playerX;
    const lean=this.steer(dt);
    if(net.steer)net.steer(this);
    else net.x=this.playerX;
    const rival=this.partner;
    rival.d=this.gap;
    rival.lateral=this.track.side.x;
    if(this.time>=this.syncLabelAt){
      this.syncLabelAt=this.time+.5;
      const ping=direct?net.peer.rtt:net.httpRTT;
      this.bestEl.textContent=(direct?'P2P':'СЕРВЕР')+(ping?' · '+Math.round(ping)+' мс':'');
    }
    const vx=this.track.side.v;
    const boosted=s.elapsed-friend.boost<2;
    const closing=this.track.depth.v;
    this.visualSpeed=approach(this.visualSpeed,this.speed,6,dt);
    this.cockpit.time=this.time-Math.min(step,.12);
    this.cockpit.update(Math.min(step,.12),this.speed,this.game.camera,this.playerX,lean,this.visualSpeed/60,this.boostBlend);
    const road=this.cockpit.highway;
    const correction=this.meters-this.gap/2+7-road.scroll;
    if(Math.abs(correction)>.001)road.update(1,correction,this.cockpit.weather);
    this.placeTrafficCar(rival);
    rival.group.rollWheels(delta+this.gap-old);
    const heading=Math.atan2(vx,Math.max(24,this.visualSpeed+closing));
    rival.yaw=approach(rival.yaw||0,clamp(heading,-.18,.18),12,dt);
    rival.group.rotation.y-=rival.yaw;
    rival.ride.update(dt,vx,this.visualSpeed+closing,road,rival.d);
    rival.group.suspend(rival.ride.roll,rival.ride.pitch,rival.ride.steer);
    this.brake.visible=closing<(this.brake.visible?-1.8:-3.2);
    this.lights.opacity=approach(this.lights.opacity,boosted?1:.53,12,dt);
    this.turbo=clamp((this.time-me.boost)/5,0,1);
    this.boostTime=Math.max(0,2-(this.time-me.boost));
    this.boostTotal=2;
    this.updateBoost(dt);
    this.carsAt(this.time,true,dt);
    if(!this.busy)this.feel.update(this,dt);
    this.chase.update(this,dt);
    this.spray.update(this,this.time,this.chase.car);
    if(this.busy)return;
    driveSound(this);
    this.updateHud();
    if(this.chain!==(s.chain||0)){
      this.chain=s.chain||0;
      this.coinsEl.textContent='ВДВОЁМ × '+this.chain;
      if(this.chain)this.flashCoins();
    }
    this.boostButton.classList.toggle('ready',this.turbo>=.99);
    this.you.style.left=(50+this.playerX*100/9.6)+'%';
    this.dot.style.left=(50+rival.lateral*100/9.6)+'%';
    this.dot.style.top=(50-this.gap*2.7)+'%';
    this.you.style.top='50%';
    const m=Math.round(Math.abs(this.gap));
    const cue=age>1?'Проверяем связь…':m<4?'Бок о бок':(this.gap>0?'Друг впереди · ':'Друг сзади · ')+m+' м';
    if(this.cue.textContent!==cue)this.cue.textContent=cue;
  }
}
