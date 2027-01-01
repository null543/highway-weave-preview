import * as THREE from 'three';
import { DriveScene } from './DriveScene.js';
import { WeaveTraffic, touches } from '../weave.js';
import { LANES } from '../highway.js';
import { Ride } from '../ride.js';
import { softDiscTexture } from '../textures.js';
import { el, loadBest, saveBest } from '../ui.js';
import { profile, recordRun, challenges, rankProgress } from '../profile.js';
import { unlock, motor, effect } from '../sound.js';
import { haptic } from '../haptics.js';
import { iconDataURI } from '../icons.js';

function setText(node,value){
  if(node.textContent!==value)node.textContent=value;
}

function fill(node,percent){
  const width=Math.round(percent)+'%';
  if(node.style.width!==width)node.style.width=width;
}

function checkpointBanner() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#071224';
  g.fillRect(0, 0, 512, 96);
  g.strokeStyle = '#38ebff';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 506, 90);
  g.fillStyle = '#ffcb47';
  g.font = 'bold 38px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('CHECKPOINT  •  C1', 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGate(root) {
  const group = new THREE.Group();
  const pylonMat = new THREE.MeshBasicMaterial({ color: 0x38ebff, transparent: true, opacity: 0.94, fog: false });
  const barMat = new THREE.MeshBasicMaterial({ map: checkpointBanner(), side: THREE.DoubleSide, fog: false });
  const stripMat = new THREE.MeshBasicMaterial({
    color: 0xffcb47,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  const topLedMat = new THREE.MeshBasicMaterial({ color: 0x38ebff, fog: false });
  const glowMat = new THREE.MeshBasicMaterial({
    map: softDiscTexture(),
    color: 0x38ebff,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false
  });
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.8, 0.32), pylonMat);
    pylon.position.set(side * 5.3, 3.4, 0);
    group.add(pylon);
    const pillarGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 7.2), glowMat);
    pillarGlow.position.set(side * 5.3, 3.6, 0.16);
    group.add(pillarGlow);
  }
  const topLed = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.24, 0.26), topLedMat);
  topLed.position.set(0, 7.85, 0);
  group.add(topLed);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 2.0), barMat);
  banner.position.set(0, 6.7, 0);
  group.add(banner);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.1).rotateX(-Math.PI / 2), stripMat);
  strip.position.set(0, 0.03, 0);
  group.add(strip);
  group.visible = false;
  root.add(group);
  return group;
}

function resultCard({ label, title, main, sub, onRetry, onMenu }) {
  const layer = el('div', 'room');
  const box = el('section', 'room-card daily');
  const retry = el('button', 'duo-button primary', 'Ещё заезд');
  retry.onclick = onRetry;
  const menu = el('button', 'duo-button quiet', 'В меню');
  menu.onclick = onMenu;
  box.append(
    el('strong', 'daily-label', label),
    el('h2', '', title),
    el('strong', 'room-number', main),
    el('p', '', sub),
    retry,
    menu
  );
  layer.append(box);
  document.getElementById('hud').append(layer);
}

// Mode 1: C1 Checkpoints (sector time-attack with glowing 3D portal).
export class TimeAttackScene extends DriveScene {
  get arcade() { return true; }

  create() {
    this.startSpeed = 38;
    this.maxSpeed = 72;
    this.accelRate = 0.72;
    this.recordKey = 'hw-timeattack-best';
    super.create();
    this.mode = TimeAttackScene;
    this.flow = new WeaveTraffic(Math.random, this.game.density ?? 1);
    this.spawn();
    this.sector = 0;
    this.sectorStart = 0;
    this.sectorLength = 750;
    this.nextCheckpoint = this.sectorLength;
    this.timeLeft = 22;
    this.shownWarn = -1;
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'ЧЕКПОИНТЫ · ' + this.best;
    this.hintEl.textContent = 'Успей к контрольной точке · обгоны дают нитро';
    this.gate = makeGate(this.root);
    this.cpHud = el('div', 'hud-text duel-hud checkpoint-hud');
    this.cpTitle = el('div', 'duel-title', `СЕКТОР 1 · ${this.nextCheckpoint} м · ${this.timeLeft.toFixed(1)} с`);
    const cpBar = el('div', 'cp-bar');
    this.cpFill = el('div', 'cp-fill');
    this.cpFill.style.width = '0%';
    cpBar.append(this.cpFill);
    this.coinsEl.style.display = 'none';
    this.cpHud.append(this.cpTitle, cpBar);
    document.getElementById('hud').append(this.cpHud);
  }

  spawnCoins() {}

  update(dt) {
    if (this.state === 'result') return;
    if (this.state !== 'playing') {
      super.update(dt);
      return;
    }
    // Resolve the deadline inside the frame. Only a checkpoint actually
    // reached before expiry can extend the run.
    if(this.timeLeft<dt){
      const remaining=dt-this.timeLeft,sector=this.sector;
      if(this.timeLeft<=0){this.finishTimeUp();return}
      this.advanceTimed(this.timeLeft);
      if(this.state==='playing'&&sector!==this.sector)this.advanceTimed(remaining);
      return;
    }
    this.advanceTimed(dt);
  }

  advanceTimed(dt){
    super.update(dt);
    if (this.state !== 'playing') return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.meters >= this.nextCheckpoint) {
      this.sector++;
      const gain = Math.max(13, 18 - Math.floor(this.sector / 2));
      this.timeLeft += gain;
      this.sectorStart = this.nextCheckpoint;
      this.sectorLength = Math.min(1150, 820 + this.sector * 60);
      this.nextCheckpoint += this.sectorLength;
      const bonus = 250 * this.sector;
      this.bonus += bonus;
      this.addTurbo(0.35);
      haptic('charge');
      effect('charge');
      this.flashScore();
      this.showPass(`СЕКТОР ${this.sector} · +${gain} с`, bonus, true);
    }

    const d = this.nextCheckpoint - this.meters;
    const show = d > -8 && d < 420;
    this.gate.visible = show;
    if (show) {
      const road = this.cockpit.highway;
      this.gate.position.set(road.xAt(d), 0, -d);
      this.gate.rotation.y = -Math.atan(road.slopeAt(d));
    }

    const progress = THREE.MathUtils.clamp((this.meters - this.sectorStart) / Math.max(1, this.sectorLength), 0, 1);
    fill(this.cpFill,progress * 100);
    if (this.cpTitle) {
      setText(this.cpTitle,`СЕКТОР ${this.sector + 1} · ${Math.max(0, Math.round(d))} м · ${this.timeLeft.toFixed(1)} с`);
    }

    const secLeft = Math.ceil(this.timeLeft);
    if (secLeft <= 5 && secLeft > 0 && secLeft !== this.shownWarn) {
      this.shownWarn = secLeft;
      this.flashCoins();
    }

    if (this.timeLeft <= 0) this.finishTimeUp();
  }

  finishTimeUp() {
    this.done = true;
    this.state = 'result';
    motor(0);
    haptic('impact');
    effect('impact');
    this.mileage.track(this.meters, true);
    recordRun({
      topSpeed: this.topSpeed || 0,
      topCombo: this.topCombo || 0,
      closePasses: this.closePasses || 0,
      rainMeters: this.rainMeters || 0,
      nightMeters: this.nightMeters || 0
    });
    const score = this.score();
    if (score > this.best) {
      this.best = score;
      saveBest(score, this.recordKey);
    }
    resultCard({
      label: `ЧЕКПОИНТЫ C1   /   СЕКТОРОВ · ${this.sector}`,
      title: 'Время вышло',
      main: `${score} очк.`,
      sub: `Дистанция ${(this.meters / 1000).toFixed(2)} км · макс ${this.topSpeed || 0} км/ч · рекорд ${this.best}`,
      onRetry: () => this.restart(),
      onMenu: () => this.game.start(this.game.menu)
    });
  }

  restart() {
    this.game.start(TimeAttackScene);
  }
}

// Mode 2: No Hesi Hardcore (dense traffic, elevated speed, zero ramming on nitro).
export class HardcoreScene extends DriveScene {
  get arcade() { return true; }
  get canSmash() { return false; }

  constructor(game) {
    super(game);
    if ((game.weather ?? -1) < 0) this.fixedWeather = 5;
  }

  create() {
    this.startSpeed = 42;
    this.maxSpeed = 72;
    this.accelRate = 0.72;
    this.recordKey = 'hw-hardcore-best';
    super.create();
    this.mode = HardcoreScene;
    this.flow = new WeaveTraffic(Math.random, 2);
    this.spawn();
    this.streak = 0;
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'NO HESI · ' + this.best;
    this.hintEl.textContent = 'Без тарана на нитро · нитро только за шашки и слипстрим';
  }

  spawnCoins() {}
  spawnPads() {}

  closePass(x, side, gap = Infinity) {
    const previous=this.lastPass;
    super.closePass(x, side, gap);
    // Passing both sides of one gap counts as one manoeuvre.
    if(this.lastPass===previous)return;
    this.streak = this.combo > 1 ? Math.min(12, (this.streak || 1) + 1) : 1;
    if(this.streak>=4){
      const extra=20*this.streak;
      this.bonus+=extra;
      this.lastPass.reward+=extra;
      this.notice.textContent='СЕРИЯ ×'+this.streak+'  +'+this.lastPass.reward;
    }
    if (gap >= 0 && gap <= 0.36) this.addTurbo(0.06);
  }

  update(dt) {
    super.update(dt);
    if (this.state !== 'playing') return;
    if (this.streak > 0 && this.time >= this.comboUntil) this.streak = 0;
    const text = `NO HESI · СЕРИЯ ×${this.streak || 0}`;
    if (this.coinsEl.textContent !== text) this.coinsEl.textContent = text;
  }

  restart() {
    this.game.start(HardcoreScene);
  }
}

const PACES = [
  { speed: 140/3.6, label: 'КРУИЗ · 140' },
  { speed: 210/3.6, label: 'СПОРТ · 210' },
  { speed: 275/3.6, label: 'ВАНГАН · 275' }
];

// Mode 3: Free Highway Cruise (clean HUD, selectable pace presets, real collisions).
export class CruiseScene extends DriveScene {
  get arcade() { return true; }

  create() {
    this.recordKey = 'hw-cruise-best';
    this.paceIndex = 1;
    this.startSpeed = 32;
    this.maxSpeed = 58;
    this.accelRate = 0;
    super.create();
    this.mode = CruiseScene;
    this.flow = new WeaveTraffic(Math.random, this.game.density ?? 1);
    this.spawn();
    this.scoreEl.style.display = 'none';
    this.bestEl.style.display = 'none';
    this.shownKm = '';
    this.hintEl.textContent = 'Темп меняется кнопкой слева или клавишей T';
    this.paceButton = el('button', 'cruise-pace', PACES[this.paceIndex].label);
    this.paceButton.type = 'button';
    this.paceButton.setAttribute('aria-label', 'Сменить темп круиза');
    this.paceButton.onclick=()=>this.cyclePace();
    document.getElementById('hud').append(this.paceButton);
    this.keys.onPress(['KeyT'], () => this.cyclePace());
  }

  spawnCoins() {}
  spawnPads() {}

  advanceBaseSpeed(dt) {
    const target = PACES[this.paceIndex].speed;
    this.baseSpeed += (target - this.baseSpeed) * -Math.expm1(-0.85 * dt);
  }

  cyclePace() {
    if (this.state !== 'playing') return;
    this.paceIndex = (this.paceIndex + 1) % PACES.length;
    if (this.paceButton) this.paceButton.textContent = PACES[this.paceIndex].label;
    haptic('tick');
  }

  update(dt) {
    super.update(dt);
    if (this.state !== 'playing') return;
    const km = `ПРОБЕГ · ${(this.meters / 1000).toFixed(1)} км`;
    if (km !== this.shownKm) {
      this.shownKm = km;
      this.coinsEl.textContent = km;
    }
  }

  restart() {
    this.game.start(CruiseScene);
  }
}

const BOSSES = [
  { name: 'R34 NIGHT', color: 0x1e62ff, delta: -0.6 },
  { name: 'RX-7 APEX', color: 0xff2d55, delta: 0.2 },
  { name: 'DEVIL Z', color: 0x16388a, delta: 1.0 },
  { name: 'WANGAN GHOST', color: 0xf4f8ff, delta: 1.8 }
];

function laneClearance(traffic, car, laneX) {
  let minGap = 999;
  let aheadSpeed = Infinity;
  for (const c of traffic) {
    if (!c.active || c.smashed) continue;
    if (Math.abs(c.lateral - laneX) < 1.85 && c.d > car.d - 4 && c.d < car.d + 56) {
      const gap = c.d - car.d;
      if (gap < minGap) {
        minGap = gap;
        aheadSpeed = c.worldSpeed ?? 22;
      }
    }
  }
  return { minGap, aheadSpeed };
}

function laneSideClear(traffic, car, laneX, playerX) {
  for (const c of traffic) {
    if (!c.active || c.smashed) continue;
    if (Math.abs(c.lateral - laneX) < 1.95 && Math.abs(c.d - car.d) < 7.5) return false;
  }
  if(Math.abs(laneX-playerX)<1.95 &&
     (Math.abs(car.d)<6 || Math.abs(car.d+car.rate)<6))return false;
  if(Math.abs(car.d)<5.5 && (laneX-playerX)*(car.lateral-playerX)<0)return false;
  return true;
}

// Smooth adjacent-lane S-curve AI with braking hysteresis & damped yaw.
function stepRivalCar(car, { traffic, playerX, playerSpeed, targetSpeed, road, dt, huntPlayer = false }) {
  if (car.lane === undefined) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < LANES.length; i++) {
      const dist = Math.abs(LANES[i] - car.lateral);
      if (dist < bestDist) { bestDist = dist; best = i; }
    }
    car.lane = best;
    car.fromX = car.lateral;
    car.toX = car.lateral;
    car.shiftT = 1;
    car.shiftDur = 1.05;
    car.laneCooldown = 0;
    car.rate = 0;
    car.yaw = 0;
    car.braking = false;
  }

  car.beforeD=car.d;
  car.beforeX=car.lateral;
  const aligned=Math.abs(car.lateral-playerX)<1.9;
  const curInfo = laneClearance(traffic, car, LANES[car.lane]);
  let desiredSpeed = targetSpeed;
  const closing=Math.max(0,playerSpeed+car.rate-curInfo.aheadSpeed);
  if(curInfo.minGap < Math.max(car.braking?26:22,closing*.85+7)){
    desiredSpeed = Math.min(desiredSpeed, Math.max(18, curInfo.aheadSpeed + 1.5));
    car.braking = true;
  } else {
    car.braking = false;
  }

  // A pursuit car can follow close enough to apply pressure without
  // driving through a player who has been holding a steady line.
  let targetRate = THREE.MathUtils.clamp(desiredSpeed - playerSpeed, -11, 9);
  if(aligned&&car.d<=-3.6){
    targetRate=Math.min(targetRate,Math.max(0,(-car.d-5.15)*1.65));
    if(car.rate>targetRate+.5)car.braking=true;
  }
  if(aligned&&car.d>=3.6&&targetSpeed>=playerSpeed-2){
    targetRate=Math.max(targetRate,Math.min(0,(5.15-car.d)*1.65));
  }
  car.rate += THREE.MathUtils.clamp(targetRate - car.rate, -dt * 9, dt * 9);
  car.d = THREE.MathUtils.clamp(car.d + car.rate * dt, -26, 30);

  car.laneCooldown = Math.max(0, car.laneCooldown - dt);
  if (car.shiftT >= 1 && car.laneCooldown <= 0) {
    let nextLane = car.lane;
    const passing=aligned&&car.d< -4&&car.d> -16&&targetSpeed>playerSpeed+1;
    if (curInfo.minGap < Math.max(34,closing*1.35+9)||passing) {
      let bestGap = passing?22:curInfo.minGap+9;
      for (const step of [-1, 1]) {
        const idx = car.lane + step;
        if (idx < 0 || idx >= LANES.length) continue;
        if (!laneSideClear(traffic, car, LANES[idx], playerX)) continue;
        const info = laneClearance(traffic, car, LANES[idx]);
        if (info.minGap > bestGap) {
          bestGap = info.minGap;
          nextLane = idx;
        }
      }
    } else if (huntPlayer && Math.abs(car.d)>12 && curInfo.minGap > 42 && Math.abs(LANES[car.lane] - playerX) > 2.2) {
      const dir = playerX > LANES[car.lane] ? 1 : -1;
      const idx = car.lane + dir;
      if (idx >= 0 && idx < LANES.length && laneSideClear(traffic, car, LANES[idx], playerX)) {
        const info = laneClearance(traffic, car, LANES[idx]);
        if (info.minGap > 36) nextLane = idx;
      }
    }
    if (nextLane !== car.lane) {
      car.lane = nextLane;
      car.fromX = car.lateral;
      car.toX = LANES[nextLane];
      car.shiftT = 0;
      car.shiftDur = 0.95;
      car.laneCooldown = 0.75;
    }
  }

  const prevX = car.lateral;
  if (car.shiftT < 1) {
    car.shiftT = Math.min(1, car.shiftT + dt / car.shiftDur);
    const u = car.shiftT;
    const s = u * u * u * (10 + u * (6 * u - 15));
    car.lateral = THREE.MathUtils.lerp(car.fromX, car.toX, s);
  }

  const speed = Math.max(12, playerSpeed + car.rate);
  car.worldSpeed = speed;
  const vx = (car.lateral - prevX) / Math.max(dt, 0.001);
  const targetYaw = THREE.MathUtils.clamp(Math.atan2(vx, Math.max(16, speed)), -0.16, 0.16);
  car.yaw += (targetYaw - car.yaw) * -Math.expm1(-10 * dt);
  car.ride.update(dt, vx, speed, road, car.d);
  return speed;
}

// Mode 4: Wangan Duel (1v1 Midnight boss pursuit with classic SP bars).
export class DuelScene extends DriveScene {
  get arcade() { return true; }
  get canSmash() { return false; }

  create() {
    this.startSpeed = 38;
    this.maxSpeed = 72;
    this.accelRate = 0.68;
    this.recordKey = 'hw-duel-best';
    super.create();
    this.mode = DuelScene;
    this.flow = new WeaveTraffic(Math.random, Math.max(1, this.game.density ?? 1));
    this.spawn();
    this.stage = 0;
    this.stageTime = 0;
    this.wins = 0;
    this.playerSP = 100;
    this.bossSP = 100;
    const bossGroup = this.kit.make('coupe');
    const tailGlow = new THREE.MeshBasicMaterial({
      map: softDiscTexture(),
      color: 0xff2520,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.55
    });
    for (const side of [-1, 1]) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.56), tailGlow);
      glow.position.set(side * 0.58, 0.78, 2.16);
      bossGroup.shell.add(glow);
    }
    this.root.add(bossGroup);
    this.opponent = this.boss = {
      group: bossGroup,
      tailGlow,
      kind: 'coupe',
      d: 10,
      lateral: LANES[2],
      yaw: 0,
      ride: new Ride()
    };
    this.duelHud = el('div', 'hud-text duel-hud');
    this.duelTitle = el('div', 'duel-title');
    const bars = el('div', 'duel-bars');
    const youWrap = el('div', 'duel-bar');
    const bossWrap = el('div', 'duel-bar');
    this.youFill = el('div', 'duel-fill-you');
    this.bossFill = el('div', 'duel-fill-boss');
    youWrap.append(this.youFill);
    bossWrap.append(this.bossFill);
    bars.append(youWrap, bossWrap);
    this.duelHud.append(this.duelTitle, bars, this.coinsEl);
    document.getElementById('hud').append(this.duelHud);
    this.applyBoss(0);
    this.placeTrafficCar(this.boss);
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'ДУЭЛЬ · ' + this.best;
    this.hintEl.textContent = 'Обгони соперника и держи отрыв, чтобы сбить его шкалу SP';
  }

  applyBoss(stage) {
    const cfg = BOSSES[stage % BOSSES.length];
    const paint = this.boss.group.getObjectByName('paint');
    if (paint) {
      paint.material.color.setHex(cfg.color);
      paint.material.emissive.copy(paint.material.color).multiplyScalar(0.16);
    }
    if (this.duelTitle) this.duelTitle.textContent = `ЭТАП ${stage + 1} · ${cfg.name}`;
  }

  spawnCoins() {}

  closePass(x, side, gap = Infinity) {
    super.closePass(x, side, gap);
    this.addTurbo(0.06);
    this.bossSP = Math.max(0, this.bossSP - 4);
  }

  update(dt) {
    if(this.state!=='result')super.update(dt);
  }

  updateOpponent(dt) {
    this.stageTime += dt;
    const boss = this.boss;
    const cfg = BOSSES[this.stage % BOSSES.length];
    if(boss.d>=-1)this.regroup=false;
    const targetSpeed = this.baseSpeed + (this.regroup?8:cfg.delta+Math.sin(this.time*.5)*1.8);
    const bossSpeed = stepRivalCar(boss, {
      traffic: this.traffic,
      playerX: this.playerX,
      playerSpeed: this.speed,
      targetSpeed,
      road: this.cockpit.highway,
      dt
    });
    this.placeTrafficCar(boss);
    boss.group.rotation.y -= boss.yaw;
    boss.group.rollWheels(bossSpeed * dt);
    boss.group.suspend(boss.ride.roll, boss.ride.pitch, boss.ride.steer);
    const brakeMesh = boss.brakeMesh??=boss.group.getObjectByName('brake');
    if (brakeMesh) brakeMesh.visible = !!boss.braking;
    if (boss.tailGlow) boss.tailGlow.opacity = boss.braking ? 0.96 : 0.55;

    if(touches(this.beforeX-boss.beforeX,this.playerX-boss.lateral,boss.beforeD,boss.d,1.62,3.6,3.6)){
      this.crash(boss);
      return;
    }

    // Slipstream behind the rival charges nitro to set up an overtake.
    if (boss.d > 3 && boss.d < 22 && Math.abs(boss.lateral - this.playerX) < 1.9) {
      this.addTurbo(0.14 * dt);
    }

    // Fair SP bars: ahead drains boss, far behind drains player only after opening grace period.
    if (!this.regroup && boss.d < -1.0) {
      this.bossSP = Math.max(0, this.bossSP - (10 + Math.min(18, (-boss.d) * 0.95)) * dt);
    } else if (this.stageTime > 4 && boss.d > 22) {
      this.playerSP = Math.max(0, this.playerSP - (4.5 + (boss.d - 22) * 0.5) * dt);
    }
    fill(this.youFill,this.playerSP);
    fill(this.bossFill,this.bossSP);
    setText(this.coinsEl,`ПОБЕД · ${this.wins} · ${boss.d < 0 ? '+' : ''}${Math.round(-boss.d)} м`);

    if (this.bossSP <= 0) {
      this.wins++;
      this.stage++;
      this.stageTime = 0;
      const reward = 500 * this.wins;
      this.bonus += reward;
      this.playerSP = Math.min(100, this.playerSP + 35);
      this.bossSP = 100;
      // Keep the car on its trajectory. Start draining the next SP bar
      // only once the challenger has caught up.
      this.regroup=boss.d< -1;
      this.applyBoss(this.stage);
      this.addTurbo(0.5);
      haptic('charge');
      effect('charge');
      this.flashScore();
      this.showPass(`ПОБЕДА!`, reward, true);
    } else if (this.playerSP <= 0) {
      this.finishDuelLost();
      return;
    }
  }

  finishDuelLost() {
    this.done = true;
    this.state = 'result';
    motor(0);
    haptic('impact');
    effect('impact');
    this.mileage.track(this.meters, true);
    recordRun({
      topSpeed: this.topSpeed || 0,
      topCombo: this.topCombo || 0,
      closePasses: this.closePasses || 0,
      rainMeters: this.rainMeters || 0,
      nightMeters: this.nightMeters || 0
    });
    const score = this.score();
    if (score > this.best) {
      this.best = score;
      saveBest(score, this.recordKey);
    }
    resultCard({
      label: `ДУЭЛЬ WANGAN   /   ПОБЕД · ${this.wins}`,
      title: 'Соперник ушёл',
      main: `${score} очк.`,
      sub: `Макс ${this.topSpeed || 0} км/ч · рекорд ${this.best}`,
      onRetry: () => this.restart(),
      onMenu: () => this.game.start(this.game.menu)
    });
  }

  restart() {
    this.game.start(DuelScene);
  }
}

function radarBanner() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#1b0d14';
  g.fillRect(0, 0, 512, 80);
  g.strokeStyle = '#ff3b47';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 506, 74);
  g.fillStyle = '#ffd166';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('ORBIS  •  RADAR', 256, 41);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadarGate(root) {
  const group = new THREE.Group();
  const pylonMat = new THREE.MeshBasicMaterial({ color: 0xff3b47, transparent: true, opacity: 0.94, fog: false });
  const barMat = new THREE.MeshBasicMaterial({ color: 0x161b28, fog: false });
  const signMat = new THREE.MeshBasicMaterial({ map: radarBanner(), side: THREE.DoubleSide, fog: false });
  const podMat = new THREE.MeshBasicMaterial({ color: 0xffab2e, fog: false });
  const stripMat = new THREE.MeshBasicMaterial({
    color: 0xff3b47,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.7, 0.28), pylonMat);
    pylon.position.set(side * 5.3, 3.35, 0);
    group.add(pylon);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.45, 0.35), barMat);
  bar.position.set(0, 6.55, 0);
  group.add(bar);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 1.38), signMat);
  sign.position.set(0, 7.25, 0.16);
  group.add(sign);
  for (const x of [-2.4, 2.4]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.46), podMat);
    pod.position.set(x, 6.15, 0.14);
    group.add(pod);
  }
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.7).rotateX(-Math.PI / 2), stripMat);
  strip.position.set(0, 0.03, 0);
  group.add(strip);
  group.visible = false;
  root.add(group);
  return group;
}

// Mode 5: Shutoko Orbis Speed Trap Run (clear escalating speed cameras).
export class SpeedTrapScene extends DriveScene {
  get arcade() { return true; }

  targetKmh() {
    return Math.min(310, 170 + this.trapIndex * 18);
  }

  create() {
    this.startSpeed = 36;
    this.maxSpeed = 72;
    this.accelRate = 0.62;
    this.recordKey = 'hw-speedtrap-best';
    super.create();
    this.mode = SpeedTrapScene;
    this.flow = new WeaveTraffic(Math.random, this.game.density ?? 1);
    this.spawn();
    this.trapIndex = 0;
    this.trapGap = 780;
    this.nextTrap = this.trapGap;
    this.strikes = 0;
    this.peakTrapKmh = 0;
    this.cameraGate = makeRadarGate(this.root);
    this.coinsEl.classList.add('radar-target');
    this.flashOverlay = el('div', 'hud-text camera-flash');
    document.getElementById('hud').append(this.flashOverlay);
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'РАДАР · ' + this.best;
    this.hintEl.textContent = 'Пролетай под радаром быстрее цели · береги нитро к камере';
  }

  spawnCoins() {}

  update(dt) {
    if (this.state === 'result') return;
    const previousSpeed=this.speed,previousMeters=this.meters;
    super.update(dt);
    if (this.state !== 'playing') return;

    const d = this.nextTrap - this.meters;
    const show = d > -8 && d < 420;
    this.cameraGate.visible = show;
    if (show) {
      const road = this.cockpit.highway;
      this.cameraGate.position.set(road.xAt(d), 0, -d);
      this.cameraGate.rotation.y = -Math.atan(road.slopeAt(d));
    }

    setText(this.coinsEl,`РАДАР ${this.trapIndex+this.strikes+1} · ${this.targetKmh()} км/ч · ${Math.max(0,Math.round(d))} м · ${this.strikes}/2`);

    if (this.meters >= this.nextTrap) {
      // Measure at the line, not at the end of a delayed render frame.
      const offset=this.nextTrap-previousMeters;
      const fraction=offset>0?offset/(this.meters-previousMeters):1;
      const kmh=Math.round(THREE.MathUtils.lerp(previousSpeed,this.speed,fraction)*3.6);
      const target = this.targetKmh();
      this.peakTrapKmh = Math.max(this.peakTrapKmh, kmh);
      if (this.flashOverlay) {
        this.flashOverlay.classList.remove('pop');
        void this.flashOverlay.offsetWidth;
        this.flashOverlay.classList.add('pop');
      }
      this.nextTrap += this.trapGap;
      this.cameraGate.visible=false;
      if (kmh >= target) {
        this.trapIndex++;
        const reward = 300 + (kmh - target) * 6;
        this.bonus += reward;
        this.addTurbo(0.32);
        haptic('charge');
        effect('charge');
        this.flashScore();
        this.showPass(`РАДАР ${kmh} км/ч`, reward, true);
      } else {
        this.strikes++;
        haptic('impact');
        this.showPass(`НИЖЕ ${target} (${this.strikes}/2)`, 0, false);
        if (this.strikes >= 2) this.finishSpeedTrap();
      }
    }
  }

  finishSpeedTrap() {
    this.done = true;
    this.state = 'result';
    motor(0);
    haptic('impact');
    effect('impact');
    this.mileage.track(this.meters, true);
    recordRun({
      topSpeed: this.topSpeed || 0,
      topCombo: this.topCombo || 0,
      closePasses: this.closePasses || 0,
      rainMeters: this.rainMeters || 0,
      nightMeters: this.nightMeters || 0
    });
    const score = this.score();
    if (score > this.best) {
      this.best = score;
      saveBest(score, this.recordKey);
    }
    resultCard({
      label: `РАДАР СКОРОСТИ   /   КАМЕР · ${this.trapIndex}`,
      title: 'Два промаха',
      main: `${score} очк.`,
      sub: `Макс радар ${this.peakTrapKmh} км/ч · рекорд ${this.best}`,
      onRetry: () => this.restart(),
      onMenu: () => this.game.start(this.game.menu)
    });
  }

  restart() {
    this.game.start(SpeedTrapScene);
  }
}

function makePatcar(kit) {
  const group = kit.make('sedan', 0);
  const paint = group.getObjectByName('paint');
  if (paint) {
    paint.material.color.setHex(0xf2f5fa);
    paint.material.emissive.setHex(0x1e222b);
  }
  const host = group.shell || group;
  const blackMat = new THREE.MeshBasicMaterial({ color: 0x0e1118 });
  // Japanese Keishicho (警視庁) lower side stripe & black nose accent.
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 3.65), blackMat);
    stripe.position.set(side * 0.92, 0.44, 0.02);
    host.add(stripe);
  }
  const hoodNose = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.72), blackMat);
  hoodNose.position.set(0, 0.89, -1.68);
  host.add(hoodNose);
  // Roof lightbar base + alternating red/blue pods + additive halos.
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 0.24), blackMat);
  bar.position.set(0, 1.50, -0.18);
  host.add(bar);
  const redDome = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.09, 0.20),
    new THREE.MeshBasicMaterial({ color: 0xff2233, toneMapped: false })
  );
  redDome.position.set(-0.30, 1.55, -0.18);
  const blueDome = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.09, 0.20),
    new THREE.MeshBasicMaterial({ color: 0x2277ff, toneMapped: false })
  );
  blueDome.position.set(0.30, 1.55, -0.18);
  const redGlowMat = new THREE.MeshBasicMaterial({
    map: softDiscTexture(),
    color: 0xff2233,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const blueGlowMat = new THREE.MeshBasicMaterial({
    map: softDiscTexture(),
    color: 0x2277ff,
    transparent: true,
    opacity: 0.15,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const redGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), redGlowMat);
  redGlow.position.set(-0.34, 1.62, -0.02);
  const blueGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), blueGlowMat);
  blueGlow.position.set(0.34, 1.62, -0.02);
  const redGlowBack = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), redGlowMat);
  redGlowBack.position.set(-0.34, 1.62, -0.34);
  redGlowBack.rotation.y = Math.PI;
  const blueGlowBack = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), blueGlowMat);
  blueGlowBack.position.set(0.34, 1.62, -0.34);
  blueGlowBack.rotation.y = Math.PI;
  host.add(redDome, blueDome, redGlow, blueGlow, redGlowBack, blueGlowBack);
  group.lightbar = { redGlowMat, blueGlowMat, redDome, blueDome };
  return group;
}

// Mode 6: Night Pursuit (evade Tokyo expressway 警視庁 Patcar across Heat 1-5).
export class PursuitScene extends DriveScene {
  get arcade() { return true; }
  get canSmash() { return false; }

  constructor(game) {
    super(game);
    if ((game.weather ?? -1) < 0) this.fixedWeather = 4;
  }

  create() {
    this.startSpeed = 38;
    this.maxSpeed = 73;
    this.accelRate = 0.68;
    this.recordKey = 'hw-pursuit-best';
    super.create();
    this.mode = PursuitScene;
    this.flow = new WeaveTraffic(Math.random, Math.max(1, this.game.density ?? 1));
    this.spawn();
    this.heat = 1;
    this.waveTime = 0;
    this.evades = 0;
    this.escape = 0;
    this.busted = 0;
    this.opponent = this.patrol = {
      group: makePatcar(this.kit),
      kind: 'sedan',
      d: -11,
      lateral: LANES[1],
      yaw: 0,
      ride: new Ride(),
      flashSide: -1
    };
    this.root.add(this.patrol.group);
    this.placeTrafficCar(this.patrol);
    this.pursuitHud = el('div', 'hud-text duel-hud pursuit-hud');
    this.pursuitTitle = el('div', 'duel-title', `РОЗЫСК ★${this.heat} · ПОГОНЯ`);
    const bars = el('div', 'duel-bars');
    const escWrap = el('div', 'duel-bar');
    const bustWrap = el('div', 'duel-bar');
    this.escapeFill = el('div', 'pursuit-fill-escape');
    this.bustedFill = el('div', 'pursuit-fill-busted');
    this.escapeFill.style.width = '0%';
    this.bustedFill.style.width = '0%';
    escWrap.append(this.escapeFill);
    bustWrap.append(this.bustedFill);
    bars.append(escWrap, bustWrap);
    this.pursuitHud.append(this.pursuitTitle, bars, this.coinsEl);
    document.getElementById('hud').append(this.pursuitHud);
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'ПОГОНЯ · ' + this.best;
    this.hintEl.textContent = 'Оторвись от патруля на скорости · близкие обгоны ускоряют отрыв';
  }

  spawnCoins() {}

  closePass(x, side, gap = Infinity) {
    super.closePass(x, side, gap);
    this.escape = Math.min(100, this.escape + 11);
    this.addTurbo(0.05);
  }

  update(dt) {
    if(this.state!=='result')super.update(dt);
  }

  updateOpponent(dt) {
    this.waveTime += dt;
    const patrol = this.patrol;
    const redActive = (this.time * 7) % 2 < 1;
    patrol.flashSide = redActive ? -1 : 1;
    if (patrol.group.lightbar) {
      patrol.group.lightbar.redGlowMat.opacity = redActive ? 0.95 : 0.15;
      patrol.group.lightbar.blueGlowMat.opacity = redActive ? 0.15 : 0.95;
    }

    const targetSpeed = this.baseSpeed + (patrol.d < -10 ? 4.5 : patrol.d > 10 ? -5.0 : 0.4 + this.heat * 0.65);
    const patrolSpeed = stepRivalCar(patrol, {
      traffic: this.traffic,
      playerX: this.playerX,
      playerSpeed: this.speed,
      targetSpeed,
      road: this.cockpit.highway,
      dt,
      huntPlayer: true
    });
    this.placeTrafficCar(patrol);
    patrol.group.rotation.y -= patrol.yaw;
    patrol.group.rollWheels(patrolSpeed * dt);
    if (patrol.group.suspend) patrol.group.suspend(patrol.ride.roll, patrol.ride.pitch, patrol.ride.steer);
    else patrol.group.rotation.z = patrol.ride.roll;
    patrol.group.brake?.(!!patrol.braking);

    if(touches(this.beforeX-patrol.beforeX,this.playerX-patrol.lateral,patrol.beforeD,patrol.d,1.62,3.6,3.6)){
      this.crash(patrol);
      return;
    }

    if(Math.abs(patrol.d)<9)this.regroup=false;
    if (this.waveTime > 3 && Math.abs(patrol.d) < 6.5 && Math.abs(patrol.lateral - this.playerX) < 2.45) {
      this.busted = Math.min(100, this.busted + (14 + this.heat * 2.5) * dt);
      this.escape = Math.max(0, this.escape - 6 * dt);
    } else {
      this.busted = Math.max(0, this.busted - 9 * dt);
      if (!this.regroup && (patrol.d < -9 || patrol.d > 20)) {
        this.escape = Math.min(100, this.escape + (10 + Math.min(14, Math.abs(patrol.d) * 0.5)) * dt);
      }
    }

    fill(this.escapeFill,this.escape);
    fill(this.bustedFill,this.busted);
    setText(this.coinsEl,`ОТРЫВОВ · ${this.evades} · ★${this.heat}`);

    if (this.escape >= 100) {
      this.evades++;
      this.heat = Math.min(5, this.heat + 1);
      this.waveTime = 0;
      const reward = 600 * this.evades;
      this.bonus += reward;
      this.escape = 0;
      this.busted = 0;
      this.regroup=true;
      this.addTurbo(0.45);
      haptic('charge');
      effect('charge');
      this.flashScore();
      this.showPass(`ОТРЫВ! ★${this.heat}`, reward, true);
      if (this.pursuitTitle) this.pursuitTitle.textContent = `РОЗЫСК ★${this.heat} · ПОГОНЯ`;
    } else if (this.busted >= 100) {
      this.finishBusted();
      return;
    }
  }

  finishBusted() {
    this.done = true;
    this.state = 'result';
    motor(0);
    haptic('impact');
    effect('impact');
    this.mileage.track(this.meters, true);
    recordRun({
      topSpeed: this.topSpeed || 0,
      topCombo: this.topCombo || 0,
      closePasses: this.closePasses || 0,
      rainMeters: this.rainMeters || 0,
      nightMeters: this.nightMeters || 0
    });
    const score = this.score();
    if (score > this.best) {
      this.best = score;
      saveBest(score, this.recordKey);
    }
    resultCard({
      label: `НОЧНАЯ ПОГОНЯ   /   ОТРЫВОВ · ${this.evades}`,
      title: `Перехвачен · ★${this.heat}`,
      main: `${score} очк.`,
      sub: `Макс ${this.topSpeed || 0} км/ч · рекорд ${this.best}`,
      onRetry: () => this.restart(),
      onMenu: () => this.game.start(this.game.menu)
    });
  }

  restart() {
    this.game.start(PursuitScene);
  }
}

export function openModes(game) {
  if (document.querySelector('.room')) return;
  const layer = el('div', 'room');
  const box = el('section', 'room-card modes-card');
  const list = el('div', 'modes-list');
  const entries = [
    {
      icon: 'timer',
      title: 'Чекпоинты C1',
      desc: 'Проходи контрольные точки, чтобы продлить время.',
      stat: 'Рекорд · ' + loadBest('hw-timeattack-best'),
      scene: TimeAttackScene
    },
    {
      icon: 'flame',
      title: 'No Hesi · Хардкор',
      desc: 'Плотный поток, высокая скорость, без тарана на нитро.',
      stat: 'Рекорд · ' + loadBest('hw-hardcore-best'),
      scene: HardcoreScene
    },
    {
      icon: 'wind',
      title: 'Свободный круиз',
      desc: 'Чистый экран и темп 140 / 210 / 275 км/ч.',
      stat: 'Пробег · ' + (profile().meters / 1000).toFixed(1) + ' км',
      scene: CruiseScene
    },
    {
      icon: 'swords',
      title: 'Дуэль Wangan',
      desc: 'Обгони босса 1 на 1 и сбей его шкалу SP.',
      stat: 'Рекорд · ' + loadBest('hw-duel-best'),
      scene: DuelScene
    },
    {
      icon: 'gauge',
      title: 'Радар скорости',
      desc: 'Пролетай под камерами Orbis выше цели.',
      stat: 'Рекорд · ' + loadBest('hw-speedtrap-best'),
      scene: SpeedTrapScene
    },
    {
      icon: 'siren',
      title: 'Ночная погоня',
      desc: 'Уйди от патруля 警視庁 и подними уровень розыска.',
      stat: 'Рекорд · ' + loadBest('hw-pursuit-best'),
      scene: PursuitScene
    }
  ];
  for (const item of entries) {
    const btn = el('button', 'mode-option');
    btn.type = 'button';
    const ico = el('i');
    const uri = iconDataURI(item.icon);
    if (uri) ico.style.backgroundImage = `url("${uri}")`;
    const body = el('div', 'mode-option-body');
    body.append(el('strong', '', item.title), el('span', '', item.desc));
    const stat = el('em', '', item.stat);
    btn.append(ico, body, stat);
    btn.onclick = () => {
      unlock();
      haptic('start');
      layer.remove();
      game.start(item.scene);
    };
    list.append(btn);
  }
  const close = el('button', 'duo-button quiet', 'Назад');
  close.onclick = () => layer.remove();
  box.append(
    el('strong', 'daily-label', 'SHUTOKO  /  РЕЖИМЫ'),
    el('h2', '', 'Режимы заезда'),
    list,
    close
  );
  layer.append(box);
  document.getElementById('hud').append(layer);
}

export function openProfile() {
  if (document.querySelector('.room')) return;
  const p = profile();
  const prog = rankProgress(p);
  const layer = el('div', 'room');
  const box = el('section', 'room-card profile-card');

  const rankBar = el('div', 'profile-rank-bar');
  const rankFill = el('div', 'profile-rank-fill');
  rankFill.style.width = `${Math.round(prog.ratio * 100)}%`;
  rankBar.append(rankFill);
  const rankNote = el(
    'p',
    'profile-rank-note',
    prog.nextTitle ? `До «${prog.nextTitle}» · ${Math.round(prog.ratio * 100)}%` : 'Максимальный ранг Шутоко'
  );

  const grid = el('div', 'profile-grid');
  const stats = [
    ['Пробег', `${(p.meters / 1000).toFixed(1)} км`],
    ['Макс скорость', `${p.topSpeed} км/ч`],
    ['Обгонов', String(p.totalPasses)],
    ['Лучшая серия', `×${p.bestCombo}`],
    ['В дождь', `${(p.rainMeters / 1000).toFixed(1)} км`],
    ['Ночью', `${(p.nightMeters / 1000).toFixed(1)} км`]
  ];
  for (const [label, val] of stats) {
    const cell = el('div', 'profile-stat');
    cell.append(el('span', '', label), el('strong', '', val));
    grid.append(cell);
  }

  const chWrap = el('div', 'profile-challenges');
  chWrap.append(el('div', 'profile-section-title', 'ВЫЗОВЫ ШУТОКО'));
  for (const c of challenges(p)) {
    const done = c.cur >= c.goal;
    const row = el('div', done ? 'profile-challenge done' : 'profile-challenge');
    const head = el('div', 'profile-ch-head');
    const curText = c.unit === 'км' ? c.cur.toFixed(1) : String(Math.floor(c.cur));
    head.append(
      el('span', '', (done ? '✓ ' : '') + c.title),
      el('em', '', `${curText} / ${c.goal} ${c.unit}`)
    );
    const bar = el('div', 'profile-ch-bar');
    const fill = el('div', 'profile-ch-fill');
    fill.style.width = `${Math.min(100, Math.round((c.cur / Math.max(0.001, c.goal)) * 100))}%`;
    bar.append(fill);
    row.append(head, bar);
    chWrap.append(row);
  }

  const recWrap = el('div', 'profile-records');
  const recTitle = el('div', 'profile-section-title', 'РЕКОРДЫ РЕЖИМОВ');
  const recs = [
    ['Одиночный', loadBest()],
    ['Бот', loadBest('hw-follow-best')],
    ['Круиз', loadBest('hw-cruise-best')],
    ['Чекпоинты C1', loadBest('hw-timeattack-best')],
    ['No Hesi', loadBest('hw-hardcore-best')],
    ['Дуэль Wangan', loadBest('hw-duel-best')],
    ['Радар', loadBest('hw-speedtrap-best')],
    ['Погоня', loadBest('hw-pursuit-best')]
  ];
  for (const [label, val] of recs) {
    const cell = el('div', 'profile-rec');
    cell.append(el('span', '', label), el('strong', '', String(val)));
    recWrap.append(cell);
  }

  const close = el('button', 'duo-button quiet', 'Закрыть');
  close.onclick = () => layer.remove();
  box.append(
    el('strong', 'daily-label', 'SHUTOKO  /  ЛИЦЕНЗИЯ'),
    el('h2', '', prog.title),
    rankBar,
    rankNote,
    grid,
    chWrap,
    recTitle,
    recWrap,
    close
  );
  layer.append(box);
  document.getElementById('hud').append(layer);
}
