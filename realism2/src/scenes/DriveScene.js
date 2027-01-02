import {ExpressDriver} from '../expressDriver.js';
import {PassFeel,clearance} from '../passFeel.js';
import {WeaveTraffic,passChain,touches} from '../weave.js';
import {planPack,assignDriver,trafficPose} from '../traffic.js';
import {Steering} from '../steering.js';
import {Chase} from '../chase.js';
import {tunnelAt} from '../tunnel.js';
import {Spray} from '../spray.js';
import {Mileage,recordRun} from '../profile.js';
import {steerBody} from '../motion.js';
import {motor,soundButton,driveSound,effect,unlock} from '../sound.js';
// The run itself: four lanes of open road seen through the windscreen, traffic
// to weave through, weather that turns as you drive, and a crash that ends it.
//
// The driver sits at the origin. Everything ahead is measured in `d`, the
// distance down the road, and walks towards the car at the speed it is not
// doing itself.

import * as THREE from 'three';
import { Scene } from '../scene.js';
import { clearHUD, addButton, pulse, fillGauge } from '../hud.js';
import { haptic } from '../haptics.js';
import { LANES } from '../highway.js';
import { Cockpit } from '../cockpit.js';
import { VehicleKit } from '../cars.js';
import { Keys } from '../keys.js';
import { el, pillButton, hasTouchScreen, loadBest, saveBest } from '../ui.js';
import { boostPadTexture } from '../textures.js';
import { ReplayScene } from './ReplayScene.js';
import { ReplayRecorder } from '../replay.js';

const START_SPEED = 30; // metres per second when the run begins
const MAX_SPEED = 64;
const ACCEL = 0.55;     // speed gained per second of clean driving
const SPAWN_D = 150;
const PLAYER_NOSE = 2.0; // the front of the car, ahead of the driver's eye
const BOOST_SPEED = 1.45; // how much faster the car runs while turbo is on
const BOOST_MIN = 0.4;    // gauge needed to fire it

// One entry per kind of traffic. hitW / hitL are a forgiving half-box: a little
// smaller than the car looks, because a near miss should forgive more than the
// eye expects it to.
const TRAFFIC = {
  sedan: { count: 6, hitW: 0.8, hitL: 1.85, slow: 0.34, fast: 0.56 },
  van: { count: 4, hitW: 0.88, hitL: 2.1, slow: 0.3, fast: 0.46 },
  truck: { count: 3, hitW: 1.0, hitL: 3.5, slow: 0.26, fast: 0.38 }
};

export class DriveScene extends Scene {
  get arcade(){return this.constructor===DriveScene}
  get canSmash(){return !this.leader}

  create() {
    // Golden hour first; from there the weather drifts on its own.
    this.mileage=new Mileage();
    this.feel=new PassFeel();
    const weather=this.fixedWeather??this.game.weather;
    this.cockpit = new Cockpit(this.root, { weatherIndex: Math.max(0,weather), holdWeather: weather>=0, seed:this.seed });
    this.startOffset=this.arcade?(this.game.startOffset||0):0;
    if(this.startOffset)this.cockpit.highway.update(1,this.startOffset,this.cockpit.weather);
    this.kit = new VehicleKit(weather);
    this.kit.light=this.cockpit.highway.light;
    this.spray=new Spray(this.root);

    // The traffic pool. Cars are made once and reused: they share geometry and
    // materials, so disposing one would break the rest.
    this.traffic = [];
    this.pools = { sedan: [], van: [], truck: [] };
    for (const kind of Object.keys(TRAFFIC)) {
      const cfg = TRAFFIC[kind];
      for (let i = 0; i < cfg.count; i++) {
        const group = this.kit.make(kind);
        group.visible = false;
        this.root.add(group);
        const car = {
          kind, group,
          hitW: cfg.hitW, hitL: cfg.hitL, slow: cfg.slow, fast: cfg.fast,
          active: false, d: 0, lateral: 0, worldSpeed: 0, passed: false, nearMissed: false
        };
        this.traffic.push(car);
        this.pools[kind].push(car);
      }
    }

    if(this.arcade)this.express=new ExpressDriver(this);

    // Coins: one shared disc and rim, spun in place, reused from a small pool.
    this.coinGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.06, 20);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinRimGeo = new THREE.TorusGeometry(0.31, 0.045, 8, 24);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xffc63a, metalness: 0.85, roughness: 0.28, emissive: 0xff8a12, emissiveIntensity: 0.6
    });
    this.coinRimMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8 });
    this.coins = [];
    for (let i = 0; i < 20; i++) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(this.coinGeo, this.coinMat));
      group.add(new THREE.Mesh(this.coinRimGeo, this.coinRimMat));
      group.visible = false;
      this.root.add(group);
      this.coins.push({ group, active: false, d: 0, lateral: 0, spin: Math.random() * Math.PI * 2 });
    }
    this.coinTravel = 0;
    this.nextCoinGap = 70;
    this.coinCount = 0;
    this.shownCoins = -1;

    // Turbo: a gauge, glowing boost strips on the tarmac, and the streaks that
    // scream past the glass while it runs.
    this.turbo = this.arcade ? .45 : 0;
    this.combo=this.topCombo=this.closePasses=this.topSpeed=this.rainMeters=this.nightMeters=0;
    this.comboUntil=this.noticeUntil=0;
    this.section=-1;
    this.boostTime = 0;
    this.boostTotal = 1;
    this.boostBlend = 0;
    this.padTravel = 0;
    this.nextPadGap = 140;
    this.padMat = new THREE.MeshBasicMaterial({
      map: boostPadTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.padGeo = new THREE.PlaneGeometry(2.2, 6);
    this.padGeo.rotateX(-Math.PI / 2);
    this.pads = [];
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(this.padGeo, this.padMat);
      mesh.visible = false;
      this.root.add(mesh);
      this.pads.push({ mesh, active: false, d: 0, lateral: 0 });
    }

    this.streakMat = new THREE.MeshBasicMaterial({
      color: 0xcdf4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.streakGeo = new THREE.BoxGeometry(0.04, 0.04, 2.4);
    this.streaks=new THREE.InstancedMesh(this.streakGeo,this.streakMat,22);
    this.streaks.frustumCulled=false;
    this.streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const bars=this.streaks.instanceMatrix.array;
    for(let i=0;i<bars.length;i+=16){
      bars[i+12]=(Math.random()-.5)*14;
      bars[i+13]=.2+Math.random()*3.4;
      bars[i+14]=-2-Math.random()*70;
      bars[i+10]=.6+Math.random()*1.6;
    }
    this.streaks.visible = false;
    this.root.add(this.streaks);

    this.state = 'playing';
    this.time = 0;
    this.startSpeed ??= START_SPEED;
    this.maxSpeed ??= MAX_SPEED;
    this.accelRate ??= ACCEL;
    this.speed = this.startSpeed;
    this.baseSpeed = this.startSpeed;
    this.meters = 0;
    this.bonus = 0;
    this.playerX = LANES[1];
    this.playerVX = 0;
    this.targetX = this.playerX;

    this.best = loadBest(this.recordKey);
    this.recorder = new ReplayRecorder();
    this.mode = DriveScene;
    this.replayDelay = 0;
    this.shownScore = -1;
    this.shownKmh = -1;
    this.shownReady = false;
    this.shownBoost = false;
    this.overlay = null;
    this.pausedOverlay = null;

    this.onHide=()=>{
      if(document.hidden && this.state==='playing')this.togglePause();
    };
    document.addEventListener('visibilitychange',this.onHide);
    this.buildHud();

    // Steering by drag: anywhere on the road, relative to where the thumb came
    // down, so it can rest wherever it is comfortable.
    this.pointerId = null;
    this.steering=new Steering();
    this.canvas=this.game.renderer.domElement;
    this.chase=new Chase(this);
    if(this.arcade)this.hintEl.textContent=hasTouchScreen()?'Веди пальцем плавно · отпусти, чтобы держать курс':'A / D — руль · C — камера · Shift — нитро';
    this.rect = { width: 1, height: 1 };

    this.onPointerDown = (event) => this.pointerDown(event);
    this.onPointerMove = (event) => this.pointerMove(event);
    this.onPointerUp = (event) => this.pointerUp(event);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('lostpointercapture', this.onPointerUp);

    if(this.constructor===DriveScene){
      this.flow=new WeaveTraffic(Math.random,this.game.density);
      this.spawn();
    }
    this.keys = new Keys();
    this.keys.onPress(['KeyC'],()=>this.chase.toggle(this));
    this.keys.onPress(['Escape', 'KeyP'], () => this.togglePause());
    this.keys.onPress(['KeyR'], () => { if (this.state === 'over') this.restart(); });
    this.keys.onPress(['Space', 'Enter'], () => { if (this.state === 'over') this.restart(); });
    this.keys.onPress(['ShiftLeft', 'ShiftRight', 'KeyF'], () => this.startBoost());
  }

  buildHud() {
    const hud = document.getElementById('hud');

    this.scoreEl = el('div', 'hud-text score', '0');
    this.speedEl = el('div', 'hud-text speed', '0 км/ч');
    this.bestEl = el('div', 'hud-text best', this.best > 0 ? `РЕКОРД · ${this.best}` : '');
    this.coinsEl = el('div', 'hud-text coins', '');
    this.turboBar = el('div', 'turbo-bar');
    this.turboFill = el('div', 'turbo-fill');
    this.turboBar.appendChild(this.turboFill);
    this.hintEl = el(
      'div',
      'hud-text hint',
      hasTouchScreen()
        ? 'Веди пальцем по трассе · молния — турбо'
        : 'A / D и ← → — руль · Shift — турбо'
    );
    hud.append(this.scoreEl, this.speedEl, this.bestEl, this.coinsEl, this.turboBar, this.hintEl);

    if(this.arcade){
      this.notice=el('div','hud-text maneuver');
      this.nitro=el('div','hud-text nitro');
      this.turboBar.classList.add('arcade-gauge');
      this.edge=el('div','hud-text surge');
      this.blind=el('div','hud-text blind-spot');
      this.blind.setAttribute('aria-hidden','true');
      hud.append(this.edge,this.notice,this.nitro,this.blind);
    }
    this.cameraButton=addButton({
      icon:'camera',label:'Сменить камеру',onPress:()=>this.chase.toggle(this),
      style:{position:'absolute',top:'calc(env(safe-area-inset-top) + 77px)',right:'calc(env(safe-area-inset-right) + 14px)'}
    });
    this.pauseButton = addButton({
      icon: 'pause',
      label: 'Пауза',
      onPress: () => this.togglePause(),
      style: {
        position: 'absolute',
        top: 'calc(env(safe-area-inset-top) + 14px)',
        right: 'calc(env(safe-area-inset-right) + 14px)'
      }
    });

    this.boostButton = addButton({
      icon: 'zap',
      label: 'Турбо',
      onPress: () => this.startBoost(),
      style: {
        position: 'absolute',
        right: 'calc(env(safe-area-inset-right) + 16px)',
        bottom: 'calc(env(safe-area-inset-bottom) + 18px)'
      }
    });
  }

  // ---- input ------------------------------------------------------------

  pointerDown(event) {
    if (this.state !== 'playing' || this.pointerId !== null) return;
    this.pointerId = event.pointerId;
    this.canvas.setPointerCapture(event.pointerId);
    this.steering.begin(event.clientX,this.rect.width);
    if (this.hintEl) {
      this.hintEl.remove();
      this.hintEl = null;
    }
  }

  pointerMove(event) {
    if (event.pointerId !== this.pointerId || this.state !== 'playing') return;
    this.targetX=this.steering.drag(this.targetX,event.clientX);
  }

  pointerUp(event) {
    if(event.pointerId!==this.pointerId)return;
    this.pointerId=null;
    if(event.type==='pointerup')this.targetX=this.steering.drag(this.targetX,event.clientX);
  }

  // ---- loop -------------------------------------------------------------

  update(dt) {
    if (this.state === 'paused') return;

    if (this.state === 'over') {
      this.updateWreck(dt);
      return;
    }

    this.time += dt;
    this.advanceBaseSpeed(dt);
    this.updateBoost(dt);
    this.speed = this.baseSpeed * (1 + (BOOST_SPEED - 1) * this.boostBlend);
    this.topSpeed=Math.max(this.topSpeed||0,Math.round(this.speed*3.6));
    this.meters += this.speed * dt;
    const weatherNow=this.cockpit.weather.current;
    if(weatherNow.rain>.3)this.rainMeters+=this.speed*dt;
    if(weatherNow.night>.7)this.nightMeters+=this.speed*dt;
    this.mileage.track(this.meters);

    this.beforeX=this.playerX;
    const lean = this.steer(dt);
    if(this.arcade){
      const section=tunnelAt(this.startOffset+this.meters);
      if(section>=0&&section!==this.section){
        this.noticeUntil=this.time+1.6;
        this.notice.classList.remove('precision');
        this.notice.textContent='Тоннель · за близкий обгон ×2';
      }
      this.section=section;
    }
    // Resolve the bend for this frame before positioning any car, token
    // or pad. Otherwise each rendered position trails its collider by dt.
    this.cockpit.update(dt,this.speed,this.game.camera,this.playerX,lean,
      Math.min(1.15,this.speed/MAX_SPEED),this.boostBlend);
    this.updateTraffic(dt);

    if (this.state === 'playing') {
      if(this.arcade)this.draft(dt);
      this.spawn(dt);
      this.spawnCoins(dt);
      this.updateCoins(dt);
      this.spawnPads(dt);
      this.updatePads(dt);
      this.updateHud();
    }

    if(this.state==='playing'){
      this.updateOpponent?.(dt);
    }
    if(this.state==='playing'){
      this.feel.update(this,dt);
      driveSound(this);
    }
    if(this.state==='result')return;
    this.chase.update(this,dt);
    this.spray.update(this,this.time,this.chase.car);
    if(this.replayEnabled!==false)this.recorder.record(this);
  }

  draft(dt){
    const inWake=c=>c.d>9 && c.d<34 && Math.abs(c.lateral-this.playerX)<.85;
    const wake=!this.boostTime && this.turbo<1 &&
      ((this.leader&&inWake(this.leader))||this.traffic.some(c=>c.active&&!c.smashed&&inWake(c)));
    if(wake)this.addTurbo(dt*(this.leader ? .14 : .24));
    if(this.time>=this.noticeUntil){
      const label=wake?'Слипстрим  ·  +нитро':this.combo>1&&this.time<this.comboUntil?'Серия ×'+this.combo:'';
      if(this.notice.textContent!==label){
        this.notice.classList.remove('precision');
        this.notice.textContent=label;
      }
    }
  }

  closePass(x,side,gap=Infinity){
    const mult=this.section>=0?2:1;
    const precise=gap>=0&&gap<=.36;
    // Two bumpers in one gap are one manoeuvre, not two multipliers.
    if(this.lastPass&&this.time-this.lastPass.time<.82&&Math.abs(x-this.lastPass.x)<1.55){
      const pair=this.time-this.lastPass.time<.44&&side!==this.lastPass.side&&
        gap<=1.05&&this.lastPass.gap<=1.05&&!this.lastPass.pair;
      const bonus=(pair?100:25)*mult;
      this.bonus+=bonus;
      if(pair){
        this.lastPass.pair=true;
        this.addTurbo(.08);
        this.showPass('Между двух',this.lastPass.reward+bonus,true);
      }
      this.closePasses++;
      return;
    }
    const pass=passChain(this.lastPass,this.time,x,side);
    this.lastPass=pass;
    this.combo=pass.count;
    this.comboUntil=this.time+4;
    this.topCombo=Math.max(this.combo,this.topCombo);
    this.closePasses++;
    const reward=(25*this.combo+(pass.crossed?50:0)+(precise?50:0))*mult;
    pass.gap=gap;
    pass.reward=reward;
    if(pass.crossed)this.addTurbo(.08);
    this.bonus+=reward;
    const label=precise?'Идеально':pass.crossed?'Шашки':this.combo>1?'Серия':'Вплотную';
    this.showPass(label,reward,precise);
  }

  showPass(label,reward,gold){
    this.noticeUntil=this.time+.95;
    this.notice.classList.toggle('precision',gold);
    this.notice.textContent=label+(this.combo>1?' ×'+this.combo:'')+'  +'+reward;
    pulse(this.notice,'pop');
  }

  advanceBaseSpeed(){
    this.baseSpeed = Math.min(this.maxSpeed, this.startSpeed + this.time * this.accelRate);
  }

  // ---- turbo ------------------------------------------------------------

  startBoost() {
    if (this.state !== 'playing' || this.boostTime > 0 || this.turbo < BOOST_MIN) return;
    this.boostTime = 1.6 + (this.turbo >= 1 ? 0.4 : 0);
    this.boostTotal = this.boostTime;
    this.turbo = 0;
    haptic('turbo');
    this.cockpit.jolt(0.3);
  }

  addTurbo(amount) {
    this.turbo = Math.min(1, this.turbo + amount);
  }

  updateBoost(dt) {
    if (this.boostTime > 0) this.boostTime = Math.max(0, this.boostTime - dt);
    const target = this.boostTime > 0 ? 1 : 0;
    this.boostBlend += (target - this.boostBlend) * (1 - Math.exp(-dt * 9));

    // Speed streaks: only alive while the boost is on, streaking behind.
    this.streakMat.opacity = Math.min(0.55, this.boostBlend * 0.55);
    this.streaks.visible = this.streakMat.opacity > 0.02;
    if (this.streaks.visible) {
      const travel = this.speed * dt * 1.3;
      const bars=this.streaks.instanceMatrix.array;
      for(let i=0;i<bars.length;i+=16){
        bars[i+14]+=travel*(.6+bars[i+10]*.5);
        if(bars[i+14]>2){
          bars[i+14]=-60-Math.random()*30;
          bars[i+12]=(Math.random()-.5)*14;
          bars[i+13]=.2+Math.random()*3.4;
        }
      }
      this.streaks.instanceMatrix.needsUpdate=true;
    }
  }

  spawnPads(dt) {
    this.padTravel += this.speed * dt;
    if (this.padTravel < this.nextPadGap) return;
    this.padTravel = 0;
    this.nextPadGap = 150 + Math.random() * 110;

    const pad = this.pads.find((p) => !p.active);
    if (!pad) return;
    const lateral = LANES[Math.floor(Math.random() * LANES.length)];
    const d = 130 + Math.random() * 20;
    const blocked = this.traffic.some(
      (car) => car.active && Math.abs(car.lateral - lateral) < 1.8 && Math.abs(car.d - d) < car.hitL + 5
    );
    if (blocked) return;
    pad.active = true;
    pad.d = d;
    pad.lateral = lateral;
    pad.mesh.visible = true;
    this.placePad(pad);
  }

  placePad(pad) {
    const road = this.cockpit.highway;
    pad.mesh.position.set(road.xAt(pad.d) + pad.lateral, 0.025, -pad.d);
    pad.mesh.rotation.y = -Math.atan(road.slopeAt(pad.d));
  }

  updatePads(dt) {
    for (const pad of this.pads) {
      if (!pad.active) continue;
      const before=pad.d;
      pad.d-=this.speed*dt;
      if(touches((this.beforeX??this.playerX)-pad.lateral,this.playerX-pad.lateral,
          before,pad.d,1.15,PLAYER_NOSE+0.8,1.6)){
        pad.active = false;
        pad.mesh.visible = false;
        this.addTurbo(0.5);
        haptic('charge');
        effect('charge');
        this.flashScore();
      }else if(pad.d< -6){
        pad.active=pad.mesh.visible=false;
      }else this.placePad(pad);
    }
  }

  /// Returns how hard the car is steering, -1..1.
  steer(dt) {
    this.targetX=this.steering.step(this.targetX,this.keys.axisX,dt);
    steerBody(this,dt,this.boostBlend);
    return this.playerVX/8;
  }

  placeTrafficCar(car) {
    const road = this.cockpit.highway;
    const x = road.xAt(car.d) + car.lateral;
    car.group.position.set(x, 0, -car.d);
    car.group.rotation.y = -Math.atan(road.slopeAt(car.d));
  }

  updateTraffic(dt) {
    const cruise=this.flow?.advance(this.speed,dt);
    this.express?.start(this);
    for (const car of this.traffic) {
      if (!car.active) continue;

      const before=car.d,previousX=car.lateral;
      car.beforeD=before;
      if(car.express&&!car.smashed){
        if(this.express.move(this,dt,this.flow?this.speed-cruise:Math.min(27,this.speed*.5))){
          this.release(car);
          continue;
        }
      }else if(car.plan&&!car.smashed){
        const closing=this.speed-(cruise??car.worldSpeed);
        car.reference-=closing*dt;
        trafficPose(car,car.reference,closing,this.speed,this.time);
      }else car.d-=(this.speed-car.worldSpeed)*dt;
      this.placeTrafficCar(car);
      car.group.rotation.y-=car.yaw||0;
      if(car.d<110)car.group.rollWheels(car.worldSpeed*dt);

      // A car clattered aside by the boost: thrown clear, tilted, then gone.
      if (car.smashed) {
        car.smashT += dt;
        car.lateral += car.smashDir * dt * 6;
        car.group.position.x=this.cockpit.highway.xAt(car.d)+car.lateral;
        car.group.position.y = Math.abs(Math.sin(car.smashT * 5)) * 0.5;
        car.group.rotation.z = car.smashDir * car.smashT * 4;
        if (car.smashT > 0.5) this.release(car);
        continue;
      }

      if (car.d < -8&&!car.express) {
        this.release(car);
        continue;
      }

      if(this.state!=='playing')continue;
      const dx = Math.abs(car.lateral - this.playerX);
      const along = car.d;
      if (touches((this.beforeX??this.playerX)-previousX,this.playerX-car.lateral,
          before,along,.72+car.hitW,car.hitL+PLAYER_NOSE,car.hitL+.5)) {
        if (this.canSmash && this.boostTime > 0 && !car.smashed) {
          car.smashed = true;
          car.smashT = 0;
          car.smashDir = car.lateral >= this.playerX ? 1 : -1;
          this.bonus += 30;
          this.addTurbo(0.12);
          haptic('smash');
          effect('smash');
          this.cockpit.jolt(0.32);
          this.flashScore();
          continue;
        } else {
          this.crash(car);
          // Keep the remaining cars advancing in the impact frame.
          continue;
        }
      }

      if(this.arcade&&before>0&&along<=0){
        // Measure clearance when the centres line up, even on a slow frame.
        const fraction=before/(before-along);
        const x0=this.beforeX??this.playerX;
        const x=x0+(this.playerX-x0)*fraction;
        const lateral=previousX+(car.lateral-previousX)*fraction;
        car.passGap=clearance(car,x,lateral);
        car.passX=x;
        car.passSide=Math.sign(x-lateral);
        car.nearMissed=car.passGap>=0&&Math.abs(x-lateral)<3;
      }else if(!this.arcade&&!car.nearMissed&&Math.abs(along)<2.2&&dx<3){
        car.nearMissed=true;
        this.closePasses++;
        this.bonus+=25;
        this.flashScore();
      }

      if (!car.passed && along < -4 && (!car.express||car.progress>94&&!car.yielding)) {
        car.passed = true;
        this.bonus += 10;
        if(this.arcade&&car.nearMissed){
          this.closePass(car.passX,car.passSide,car.passGap);
          this.addTurbo(.12);
          this.flashScore();
        }
      }
    }
  }

  spawn() {
    while(this.flow.distance<=SPAWN_D){
      const {d,rows,to}=this.flow.next(this.speed);
      this.planTraffic(rows,to,d);
      for(const row of rows)this.placeTraffic(row.lane,d+row.offset,row);
    }
  }

  planTraffic(rows,to,d){
    const reserved=this.express.reserve(rows,to,this.time);
    planPack(rows,d,Math.random,reserved);
    for(const row of rows){
      row.exit=to;
      const x=LANES[row.lane];
      const slower=this.traffic.some(c=>c.active&&!c.express&&c.d>0&&d-c.d<94&&
        (c.plan?.lane===row.lane||Math.abs(c.lateral-x)<1.9)&&c.kind!=='sedan');
      if(slower||row.start!==row.lane&&Math.random()<.45)row.reaction=3+Math.random()*2.5;
    }
  }

  placeTraffic(laneIndex,distance,row={lane:laneIndex,start:laneIndex}) {
    const roll = Math.random();
    const kind = roll < .72-.11*laneIndex ? 'sedan' : roll < .96-.11*laneIndex ? 'van' : 'truck';

    let car = this.pools[kind].find((c) => !c.active);
    if (!car) car = this.traffic.find((c) => !c.express&&!c.active);
    if (!car) return;

    car.d=distance;
    assignDriver(car,row);
    trafficPose(car,distance,Math.min(38,this.speed*.54),this.speed,this.time);
    for(const c of this.coins){
      if(c.active&&Math.abs(c.lateral-car.lateral)<1.4&&Math.abs(c.d-car.d)<car.hitL+3){
        c.active=c.group.visible=false;
      }
    }
    car.active = true;
    car.passed = false;
    car.nearMissed = false;
    car.smashed = false;
    car.smashT = 0;
    car.group.rotation.set(0, 0, 0);

    car.group.visible = true;
    this.placeTrafficCar(car);
  }

  release(car) {
    car.active = false;
    car.plan=null;
    car.yaw=0;
    car.group.signal(0);
    car.group.brake(false);
    car.group.visible = false;
  }

  // ---- coins ------------------------------------------------------------

  spawnCoins(dt) {
    this.coinTravel += this.speed * dt;
    if (this.coinTravel < this.nextCoinGap) return;
    this.coinTravel = 0;
    this.nextCoinGap = 70 + Math.random() * 60;

    const lateral = LANES[Math.floor(Math.random() * LANES.length)];
    const start = 120 + Math.random() * 20;
    const count = 4 + Math.floor(Math.random() * 3);

    for (let i = 0; i < count; i++) {
      const d = start + i * 7;
      // Never put a coin where a car already stands, or right against one.
      const blocked = this.traffic.some(
        (car) => car.active && Math.abs(car.lateral - lateral) < 1.7 && Math.abs(car.d - d) < car.hitL + 3
      );
      if (blocked) continue;
      const coin = this.coins.find((c) => !c.active);
      if (!coin) return;
      coin.active = true;
      coin.d = d;
      coin.lateral = lateral;
      coin.group.visible = true;
      this.placeCoin(coin);
    }
  }

  placeCoin(coin) {
    const road = this.cockpit.highway;
    coin.group.position.set(road.xAt(coin.d) + coin.lateral, 0.62, -coin.d);
    coin.group.rotation.y = coin.spin;
  }

  updateCoins(dt) {
    for (const coin of this.coins) {
      if (!coin.active) continue;
      const before=coin.d;
      coin.spin+=dt*3.4;
      coin.d-=this.speed*dt;
      if(touches((this.beforeX??this.playerX)-coin.lateral,this.playerX-coin.lateral,
          before,coin.d,.85,PLAYER_NOSE+0.4,1.2)){
        coin.active = false;
        coin.group.visible = false;
        this.coinCount++;
        effect('coin');
        this.bonus += 5;
        haptic('tick');
        this.flashScore();
        this.flashCoins();
      }else if(coin.d< -6){
        coin.active=coin.group.visible=false;
      }else this.placeCoin(coin);
    }
  }

  // ---- crash, pause, restart --------------------------------------------

  crash(other) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.struck=other;
    // The forgiving gameplay boxes are smaller than the rendered bodywork.
    // Resolve the shallowest penetration before recording the contact pose.
    if(other){
      const length=2.08+({sedan:2.08,van:2.28,truck:4.03}[other.kind]||2.14);
      const width=.94+({sedan:.93,van:1,truck:1.14}[other.kind]||.94);
      const side=other.lateral-this.playerX;
      if(length-Math.abs(other.d) < width-Math.abs(side) || Math.abs(side)<.5){
        other.d=Math.sign(other.d||1)*length;
        this.contactEnd=Math.sign(other.d);
      }else{
        other.lateral=this.playerX+Math.sign(side)*width;
      }
      this.placeTrafficCar(other);
    }
    const rival=this.leader||this.opponent;
    if(rival)rival.wreckSpeed=this.speed+(rival.rate||0);
    motor(0);
    haptic('impact');
    effect('impact');
    this.cockpit.hit(0.55);
    this.blind?.classList.remove('left','right');
    this.pointerId = null;
    // The boost dies with the car.
    this.boostTime = 0;
    this.boostBlend = 0;
    this.turbo = 0;
    this.streakMat.opacity = 0;
    this.streaks.visible = false;
    fillGauge(this.turboFill,0);
    this.turboBar.classList.remove('boosting');
    this.boostButton.classList.remove('ready');
    if (this.hintEl) {
      this.hintEl.remove();
      this.hintEl = null;
    }

    this.mileage.track(this.meters,true);
    this.runUnlocks=recordRun({topSpeed:this.topSpeed||0,topCombo:this.topCombo||0,closePasses:this.closePasses||0,rainMeters:this.rainMeters||0,nightMeters:this.nightMeters||0})||[];
    const score = this.score();
    if (score > this.best) {
      this.best = score;
      saveBest(score,this.recordKey);
    }

    this.replayDelay = 0.5;
  }

  separationSpeed(car,speed){
    const relative=speed-this.speed;
    if(car!==this.struck || !this.contactEnd)return relative;
    // The struck bumper cannot pass through the player's car as it slows.
    return this.contactEnd*Math.max(1.2,this.contactEnd*relative);
  }

  updateWreck(dt) {
    this.time+=dt;
    this.speed *= Math.exp(-dt * 2.4);
    if (this.speed < 0.2) this.speed = 0;
    this.cockpit.update(dt,this.speed,this.game.camera,this.playerX,0,0);

    for (const car of this.traffic) {
      if (!car.active) continue;
      car.d += this.separationSpeed(car,car.worldSpeed)*dt;
      this.placeTrafficCar(car);
      car.group.rotation.y-=car.yaw||0;
      car.group.rollWheels(car.worldSpeed*dt);
      if (car.d < -8) this.release(car);
    }

    const rival=this.leader||this.opponent;
    if(rival){
      rival.d+=this.separationSpeed(rival,rival.wreckSpeed)*dt;
      this.placeTrafficCar(rival);
      rival.group.rotation.y-=rival.yaw||0;
      rival.group.rollWheels(rival.wreckSpeed*dt);
    }
    for(const pool of [this.coins,this.pads]){
      for(const item of pool)if(item.active){
        item.d-=this.speed*dt;
        if(item.group)this.placeCoin(item);
        else this.placePad(item);
      }
    }

    this.chase.update(this,dt);
    this.spray.update(this,this.time,this.chase.car);
    if(this.replayEnabled!==false)this.recorder.record(this);

    // A beat of the impact first, then the replay takes over the screen.
    if (this.replayDelay > 0) {
      this.replayDelay -= dt;
      if (this.replayDelay <= 0) {
        this.game.start(ReplayScene,this);
      }
    }
  }

  togglePause() {
    if (this.state === 'playing') {
      this.mileage.track(this.meters,true);
      this.state = 'paused';
      motor(0);
      this.pointerId = null;
      this.pausedOverlay = el('div', 'overlay');
      this.pausedOverlay.append(
        el('div', 'overlay-title small', 'ПАУЗА'),
        el('div','overlay-sub',Math.floor(this.meters)+' м  ·  '+this.score()+' очк.'),
        pillButton('play', 'ДАЛЬШЕ', () => this.togglePause()),
        pillButton('house', 'В МЕНЮ', () => this.game.start(this.game.menu)),
        soundButton()
      );
      document.getElementById('hud').appendChild(this.pausedOverlay);
    } else if (this.state === 'paused') {
      unlock();
      this.state = 'playing';
      if (this.pausedOverlay) {
        this.pausedOverlay.remove();
        this.pausedOverlay = null;
      }
    }
  }

  restart() {
    this.game.start(this.mode || DriveScene);
  }

  // ---- presentation -----------------------------------------------------

  score() {
    return Math.floor(this.meters) + this.bonus;
  }

  updateHud() {
    const score = this.score();
    if (score !== this.shownScore) {
      this.shownScore = score;
      this.scoreEl.textContent = String(score);
    }

    const kmh = Math.round(this.speed * 3.6);
    if (kmh !== this.shownKmh) {
      this.shownKmh = kmh;
      this.speedEl.textContent = `${kmh} км/ч`;
    }

    if (this.coinCount !== this.shownCoins) {
      this.shownCoins = this.coinCount;
      this.coinsEl.textContent = this.coinCount > 0 ? `МОНЕТЫ · ${this.coinCount}` : '';
    }

    const gauge = this.boostTime > 0 ? this.boostTime / this.boostTotal : this.turbo;
    fillGauge(this.turboFill,gauge*100);

    const boosting = this.boostTime > 0;
    if(this.arcade){
      const fast=this.express.car;
      const warning=fast.active&&!fast.smashed&&!fast.yielding&&fast.d<4&&fast.progress<56;
      const side=warning?(fast.lateral<this.playerX?-1:1):0;
      if(side!==this.warningSide){
        this.warningSide=side;
        this.cockpit.blindLeft=side<0;
        this.blind.classList.toggle('left',side<0);
        this.blind.classList.toggle('right',side>0);
      }
      const label=boosting?'НИТРО '+this.boostTime.toFixed(1)+' с':this.turbo>=1?'МАКС. НИТРО':
        this.turbo>=BOOST_MIN?'НИТРО ГОТОВО':'НИТРО '+Math.floor(100*this.turbo)+'%';
      if(this.nitro.textContent!==label)this.nitro.textContent=label;
      if(boosting!==this.shownBoost){
        this.edge.classList.toggle('on',boosting);
        this.nitro.classList.toggle('on',boosting);
      }
    }
    if (boosting !== this.shownBoost) {
      this.shownBoost = boosting;
      this.turboBar.classList.toggle('boosting', boosting);
    }

    const ready = !boosting && this.turbo >= BOOST_MIN;
    if (ready !== this.shownReady) {
      this.shownReady = ready;
      this.boostButton.classList.toggle('ready', ready);
    }

    if (this.hintEl && this.time > 7) {
      this.hintEl.remove();
      this.hintEl = null;
    }
  }

  flashScore() {
    pulse(this.scoreEl,'flash');
  }

  flashCoins() {
    pulse(this.coinsEl,'flash');
  }

  resize(width, height) {
    this.cockpit.resize(this.game.camera, width, height);
    this.rect.width = width;
    this.rect.height = height;
  }

  dispose() {
    this.mileage.track(this.meters,true);
    motor(0);
    document.removeEventListener('visibilitychange',this.onHide);
    this.keys.dispose();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('lostpointercapture', this.onPointerUp);
    clearHUD();
  }
}
