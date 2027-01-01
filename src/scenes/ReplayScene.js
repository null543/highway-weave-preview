import * as THREE from 'three';
import {Scene} from '../scene.js';
import {clearHUD,addButton} from '../hud.js';
import {el,pillButton} from '../ui.js';
import {Keys} from '../keys.js';
import {motor,impactSound} from '../sound.js';
import {softDiscTexture} from '../textures.js';

const {clamp,lerp,smoothstep}=THREE.MathUtils;
const CAM_LABELS=['КИНО','БАМПЕР','ВЕРТОЛЁТ','ЗАДНИЙ'];
const SPEED_LABELS=['АВТО','0.25×','ПАУЗА'];

export class ReplayScene extends Scene {
  constructor(game,run){
    super(game);
    this.run=run;
    this.root=run.root;
    this.frames=run.recorder.frames;
    this.impact=run.recorder.impact;
    this.startTime=this.frames[0].t;
    this.endTime=this.frames.at(-1).t;
    this.road=run.cockpit.highway;
  }

  create(){
    const run=this.run;
    run.cockpit.cabin.visible=false;
    run.streaks.visible=false;
    this.leader=run.leader?.group;
    this.player=run.chase.car;
    this.player.visible=true;
    // Keep playback effects separate from the final race state.
    const view=car=>car&&{group:car.group,kind:car.kind};
    const opponent=view(run.opponent);
    this.effects={
      game:run.game,chase:run.chase,traffic:run.traffic.map(view),
      cockpit:{highway:this.road,weather:run.cockpit.weather,power:{}},
      leader:view(run.leader),opponent,
      boss:run.boss&&opponent,patrol:run.patrol&&opponent
    };
    this.playerBrake=this.player.getObjectByName('brake');
    this.rivalBrake=(this.leader||run.boss?.group)?.getObjectByName('brake');
    this.tail=run.chase.tail;
    const hit=this.frames.find(f=>f.t===this.impact);
    // Pick the open side of the road once. Crossing the centre line should
    // never cause an abrupt reversal of the tracking shot.
    this.side=hit.px>0?-1:1;
    this.contact=run.struck===run.opponent ? hit.opponent :
      run.struck===run.leader ? hit.leader : hit.cars[run.traffic.indexOf(run.struck)];
    if(this.contact && !run.contactEnd)this.side=Math.sign(this.contact.x-hit.px)||this.side;
    // Plan a high pass over vans and trucks in the foreground. Knowing the
    // recorded trajectory lets the camera lift before a roof enters the shot.
    this.obstacles=[];
    for(const frame of this.frames){
      let height=0;
      frame.cars.forEach((car,i)=>{
        if(!car || car.d>0 || car.d<-11 || Math.abs(car.x-frame.px)>4.4)return;
        const kind=run.traffic[i].kind;
        height=Math.max(height,kind==='truck'?2.35:kind==='van'?.94:.36);
      });
      if(height)this.obstacles.push({t:frame.t,height});
    }
    this.makeSparks();
    this.keys=new Keys();
    this.keys.onPress(['Escape','Space','Enter','KeyP'],()=>this.finish());
    this.keys.onPress(['KeyR'],()=>this.restart());
    this.keys.onPress(['KeyC'],()=>this.cycleCamera());
    this.keys.onPress(['KeyS'],()=>this.cycleSpeed());
    this.keys.onPress(['KeyH'],()=>this.togglePhoto());
    this.hide=()=>{if(document.hidden)motor(0);};
    document.addEventListener('visibilitychange',this.hide);
    this.play();
  }

  play(){
    clearHUD();
    this.done=false;
    this.camMode=0;
    this.speedMode=0;
    this.photoMode=false;
    this.time=this.startTime;
    this.index=0;
    this.trackX=this.frames[0].px;
    this.yaw=0;
    this.run.cockpit.sky.redrawTimer=0;
    this.hud=el('div','film');
    this.speedLabel=el('span','film-speed');
    this.rateLabel=el('span','film-rate');
    this.progress=el('div','film-progress');
    const tag=el('div','film-tag','ПОВТОР');
    const bar=el('div','film-track');
    bar.append(this.progress);
    this.hud.append(tag,this.speedLabel,this.rateLabel,bar);
    const hudRoot=document.getElementById('hud');
    hudRoot.append(this.hud);
    this.skipBtn=addButton({icon:'skip-forward',label:'Пропустить повтор',
      onPress:()=>this.finish(),style:{position:'absolute',
        right:'calc(env(safe-area-inset-right) + 18px)',
        bottom:'calc(env(safe-area-inset-bottom) + 26px)'}});
    this.controls=el('div','film-controls');
    this.camBtn=el('button','film-btn','КАМЕРА · '+CAM_LABELS[0]);
    this.camBtn.type='button';
    this.camBtn.setAttribute('aria-label','Сменить камеру повтора');
    this.camBtn.onclick=e=>{e.stopPropagation();this.cycleCamera();};
    this.speedBtn=el('button','film-btn','ТЕМП · '+SPEED_LABELS[0]);
    this.speedBtn.type='button';
    this.speedBtn.setAttribute('aria-label','Сменить скорость повтора');
    this.speedBtn.onclick=e=>{e.stopPropagation();this.cycleSpeed();};
    this.photoBtn=el('button','film-btn','ФОТО');
    this.photoBtn.type='button';
    this.photoBtn.setAttribute('aria-label','Скрыть интерфейс повтора');
    this.photoBtn.onclick=e=>{e.stopPropagation();this.togglePhoto();};
    this.controls.append(this.camBtn,this.speedBtn,this.photoBtn);
    hudRoot.append(this.controls);
    this.update(0);
  }

  get frozen(){return this.photoMode||this.speedMode===2}

  cycleCamera(){
    this.camMode=(this.camMode+1)%CAM_LABELS.length;
    if(this.camBtn){
      this.camBtn.textContent='КАМЕРА · '+CAM_LABELS[this.camMode];
      this.camBtn.classList.toggle('active',this.camMode!==0);
    }
    if(!this.done){this.update(0);this.game.lastScene=null;}
  }

  cycleSpeed(){
    this.speedMode=(this.speedMode+1)%SPEED_LABELS.length;
    if(this.speedBtn){
      this.speedBtn.textContent='ТЕМП · '+SPEED_LABELS[this.speedMode];
      this.speedBtn.classList.toggle('active',this.speedMode!==0);
    }
    if(!this.done){this.update(0);this.game.lastScene=null;}
  }

  togglePhoto(){
    this.photoMode=!this.photoMode;
    if(this.photoMode)motor(0);
    if(this.game)this.game.lastScene=null;
    this.controls?.classList.toggle('photo-active',this.photoMode);
    this.photoBtn?.setAttribute('aria-label',this.photoMode?'Вернуть интерфейс':'Скрыть интерфейс повтора');
    this.hud?.classList.toggle('photo-hidden',this.photoMode);
    if(this.skipBtn)this.skipBtn.style.display=this.photoMode?'none':'';
    if(this.camBtn)this.camBtn.style.display=this.photoMode?'none':'';
    if(this.speedBtn)this.speedBtn.style.display=this.photoMode?'none':'';
    if(this.photoBtn){
      this.photoBtn.textContent=this.photoMode?'ВЕРНУТЬ':'ФОТО';
      this.photoBtn.classList.toggle('active',this.photoMode);
    }
  }

  update(dt){
    if(this.done)return;
    const before=this.impact-this.time;
    const baseRate=.32+.68*smoothstep(before,.12,1.15)+.43*smoothstep(-before,.08,.42);
    const rate=this.frozen?0:this.speedMode===1?.25:baseRate;
    const step=Math.min(this.endTime-this.time,dt*rate);
    this.time+=step;
    const frames=this.frames;
    while(this.index+1<frames.length && frames[this.index+1].t<=this.time)this.index++;
    const a=frames[this.index], b=frames[this.index+1]||a;
    const t=a===b?0:(this.time-a.t)/(b.t-a.t);
    const speed=lerp(a.speed,b.speed,t);
    const px=lerp(a.px,b.px,t);
    const scroll=lerp(a.scroll,b.scroll,t);
    const effects=this.effects;
    effects.playerVX=lerp(a.vx,b.vx,t);
    effects.boostBlend=lerp(a.boost,b.boost,t);
    effects.cockpit.power.flash=lerp(a.flash,b.flash,t);
    const age=this.time-this.impact;
    const {weather,ambient,sunLight,sky,beam,beamMat}=this.run.cockpit;
    weather.playback(a.sky,b.sky,t);
    weather.apply(this.root,ambient,sunLight);
    this.road.clock=this.time;
    this.road.update(1,scroll-this.road.scroll,weather);
    this.run.cockpit.tunnelLight();
    beam.position.set(this.road.xAt(13)+px*.8,.06,-13);
    beamMat.opacity=Math.min(.6,.08+.38*this.road.tunnel+.42*weather.current.night+.3*(1-Math.min(1,weather.current.fogFar/320)));

    const impulse=age>0?Math.exp(-age*8)*Math.sin(22*age):0;
    this.yaw=lerp(a.yaw,b.yaw,t);
    this.run.chase.exhaustLight(effects.boostBlend,effects.cockpit.power.flash,this.time);
    this.player.position.set(this.road.xAt(0)+px,.04*Math.abs(impulse),0);
    this.player.rotation.set(0,-Math.atan(this.road.slopeAt(0))-this.yaw,0);
    this.player.suspend(lerp(a.roll,b.roll,t)+.024*impulse*this.side,
      lerp(a.pitch,b.pitch,t)-.045*impulse,lerp(a.steer,b.steer,t));
    this.player.seekWheels(scroll);
    this.playerBrake.visible=age>=0;
    this.tail.opacity=age>=0?.96:.44+.19*weather.current.wet;

    for(let i=0;i<effects.traffic.length;i++){
      this.pose(effects.traffic[i],a.cars[i],b.cars[i],t,scroll);
    }
    if(this.leader){
      this.pose(effects.leader,a.leader,b.leader,t,scroll);
      this.rivalBrake.visible=a.leader.brake;
      this.run.leader.glow.opacity=lerp(a.leader.glow,b.leader.glow,t);
      for(const light of this.run.indicators.left)light.visible=a.leader.signal===-1;
      for(const light of this.run.indicators.right)light.visible=a.leader.signal===1;
    }
    const rival=this.run.opponent;
    if(rival && a.opponent){
      this.pose(effects.opponent,a.opponent,b.opponent,t,scroll);
      if(rival.tailGlow){
        if(this.stage!==a.opponent.stage){
          this.stage=a.opponent.stage;
          this.run.applyBoss(this.stage);
        }
        this.rivalBrake.visible=a.opponent.brake;
        rival.tailGlow.opacity=a.opponent.brake?.96:.55;
      }
      if(rival.group.lightbar){
        effects.opponent.flashSide=a.opponent.flash;
        const {redGlowMat,blueGlowMat}=rival.group.lightbar;
        redGlowMat.opacity=effects.opponent.flashSide<0?.95:.15;
        blueGlowMat.opacity=effects.opponent.flashSide>0?.95:.15;
      }
    }
    const gate=this.run.gate||this.run.cameraGate;
    if(gate){
      const d=Math.abs(b.gate-a.gate)>20?a.gate:lerp(a.gate,b.gate,t);
      gate.visible=d>-8&&d<420;
      gate.position.set(this.road.xAt(d),0,-d);
      gate.rotation.y=-Math.atan(this.road.slopeAt(d));
    }
    this.props(this.run.coins,a.coins,b.coins,t);
    this.props(this.run.pads,a.pads,b.pads,t);
    this.cameraShot(px,age,step,impulse);
    this.run.spray.update(effects,this.time,this.player);
    sky.rain.position.z=this.game.camera.position.z;
    sky.update(step,speed,weather,this.game.camera,this.road.tunnel);
    this.drawSparks(age,px);
    if(age>=0 && age<step)impactSound();
    const fraction=(this.time-this.startTime)/Math.max(.001,this.endTime-this.startTime);
    this.progress.style.transform='scaleX('+fraction+')';
    this.speedLabel.textContent=Math.round(speed*3.6)+' км/ч';
    this.rateLabel.textContent=this.speedMode===2?'ПАУЗА':this.speedMode===1?'0.25×':rate<.92?rate.toFixed(2)+'×':'';
    motor(document.hidden||this.frozen?0:{speed,rpm:lerp(a.rpm,b.rpm,t),gear:a.gear,shift:lerp(a.shift,b.shift,t),
      rate:.42+.58*rate,boost:lerp(a.boost,b.boost,t),wet:weather.current.wet,
      scroll,tunnel:this.road.tunnel,cover:this.road.cover,wake:a.wake,passing:Math.abs(impulse),throttle:age<0?1:0});
    if(!this.frozen&&this.time>=this.endTime-1e-6)this.finish();
  }

  pose(car,a,b,t,scroll){
    const group=car.group;
    group.visible=!!a;
    if(!a)return;
    group.signal?.(a.turn||0);
    group.brake?.(!!a.brake);
    // A pool slot can be reused for a different car hundreds of metres away.
    if(!b || Math.abs(b.d-a.d)>20)b=a;
    const d=lerp(a.d,b.d,t);
    group.position.set(this.road.xAt(d)+lerp(a.x,b.x,t),lerp(a.y,b.y,t),-d);
    car.yaw=lerp(a.yaw,b.yaw,t);
    car.smashed=a.smashed;
    group.rotation.set(0,-Math.atan(this.road.slopeAt(d))-car.yaw,group.suspend?0:lerp(a.roll,b.roll,t));
    if(group.suspend)group.suspend(lerp(a.roll,b.roll,t),lerp(a.pitch,b.pitch,t),lerp(a.steer,b.steer,t));
    // Absolute position keeps wheel rotation stable on rewind and frame skips.
    if(d<42)group.seekWheels(scroll+d);
  }

  props(pool,first,last,t){
    pool.forEach((item,i)=>{
      const mesh=item.group||item.mesh, a=first[i], b=last[i]||a;
      mesh.visible=!!a;
      if(!a)return;
      const d=lerp(a[1],b[1],t);
      mesh.position.x=this.road.xAt(d)+a[0];
      mesh.position.z=-d;
      mesh.rotation.y=item.group?lerp(a[2],b[2],t):-Math.atan(this.road.slopeAt(d));
    });
  }

  cameraShot(px,age,step,impulse){
    const cam=this.game.camera;
    const tall=clamp((1.1-cam.aspect)/.68,0,1);
    if(this.camMode===1){
      const lat=clamp(px+this.side*1.45,-4.6,4.6);
      cam.position.set(this.road.xAt(-2.65)+lat,.72+.05*impulse,2.65);
      cam.lookAt(this.road.xAt(5)+px,.72,-5);
      cam.rotation.z+=.008*this.side*impulse;
      cam.fov=62+16*tall;
      cam.updateProjectionMatrix();
      return;
    }
    if(this.camMode===2){
      const back=13.5+2*tall;
      // Lower the aerial camera under viaducts and tunnel ceilings.
      const roof=Math.max(this.road.tunnel,this.road.cover);
      cam.position.set(this.road.xAt(-back)+px*.4+this.side*(4.35-roof*1.6),10.5-6*roof+.08*impulse,back);
      cam.lookAt(this.road.xAt(2)+px,.9,-2);
      cam.fov=48+18*tall;
      cam.updateProjectionMatrix();
      return;
    }
    if(this.camMode===3){
      const back=5.1+tall*1.2;
      this.trackX+=(px-this.trackX)*-Math.expm1(-7.5*step);
      cam.position.set(this.road.xAt(-back)+lerp(this.trackX,px,.85),1.65+.06*impulse,back);
      cam.lookAt(this.road.xAt(12)+px,1,-12);
      cam.rotation.z+=.01*this.side*impulse;
      cam.fov=58+20*tall;
      cam.updateProjectionMatrix();
      return;
    }
    // Low pursuit gradually rises to reveal the other car and point of impact.
    const lift=smoothstep(age,-2.45,.32);
    const sweep=smoothstep(age,-3.9,.45);
    this.trackX+=(px-this.trackX)*-Math.expm1(-6.8*step);
    const offset=this.side*lerp(.38,3.85-1.42*tall,sweep);
    const back=lerp(7.6,6.45,lift)+tall*1.6;
    const lateral=clamp(this.trackX+offset,-4.75,4.75);
    let rise=0;
    for(const obstacle of this.obstacles){
      const blend=1-smoothstep(Math.abs(this.time-obstacle.t),.09,.92);
      rise=Math.max(rise,obstacle.height*blend);
    }
    const height=lerp(2.05,4.5,lift)+.36*tall+rise*(1-.65*lift);
    cam.position.set(this.road.xAt(-back)+lateral,Math.min(5.58,height+.085*impulse),back);
    const look=lerp(3.55,1.34,lift);
    cam.lookAt(this.road.xAt(look)+lerp(this.trackX,px,.78),1.04-.32*lift+.04*impulse,-look);
    cam.rotation.z+=.011*this.side*impulse;
    cam.fov=53+25*tall-4*sweep+rise*1.6;
    cam.updateProjectionMatrix();
  }

  makeSparks(){
    const geo=new THREE.BufferGeometry();
    this.points=new THREE.BufferAttribute(new Float32Array(60*6),3);
    geo.setAttribute('position',this.points);
    this.sparks=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({
      color:0xffc364,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));
    this.sparks.frustumCulled=false;
    this.flash=new THREE.Sprite(new THREE.SpriteMaterial({
      map:softDiscTexture(),color:0xffe4a8,transparent:true,
      blending:THREE.AdditiveBlending,depthWrite:false,opacity:0
    }));
    this.flash.scale.set(2.8,2.8,1);
    this.flash.visible=false;
    this.root.add(this.sparks,this.flash);
  }

  drawSparks(age,px){
    this.sparks.visible=!!this.contact && age>=0 && age<.45;
    this.flash.visible=!!this.contact && age>=0 && age<.16;
    if(!this.sparks.visible)return;
    const d=clamp(this.contact.d,-2.05,2.05);
    this.sparks.position.set(this.road.xAt(d)+lerp(px,this.contact.x,.5),.44,-d);
    this.sparks.material.opacity=1-smoothstep(age,.1,.45);
    if(this.flash.visible){
      this.flash.position.copy(this.sparks.position);
      this.flash.material.opacity=1-smoothstep(age,0,.16);
      const s=2.2+age*7;
      this.flash.scale.set(s,s,1);
    }
    for(let i=0;i<60;i++){
      const vx=Math.sin(i*9.2)*(6+(i%4)), vy=1.2+3.4*Math.abs(Math.cos(i*5.3));
      for(let j=0;j<2;j++){
        const t=Math.max(0,age-.022*j);
        let y=vy*t-5.5*t*t;
        if(y<0)y=Math.abs(y)*.38;
        this.points.setXYZ(i*2+j,vx*t,Math.max(-.41,y-.44)+.03,t*(3.5+i%11));
      }
    }
    this.points.needsUpdate=true;
  }

  finish(){
    if(this.done)return;
    this.done=true;
    motor(0);
    clearHUD();
    const run=this.run;
    const card=el('div','overlay film-end');
    card.append(el('div','overlay-title','АВАРИЯ'),
      el('div','overlay-score',String(run.score())),
      el('div','overlay-sub','РЕКОРД · '+run.best),
      el('div','overlay-sub',this.leader?'ОБГОНОВ БОТА · '+run.passes+'   /   МАКС · '+(run.topSpeed||0)+' км/ч':'МАКС · '+(run.topSpeed||0)+' км/ч   /   СЕРИЯ ×'+(run.topCombo||0)));
    if(run.runUnlocks?.length){
      card.append(el('div','unlock-banner','ОТКРЫТО: '+run.runUnlocks.slice(0,2).join(' · ')));
    }
    card.append(
      pillButton('rotate-ccw','ЗАНОВО',()=>this.restart()),
      pillButton('play','ПОВТОР',()=>this.play()),
      pillButton('house','В МЕНЮ',()=>this.game.start(this.game.menu)));
    document.getElementById('hud').append(card);
  }

  restart(){ this.game.start(this.run.mode); }
  resize(){ if(!this.done){this.update(0);this.game.lastScene=null;} }
  dispose(){
    motor(0);
    document.removeEventListener('visibilitychange',this.hide);
    this.keys.dispose();
    clearHUD();
  }
}
