// Weather and time of day, as six presets that slide into one another.
//
// Every preset describes the same handful of numbers and colours: the sky, the
// haze, the sun or moon, how hard it rains, how wet the tarmac is, whether the
// streetlights are lit. The current state is always a blend, so the world can
// move from a golden evening into rain without a single hard change anywhere.

import * as THREE from 'three';

const PRESETS = [
  { // Golden hour
    skyTop: 0x291e60, skyHorizon: 0xff856f,
    sunColor: 0xfff0c4, sunU: 0.16, sunV: 0.1, sunRadius: 0.085, moon: 0,
    fogNear: 70, fogFar: 340,
    ambient: 0xffcfae, ambientI: 1.05,
    dir: 0xffb074, dirI: 2.5,
    rain: 0, wet: 0.6, night: 0.38, lamp: 1, clouds: 0.55,
    cloudColor: 0xff9e86, terrain: 0x242340,
    mountainA: 0x7a5a72, mountainB: 0x3c3350, stars: 0.15
  },
  { // Clear day
    skyTop: 0x2f7fd6, skyHorizon: 0xbfe0ff,
    sunColor: 0xffffff, sunU: -0.15, sunV: 0.55, sunRadius: 0.06, moon: 0,
    fogNear: 90, fogFar: 370,
    ambient: 0xd2e6ff, ambientI: 1.35,
    dir: 0xffffff, dirI: 3,
    rain: 0, wet: 0, night: 0, lamp: 0, clouds: 0.7,
    cloudColor: 0xffffff, terrain: 0x4e7a3a,
    mountainA: 0x93b2c9, mountainB: 0x54748a, stars: 0
  },
  { // Rain
    skyTop: 0x242a53, skyHorizon: 0x736996,
    sunColor: 0xdfe6ec, sunU: 0.32, sunV: 0.45, sunRadius: 0.05, moon: 0,
    fogNear: 30, fogFar: 175,
    ambient: 0xa4b4c4, ambientI: 0.95,
    dir: 0xb8c4d0, dirI: 1.1,
    rain: 1, wet: 1, night: 0.35, lamp: 0.85, clouds: 1,
    cloudColor: 0x8a95a2, terrain: 0x252641,
    mountainA: 0x76838f, mountainB: 0x414c56, stars: 0
  },
  { // Foggy morning
    skyTop: 0x93a8ba, skyHorizon: 0xdde6ea,
    sunColor: 0xfff6de, sunU: -0.28, sunV: 0.2, sunRadius: 0.045, moon: 0,
    fogNear: 10, fogFar: 110,
    ambient: 0xd0dae2, ambientI: 1.15,
    dir: 0xf2efe0, dirI: 1,
    rain: 0.1, wet: 0.55, night: 0.12, lamp: 0.55, clouds: 0.75,
    cloudColor: 0xd8e0e6, terrain: 0x4d5a44,
    mountainA: 0xa9b8c0, mountainB: 0x82929c, stars: 0
  },
  { // Night
    skyTop: 0x04070f, skyHorizon: 0x4c427e,
    sunColor: 0xdfe8ff, sunU: -0.3, sunV: 0.62, sunRadius: 0.045, moon: 1,
    fogNear: 50, fogFar: 240,
    ambient: 0x6a7cb4, ambientI: 0.85,
    dir: 0xa8b8ff, dirI: 0.95,
    rain: 0, wet: 0.36, night: 1, lamp: 1, clouds: 0.35,
    cloudColor: 0x27314c, terrain: 0x1d2634,
    mountainA: 0x1d2740, mountainB: 0x0e1424, stars: 1
  },
  { // Rain after midnight
    skyTop: 0x050a19, skyHorizon: 0x423e68,
    sunColor: 0xbbe2ff, sunU: .25, sunV: .56, sunRadius: .03, moon: .35,
    fogNear: 28, fogFar: 206,
    ambient: 0x8097cb, ambientI: .97,
    dir: 0xb6cbff, dirI: .88,
    rain: .88, wet: 1, night: 1, lamp: 1, clouds: .88,
    cloudColor: 0x222949, terrain: 0x12182c,
    mountainA: 0x151f39, mountainB: 0x101523, stars: 0
  }
];

const COLOR_KEYS = [
  'skyTop', 'skyHorizon', 'sunColor', 'ambient', 'dir',
  'cloudColor', 'terrain', 'mountainA', 'mountainB'
];

const NUMBER_KEYS = [
  'sunU', 'sunV', 'sunRadius', 'moon', 'fogNear', 'fogFar',
  'ambientI', 'dirI', 'rain', 'wet', 'night', 'lamp', 'clouds', 'stars'
];

function makeState(preset) {
  const state = {};
  for (const key of COLOR_KEYS) state[key] = new THREE.Color(preset[key]);
  for (const key of NUMBER_KEYS) state[key] = preset[key];
  return state;
}

function copyState(dst, src) {
  for (const key of COLOR_KEYS) dst[key].copy(src[key]);
  for (const key of NUMBER_KEYS) dst[key] = src[key];
}

function lerpState(dst, a, b, t) {
  for (const key of COLOR_KEYS) dst[key].lerpColors(a[key], b[key], t);
  for (const key of NUMBER_KEYS) dst[key] = a[key] + (b[key] - a[key]) * t;
}

export class Weather {
  /// `start` is the preset the world begins in; `hold` pins it there for good.
  constructor(start = 0, hold = false,random=Math.random) {
    this.random=random;
    this.states = PRESETS.map(makeState);
    this.current = makeState(PRESETS[start]);
    this.from = makeState(PRESETS[start]);
    this.to = this.states[start];
    this.index = start;
    this.hold = hold;
    this.blend = 1;
    this.timer = 24 + this.random() * 12;
    this.dirty = true;
  }

  update(dt) {
    if (!this.hold) {
      this.timer -= dt;
      if (this.timer <= 0 && this.blend >= 1) {
        let pick = this.index;
        while (pick === this.index) pick = Math.floor(this.random() * this.states.length);
        copyState(this.from, this.current);
        this.to = this.states[pick];
        this.index = pick;
        this.blend = 0;
        this.timer = 26 + this.random() * 14;
      }
    }

    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 10);
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      lerpState(this.current, this.from, this.to, t);
      this.dirty = true;
      if (this.blend >= 1) copyState(this.current, this.to);
    }
  }

  playback(a,b,t){
    // A held weather preset has identical sky samples throughout a replay.
    // Avoid repainting and uploading the entire skyline on every timer tick.
    if(this.hold)return;
    lerpState(this.current,a,b,t);
    this.dirty=true;
  }

  /// Pushes the blended state into the scene's fog, background and the two
  /// lights. Everything else in the world reads `this.current` itself.
  apply(scene, ambient, sun) {
    const s = this.current;

    scene.fog.color.copy(s.skyHorizon);
    scene.fog.near = s.fogNear;
    scene.fog.far = s.fogFar;
    if (scene.background && scene.background.isColor) scene.background.copy(s.skyHorizon);

    ambient.color.copy(s.ambient);
    ambient.intensity = s.ambientI;

    sun.color.copy(s.dir);
    sun.intensity = s.dirI;
    // The light comes from where the sun is drawn in the sky.
    sun.position.set(s.sunU * 60 - 10, 18 + s.sunV * 60, -40);
  }
}
