import {prepareVehicles} from '../cars.js';
import {assignDriver,trafficPose} from '../traffic.js';
import {BAY_START} from '../route.js';
import {ENTRY} from '../tunnel.js';
import {touches} from '../weave.js';
import {Ride} from '../ride.js';
import {hasNewUnlock,profile} from '../profile.js';
import {GarageScene} from './GarageScene.js';
import {openDaily} from './DailyScene.js';
import {openModes,openProfile} from './ModesScene.js';
import {openDuo} from '../duo.js';
import {Scene} from '../scene.js';
import {clearHUD,radarDot} from '../hud.js';
import {haptic} from '../haptics.js';
import {el,loadBest,hasTouchScreen} from '../ui.js';
import {iconDataURI} from '../icons.js';
import {unlock,soundButton} from '../sound.js';
import {DriveScene} from './DriveScene.js';
import * as THREE from 'three';
import {softDiscTexture} from '../textures.js';
import {LANES} from '../highway.js';

function icon(name){
  const i=el('i');
  i.style.backgroundImage='url("'+iconDataURI(name)+'")';
  return i;
}

export class MenuScene extends Scene {
  create(){
    this.game.menu=MenuScene;
    this.cancelPreparation=prepareVehicles();
    const menu=el('main','cover');
    menu.innerHTML=`
      <header><div class="brand"><b></b><select class="start-zone" aria-label="Старт в одиночном заезде и с ботом">
        <option value="0">Старт · Город</option>
        <option value="${ENTRY-46}">Старт · Тоннель</option>
        <option value="${BAY_START-46}">Старт · Мост</option>
      </select>
        <select class="start-zone density" aria-label="Плотность трафика">
          <option value="0">Трафик · Редкий</option>
          <option value="1">Трафик · Норма</option>
          <option value="2">Трафик · Плотный</option>
        </select></div><div class="tools"></div></header>
      <section><h1>HIGHWAY<br><span>WEAVE</span></h1>
      <nav></nav></section>
      <footer><div class="weather"></div><small></small></footer>`;
    document.getElementById('hud').append(menu);
    const zone=menu.querySelector('.start-zone');
    const density=menu.querySelector('.density');
    if(this.game.density===undefined){
      let saved;
      try{saved=localStorage.getItem('hw.density')}catch{}
      this.game.density=['0','1','2'].includes(saved)?Number(saved):1;
    }
    density.value=String(this.game.density);
    density.onchange=()=>{
      this.game.density=Number(density.value);
      try{localStorage.setItem('hw.density',density.value)}catch{}
    };
    const link=location.hash.slice(1);
    if(link==='bridge'||link==='tunnel'){
      this.game.startOffset=(link==='bridge'?BAY_START:ENTRY)-46;
      history.replaceState(null,'',location.pathname+location.search);
    }
    zone.value=String(this.game.startOffset||0);
    zone.onchange=()=>{this.game.startOffset=Number(zone.value)};
    const tools=menu.querySelector('.tools');
    const best=el('div','record');
    best.append(icon('trophy'),el('span','',String(loadBest()).padStart(6,'0')));
    best.title='Лицензия водителя и рекорды';
    best.style.cursor='pointer';
    best.onclick=()=>openProfile();
    const profileBtn=el('button','tool');
    profileBtn.setAttribute('aria-label','Лицензия водителя');
    profileBtn.title='Лицензия водителя';
    profileBtn.append(icon('award'));
    profileBtn.onclick=()=>openProfile();
    tools.append(best,profileBtn,soundButton());
    if(document.fullscreenEnabled){
      const fs=el('button','tool');
      fs.setAttribute('aria-label','Полный экран');
      fs.append(icon('maximize'));
      fs.onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(()=>{});
      tools.append(fs);
    }
    const start=SceneClass=>{
      unlock();
      haptic('start');
      this.game.start(SceneClass);
    };
    const mode=(label,symbol,scene)=>{
      const b=el('button','mode');
      b.append(icon(symbol),el('span','',label),icon('chevrons-right'));
      b.onclick=()=>start(scene);
      menu.querySelector('nav').append(b);
    };
    const duo=el('button','mode');
    duo.append(icon('users'),el('span','','С другом'),icon('chevrons-right'));
    duo.onclick=()=>openDuo(this.game);
    menu.querySelector('nav').append(duo);
    mode('Заезд с ботом','car-front',FollowScene);
    mode('Одиночный заезд','flag',DriveScene);
    const extras=el('div','extras');
    for(const [name,symbol,action] of [['Трасса дня','calendar-days',()=>openDaily(this.game)],['Режимы','flame',()=>openModes(this.game)],['Гараж','swatch-book',()=>start(GarageScene)]]){
      const b=el('button','extra');
      b.append(icon(symbol),name);
      b.onclick=action;
      if(name==='Гараж'&&hasNewUnlock(profile()))b.classList.add('has-paint');
      extras.append(b);
    }
    menu.querySelector('nav').append(extras);
    const weather=menu.querySelector('.weather');
    const options=[['sunset','Закат',0],['moon','Ночь',4],['cloud-rain','Дождь',2],['moon','Ночной дождь',5],['shuffle','Авто',-1]];
    this.game.weather??=0;
    for(const [symbol,label,id] of options){
      const b=el('button','');
      b.append(icon(symbol),label);
      b.setAttribute('aria-pressed',id===this.game.weather);
      b.onclick=()=>{
        this.game.weather=id;
        for(const other of weather.children)other.setAttribute('aria-pressed',other===b);
      };
      weather.append(b);
    }
    menu.querySelector('small').textContent=hasTouchScreen()?'Веди пальцем — руль   ·   ⚡ — турбо':'A / D — руль   •   C — камера   •   Shift — нитро';
    this.onKey=e=>{
      if(!document.querySelector('.room') && !e.repeat && e.target===document.body && ['Space','Enter'].includes(e.code)){
        e.preventDefault();
        start(FollowScene);
      }
    };
    window.addEventListener('keydown',this.onKey);
    const code=new URLSearchParams(location.hash.slice(1)).get('room');
    if(code)openDuo(this.game,code);
    else if(location.hash.startsWith('#daily='))openDaily(this.game,new URLSearchParams(location.hash.slice(1)));
  }
  dispose(){
    this.cancelPreparation?.();
    window.removeEventListener('keydown',this.onKey);
    clearHUD();
  }
}
export class FollowScene extends DriveScene {
  get arcade(){return true}
  create() {
    super.create();
    this.leader = {ride:new Ride(),group:this.kit.make('coupe'), lateral:LANES[1], d:18};
    const paint=this.leader.group.getObjectByName('paint');
    if(paint){paint.material.color.setHex(0xffad09);paint.material.emissive.setHex(0x663000);}
    this.root.add(this.leader.group);
    const glow=new THREE.MeshBasicMaterial({map:softDiscTexture(),color:0xff2912,
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.65});
    for(const side of [-1,1]){
      const tail=new THREE.Mesh(new THREE.PlaneGeometry(1.05,.55),glow);
      tail.position.set(side*.59,.78,2.155);
      const streak=new THREE.Mesh(new THREE.PlaneGeometry(.72,3.8),glow);
      streak.rotation.x=-Math.PI/2;
      streak.position.set(side*.61,.046,2.85);
      this.leader.group.shell.add(tail);
      this.leader.group.add(streak);
    }
    this.leader.glow=glow;
    this.placeTrafficCar(this.leader);
    this.indicators = this.makeIndicators(this.leader.group.shell);
    this.signal = 0;
    this.mode = FollowScene;
    this.recordKey='hw-follow-best';
    this.best=loadBest(this.recordKey);
    this.bestEl.textContent='БОТ · '+this.best;
    this.route=[];
    this.exitLane=1;
    this.direction=1;
    this.hintEl.textContent='Держись за ботом для заряда нитро. Обгон +100';
    this.playerX=this.targetX=LANES[1];
    this.chain=0;
    this.passes=0;
    this.radar=el('div','hud-text radar');
    this.dot=el('b');
    this.you=el('em');
    this.radar.append(this.dot,this.you);
    document.getElementById('hud').append(this.radar);
    this.cue=el('div','hud-text cue');
    document.getElementById('hud').append(this.cue);
    this.wave(82);
    this.wave([212,182,172][this.game.density??1]);
  }

  // Amber lamps at all four corners: the bot announces every lane change,
  // the way the traffic around a real driver does.
  makeIndicators(group) {
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffa621, toneMapped: false });
    const glow = new THREE.MeshBasicMaterial({
      map: softDiscTexture(),
      color: 0xff9c2c,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const lampGeo = new THREE.BoxGeometry(0.18, 0.10, 0.045);
    const glowGeo = new THREE.PlaneGeometry(0.94, 0.76);
    const sides = { left: [], right: [] };
    for (const side of [-1, 1]) {
      const list = side < 0 ? sides.left : sides.right;
      for (const z of [2.103, -2.085]) {
        const mesh = new THREE.Mesh(lampGeo, lamp);
        mesh.position.set(side * 0.795, 0.68, z);
        group.add(mesh);
        list.push(mesh);

        const halo = new THREE.Mesh(glowGeo, glow);
        halo.position.set(side * 0.795, 0.68, z + Math.sign(z) * 0.035);
        if (z < 0) halo.rotation.y = Math.PI;
        group.add(halo);
        list.push(halo);
      }
    }
    return sides;
  }

  // ---- follow ------------------------------------------------------------

  // The bot follows the pack reference, with a clear exit in every wave.
  wave(d) {
    const from=this.exitLane;
    if(from===0 || from===3 || Math.random()<.21) this.direction*=-1;
    if(from===0) this.direction=1;
    if(from===3) this.direction=-1;
    const to=from+this.direction;
    this.exitLane=to;
    this.route.push({d,from,to});
    const rows=[];
    for(let i=0;i<4;i++) {
      if(i===to || (i!==from && Math.random()<[.88,.58,.13][this.game.density??1])) continue;
      rows.push({lane:i,offset:i===from?0:Math.random()*18-6});
    }
    this.planTraffic(rows,to,d);
    for(const row of rows){
      const {lane:i,offset}=row;
      const kind=i===from?'sedan':Math.random()<.3?'truck':'van';
      const car=this.traffic.find(c=>!c.express&&!c.active && c.kind===kind) || this.traffic.find(c=>!c.express&&!c.active);
      if(!car) continue;

      Object.assign(car,{active:true,d:d+offset,lateral:LANES[i],passed:false,nearMissed:false,smashed:false,smashT:0,worldSpeed:this.speed*.48});
      assignDriver(car,row);
      trafficPose(car,car.reference,Math.min(27,this.speed*.5),this.speed,this.time);
      car.group.rotation.set(0,0,0);
      car.group.visible=true;
      this.placeTrafficCar(car);
    }
  }

  updateHud(){
    super.updateHud();
    const label=this.passesLabel||'ОБГОНОВ · 0';
    if(this.coinsEl.textContent!==label)this.coinsEl.textContent=label;
  }

  spawn() {
    const last=this.route.at(-1);
    if(last.d<130) this.wave(last.d+[133,105,90][this.game.density??1]+Math.random()*36);
  }

  // Turbo comes from clean passes. Random pickups would contradict the route.
  spawnCoins() {}
  spawnPads() {}

  updateTraffic(dt) {
    // Limit closing speed so the driver still has time to read the road on boost.
    const relative=Math.min(27,this.speed*.5);
    for(const car of this.traffic) car.worldSpeed=this.speed-relative;
    for(const r of this.route) r.d-=relative*dt;
    const bot=this.leader;
    if(this.route[0].d < -15) this.route.shift();
    const row=this.route[0];
    const aligned=Math.abs(bot.lateral-this.playerX)<1.9;
    const oldGap=bot.d,oldX=bot.lateral;
    const turn=Math.sign(row.to-row.from);
    bot.rate??=0;
    bot.hold=Math.max(0,(bot.hold||0)-dt);
    const gap=14+1.6*Math.sin(this.time*.63)+.9*Math.sin(this.time*.29);
    const alongside=Math.abs(oldGap)<5;
    const returning=!!bot.returning;
    const clear=row.d>49 || row.d < -13;
    const laneOpen=!aligned && Math.abs(bot.lateral-this.targetX)>1.85;
    let goal=returning ? (bot.hold>0?-9:gap) : laneOpen?-10:gap;
    if(!alongside && (!laneOpen || !clear)){
      goal=returning?Math.min(goal,-6):Math.max(goal,7);
    }
    const sign=returning?1:-1;
    const target=alongside?sign*11:THREE.MathUtils.clamp((goal-bot.d)*1.12,-10,12);
    bot.rate+=THREE.MathUtils.clamp(target-bot.rate,-dt*9,dt*9);
    bot.d=THREE.MathUtils.clamp(oldGap+bot.rate*dt,-12,19);

    // Time the S curve from the available road. A monotonic phase prevents
    // the car steering back into its original lane when its speed changes.
    const lead=row.d-bot.d;
    const duration=1.18;
    const closing=Math.max(12,relative+Math.max(0,bot.rate));
    const early=returning && row.d>58 && (aligned || row.d<84);
    if(row.notice===undefined && (early || lead<15+closing*(duration+.58))){
      row.notice=this.time;
    }
    row.phase??=0;
    if(row.notice!==undefined && row.phase<1 && !alongside){
      const seconds=(lead-10)/closing;
      if(this.time-row.notice>.46 || seconds<duration){
        const rate=Math.min(1.7,Math.max(1/duration,(1-row.phase)/Math.max(.05,seconds)));
        row.phase=Math.min(1,row.phase+dt*rate);
      }
    }
    const u=row.phase;
    const x=THREE.MathUtils.lerp(LANES[row.from],LANES[row.to],u*u*u*(10+u*(6*u-15)));
    // Wait behind a bumper until the lane is fully open. Never move the player.
    if(!alongside && Math.abs(bot.d)<5){
      const crossing=u>0 && u<1;
      const shortGap=returning && ((u===0 && row.d<84) ||
        (u===1 && row.d<relative*1.95+10));
      const unsafe=shortGap || !clear || !laneOpen || crossing || Math.abs(x-this.playerX)<1.95;
      if(unsafe){
        bot.d=Math.sign(oldGap)*5;
        bot.rate=0;
      }
    }
    if(bot.d<-5 && !returning){
      bot.returning=true;
      bot.hold=1.05;
      this.passes++;
      this.bonus+=100;
      this.passUntil=this.time+1.6;
      this.passesLabel='ОБГОНОВ · '+this.passes;
      this.addTurbo(.18);
      this.flashScore();
    }
    if(returning && bot.d>10)bot.returning=false;
    const brake=bot.rate<-2 && target<bot.rate-.15;
    bot.glow.opacity+=( (brake?1:.42)-bot.glow.opacity)*-Math.expm1(-12*dt);
    this.botBrake??=bot.group.getObjectByName('brake');
    this.botBrake.visible=brake;
    this.signal=row.notice!==undefined && u<1 ? turn : 0;
    const lit=this.signal && (this.time-row.notice)%.68<.36;
    for(const mesh of this.indicators.left) mesh.visible=this.signal<0 && lit;
    for(const mesh of this.indicators.right) mesh.visible=this.signal>0 && lit;
    if(!row.scored && row.d<-4){
      row.scored=true;
      if(Math.abs(this.playerX-LANES[row.to])<1){
        this.chain++;
        this.bonus+=20*Math.min(this.chain,10);
        this.addTurbo(.09);
        this.flashScore();
      }else this.chain=0;
    }
    bot.waiting=bot.d<0?(bot.waiting||0)+dt:0;
    const passing=bot.returning && bot.d>-5 && bot.d<5 && Math.abs(x-LANES[row.to])<1.9;
    const cue=passing?'Пропусти бота':this.time<this.passUntil?'Обгон  +100':
      row.d>6 && row.d<54 ? (turn<0?'❮  ':'')+'Полоса '+(row.to+1)+(turn>0?'  ❯':''):
      bot.waiting>4?'Дай боту пройти':bot.d<0?'Бот сзади':this.chain?'В связке  ×'+this.chain:'';
    if(this.cue.textContent!==cue)this.cue.textContent=cue;
    radarDot(this.you,this.playerX,0,61);
    radarDot(this.dot,x,bot.d,61);
    bot.yaw??=0;
    const vx=(x-bot.lateral)/Math.max(dt,.001);
    bot.lateral=x;
    const yaw=Math.atan2(vx,Math.max(12,this.speed+bot.rate));
    bot.yaw+=(Math.max(-.19,Math.min(.19,yaw))-bot.yaw)*-Math.expm1(-13*dt);
    bot.ride.update(dt,vx,this.speed+bot.rate,this.cockpit.highway,bot.d);
    this.placeTrafficCar(bot);
    bot.group.rollWheels((this.speed+bot.rate)*dt);
    bot.group.rotation.y-=bot.yaw;
    bot.group.suspend(bot.ride.roll,bot.ride.pitch,bot.ride.steer);
    super.updateTraffic(dt);
    if(this.state==='playing'&&touches((this.beforeX??this.playerX)-oldX,this.playerX-bot.lateral,
      oldGap,bot.d,1.64,3.75,3.75))this.crash(bot);
  }


  restart() { this.game.start(FollowScene); }
}

