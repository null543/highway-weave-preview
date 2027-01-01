import * as THREE from 'three';
import { DriveScene } from './DriveScene.js';
import { WeaveTraffic } from '../weave.js';
import { LANES } from '../highway.js';
import { Ride } from '../ride.js';
import { softDiscTexture } from '../textures.js';
import { el, loadBest, saveBest } from '../ui.js';
import { profile, recordRun } from '../profile.js';
import { unlock, motor, effect } from '../sound.js';
import { haptic } from '../haptics.js';
import { iconDataURI } from '../icons.js';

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
  const pylonMat = new THREE.MeshBasicMaterial({ color: 0x38ebff, transparent: true, opacity: 0.9 });
  const barMat = new THREE.MeshBasicMaterial({ map: checkpointBanner() });
  const stripMat = new THREE.MeshBasicMaterial({
    color: 0xffcb47,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.8, 0.32), pylonMat);
    pylon.position.set(side * 5.3, 3.4, 0);
    group.add(pylon);
  }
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
    this.startSpeed = 35;
    this.maxSpeed = 68;
    this.accelRate = 0.65;
    this.recordKey = 'hw-timeattack-best';
    super.create();
    this.mode = TimeAttackScene;
    this.flow = new WeaveTraffic(Math.random, this.game.density ?? 1);
    this.spawn();
    this.sector = 0;
    this.sectorLength = 1400;
    this.nextCheckpoint = this.sectorLength;
    this.timeLeft = 24;
    this.shownWarn = -1;
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'ЧЕКПОИНТЫ · ' + this.best;
    this.hintEl.textContent = 'Долетай до портала до конца таймера · обгоны дают нитро';
    this.gate = makeGate(this.root);
  }

  spawnCoins() {}

  update(dt) {
    if (this.state === 'result') return;
    if (this.state !== 'playing') {
      super.update(dt);
      return;
    }
    super.update(dt);
    if (this.state !== 'playing') return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.meters >= this.nextCheckpoint) {
      this.sector++;
      const gain = Math.max(14, 19 - Math.floor(this.sector / 2));
      this.timeLeft += gain;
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
    const show = d > -8 && d < 320;
    this.gate.visible = show;
    if (show) {
      const road = this.cockpit.highway;
      this.gate.position.set(road.xAt(d), 0, -d);
      this.gate.rotation.y = -Math.atan(road.slopeAt(d));
    }

    this.coinsEl.textContent = `ТАЙМЕР · ${this.timeLeft.toFixed(1)} с · С${this.sector + 1}`;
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
    super.closePass(x, side, gap);
    this.streak = this.combo > 1 ? Math.min(12, (this.streak || 1) + 1) : 1;
    if (this.streak >= 4) this.bonus += 20 * this.streak;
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
  { speed: 39, label: 'КРУИЗ · 140' },
  { speed: 58, label: 'СПОРТ · 210' },
  { speed: 76, label: 'ВАНГАН · 275' }
];

// Mode 3: Free Highway Cruise (clean HUD, selectable pace presets, real collisions).
export class CruiseScene extends DriveScene {
  get arcade() { return true; }

  create() {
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
    this.hintEl.textContent = 'Свободный темп · нажми кнопку темпа (или T) · C — вид из салона';
    this.paceButton = el('button', 'cruise-pace', PACES[this.paceIndex].label);
    this.paceButton.type = 'button';
    this.paceButton.setAttribute('aria-label', 'Сменить темп круиза');
    this.paceButton.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cyclePace();
    });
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
  { name: 'R34 NIGHT', color: 0x1e62ff, pace: 48, maxPace: 62 },
  { name: 'RX-7 APEX', color: 0xff2d55, pace: 52, maxPace: 66 },
  { name: 'DEVIL Z', color: 0x16388a, pace: 56, maxPace: 70 },
  { name: 'WANGAN GHOST', color: 0xf4f8ff, pace: 60, maxPace: 74 }
];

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
      opacity: 0.72
    });
    for (const side of [-1, 1]) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.56), tailGlow);
      glow.position.set(side * 0.58, 0.78, 2.16);
      bossGroup.shell.add(glow);
    }
    this.root.add(bossGroup);
    this.boss = {
      group: bossGroup,
      kind: 'coupe',
      d: 14,
      lateral: LANES[2],
      targetX: LANES[2],
      yaw: 0,
      ride: new Ride()
    };
    this.duelHud = el('div', 'duel-hud');
    this.duelTitle = el('div', 'duel-title');
    const bars = el('div', 'duel-bars');
    const youWrap = el('div', 'duel-bar');
    const bossWrap = el('div', 'duel-bar');
    this.youFill = el('div', 'duel-fill-you');
    this.bossFill = el('div', 'duel-fill-boss');
    youWrap.append(this.youFill);
    bossWrap.append(this.bossFill);
    bars.append(youWrap, bossWrap);
    this.duelHud.append(this.duelTitle, bars);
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

  update(dt) {
    if (this.state === 'result') return;
    super.update(dt);
    if (this.state !== 'playing') return;

    const boss = this.boss;
    const cfg = BOSSES[this.stage % BOSSES.length];
    const rawTarget = cfg.pace + (cfg.maxPace - cfg.pace) * (0.5 + 0.5 * Math.sin(this.time * 0.45));
    const bossSpeed = THREE.MathUtils.clamp(rawTarget, this.speed - 11, this.speed + 9);
    boss.worldSpeed = bossSpeed;
    boss.d = THREE.MathUtils.clamp(boss.d + (bossSpeed - this.speed) * dt, -26, 36);

    // Choose the safest open lane ahead of the boss.
    let bestLane = boss.targetX;
    let bestClear = -1;
    for (const laneX of LANES) {
      let minGap = 999;
      for (const c of this.traffic) {
        if (!c.active || c.smashed) continue;
        if (Math.abs(c.lateral - laneX) < 1.9 && c.d > boss.d - 4 && c.d < boss.d + 46) {
          minGap = Math.min(minGap, c.d - boss.d);
        }
      }
      if (minGap > bestClear) {
        bestClear = minGap;
        bestLane = laneX;
      }
    }
    boss.targetX = bestLane;
    const prevX = boss.lateral;
    boss.lateral += (boss.targetX - boss.lateral) * -Math.expm1(-5.5 * dt);
    const vx = (boss.lateral - prevX) / Math.max(dt, 0.001);
    boss.yaw = THREE.MathUtils.clamp(Math.atan2(vx, Math.max(16, bossSpeed)), -0.18, 0.18);
    boss.ride.update(dt, vx, bossSpeed, this.cockpit.highway, boss.d);
    this.placeTrafficCar(boss);
    boss.group.rotation.y -= boss.yaw;
    boss.group.rollWheels(bossSpeed * dt);
    boss.group.suspend(boss.ride.roll, boss.ride.pitch, boss.ride.steer);

    // SP bars: ahead drains boss, falling far behind drains player.
    if (boss.d < -1.5) {
      this.bossSP = Math.max(0, this.bossSP - (9 + Math.min(18, (-boss.d) * 0.9)) * dt);
    } else if (boss.d > 19) {
      this.playerSP = Math.max(0, this.playerSP - (6 + (boss.d - 19) * 0.7) * dt);
    }
    if (this.youFill) this.youFill.style.width = `${Math.round(this.playerSP)}%`;
    if (this.bossFill) this.bossFill.style.width = `${Math.round(this.bossSP)}%`;
    this.coinsEl.textContent = `ПОБЕД · ${this.wins} · ${boss.d < 0 ? '+' : ''}${Math.round(-boss.d)} м`;

    if (this.bossSP <= 0) {
      this.wins++;
      this.stage++;
      const reward = 500 * this.wins;
      this.bonus += reward;
      this.playerSP = Math.min(100, this.playerSP + 35);
      this.bossSP = 100;
      boss.d = 18;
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

    if (Math.abs(boss.d) < 3.6 && Math.abs(boss.lateral - this.playerX) < 1.62) {
      this.crash(boss);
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

function makeRadarGate(root) {
  const group = new THREE.Group();
  const pylonMat = new THREE.MeshBasicMaterial({ color: 0xff3b47, transparent: true, opacity: 0.92 });
  const barMat = new THREE.MeshBasicMaterial({ color: 0x161b28 });
  const podMat = new THREE.MeshBasicMaterial({ color: 0xffab2e });
  const stripMat = new THREE.MeshBasicMaterial({
    color: 0xff3b47,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.7, 0.28), pylonMat);
    pylon.position.set(side * 5.3, 3.35, 0);
    group.add(pylon);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.45, 0.35), barMat);
  bar.position.set(0, 6.55, 0);
  group.add(bar);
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
    return Math.min(310, 185 + this.trapIndex * 18);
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
    this.trapGap = 1100;
    this.nextTrap = this.trapGap;
    this.strikes = 0;
    this.peakTrapKmh = 0;
    this.cameraGate = makeRadarGate(this.root);
    this.flashOverlay = el('div', 'camera-flash');
    document.getElementById('hud').append(this.flashOverlay);
    this.best = loadBest(this.recordKey);
    this.bestEl.textContent = 'РАДАР · ' + this.best;
    this.hintEl.textContent = 'Пролетай под радаром быстрее цели · береги нитро к камере';
  }

  spawnCoins() {}

  update(dt) {
    if (this.state === 'result') return;
    super.update(dt);
    if (this.state !== 'playing') return;

    const d = this.nextTrap - this.meters;
    const show = d > -8 && d < 320;
    this.cameraGate.visible = show;
    if (show) {
      const road = this.cockpit.highway;
      this.cameraGate.position.set(road.xAt(d), 0, -d);
      this.cameraGate.rotation.y = -Math.atan(road.slopeAt(d));
    }

    this.coinsEl.textContent = `РАДАР #${this.trapIndex + 1} · ЦЕЛЬ ${this.targetKmh()} км/ч · ${Math.max(0, Math.round(d))} м`;

    if (this.meters >= this.nextTrap) {
      const kmh = Math.round(this.speed * 3.6);
      const target = this.targetKmh();
      this.peakTrapKmh = Math.max(this.peakTrapKmh, kmh);
      if (this.flashOverlay) {
        this.flashOverlay.classList.remove('pop');
        void this.flashOverlay.offsetWidth;
        this.flashOverlay.classList.add('pop');
      }
      this.nextTrap += this.trapGap;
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

export function openModes(game) {
  if (document.querySelector('.room')) return;
  const layer = el('div', 'room');
  const box = el('section', 'room-card modes-card');
  const list = el('div', 'modes-list');
  const entries = [
    {
      icon: 'timer',
      title: 'Чекпоинты C1',
      desc: 'Долетай до порталов до конца таймера.',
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
