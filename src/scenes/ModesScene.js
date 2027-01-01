import * as THREE from 'three';
import { DriveScene } from './DriveScene.js';
import { WeaveTraffic } from '../weave.js';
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
