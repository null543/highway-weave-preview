// The sky, the clouds and the rain.
//
// The sky is a single painted canvas mapped onto one big plane far down the
// road: gradient, stars, sun or moon, and two hazy mountain ridges. It is
// repainted only while the weather is changing, a few times a second, which is
// far cheaper than a shader and never z-fights with anything.

import * as THREE from 'three';
import { cloudTexture } from './textures.js';

const CANVAS_W = 512;
const CANVAS_H = 256;
// Where the world's horizon falls in the canvas — the plane is hung so that
// world y = 0 sits at this row.
const HORIZON_Y = 215;
const CLOUD_COUNT = 12;
const RAIN_COUNT = 240;
const RAIN_Z_NEAR = -1.5;
const RAIN_Z_SPAN = 32.5;
const RAIN_Y_SPAN = 16;
const RAIN_X_SPAN = 30;

function makeRidge(count, seed) {
  const points = [];
  let s = seed;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i <= count; i++) points.push(rnd());
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < count; i++) {
      points[i] = (points[i - 1] + points[i] * 2 + points[i + 1]) / 4;
    }
  }
  return points;
}

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export class Sky {
  constructor(root) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(1000, 470),
      new THREE.MeshBasicMaterial({ map: this.texture, fog: false })
    );
    plane.position.set(0, 160, -450);
    root.add(plane);

    this.ridgeFar = makeRidge(16, 7);
    this.ridgeNear = makeRidge(13, 23);

    this.stars = [];
    let seed = 5;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < 110; i++) {
      this.stars.push({
        x: rnd() * CANVAS_W,
        y: rnd() * HORIZON_Y * 0.8,
        r: 0.4 + rnd() * 1.1,
        a: 0.35 + rnd() * 0.65
      });
    }

    // Clouds: big soft planes hanging in front of the painted sky.
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false
    });
    this.clouds = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      this.cloudMat,
      CLOUD_COUNT
    );
    this.clouds.frustumCulled = false;
    this.clouds.visible = false;
    root.add(this.clouds);

    this.cloudData = [];
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const h = 34 + rnd() * 44;
      this.cloudData.push({
        x: (rnd() - 0.5) * 1040,
        y: 95 + rnd() * 190,
        w: h * (2.4 + rnd() * 1.4),
        h,
        drift: 2 + rnd() * 5
      });
    }
    this.dummy = new THREE.Object3D();

    // Rain: short line segments streaming past the windscreen.
    this.rainPositions = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 6;
      const x = (Math.random() - 0.5) * RAIN_X_SPAN;
      const y = Math.random() * RAIN_Y_SPAN;
      const z = -34 + Math.random() * RAIN_Z_SPAN;
      this.rainPositions[o] = x;
      this.rainPositions[o + 1] = y;
      this.rainPositions[o + 2] = z;
      this.rainPositions[o + 3] = x;
      this.rainPositions[o + 4] = y;
      this.rainPositions[o + 5] = z;
    }
    this.rainGeometry = new THREE.BufferGeometry();
    this.rainGeometry.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xd6e4ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false
    });
    this.rain = new THREE.LineSegments(this.rainGeometry, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    root.add(this.rain);

    this.redrawTimer = 0;
  }

  update(dt, speed, weather, camera, shelter=0) {
    this.redrawTimer -= dt;
    if (weather.dirty && this.redrawTimer <= 0) {
      this.draw(weather.current);
      weather.dirty = false;
      this.redrawTimer = 0.12;
    }

    this.updateClouds(dt, weather.current);
    this.updateRain(dt,speed,weather.current.rain*(1-shelter),camera);
  }

  draw(s) {
    const g = this.ctx;
    const top = `#${s.skyTop.getHexString()}`;
    const hor = `#${s.skyHorizon.getHexString()}`;

    const sky = g.createLinearGradient(0, 0, 0, HORIZON_Y);
    sky.addColorStop(0, top);
    sky.addColorStop(0.68, top);
    sky.addColorStop(1, hor);
    g.fillStyle = sky;
    g.fillRect(0, 0, CANVAS_W, HORIZON_Y);

    g.fillStyle = hor;
    g.fillRect(0, HORIZON_Y, CANVAS_W, CANVAS_H - HORIZON_Y);

    if (s.stars > 0.02) {
      g.fillStyle = '#e6eeff';
      for (const star of this.stars) {
        g.globalAlpha = s.stars * star.a*.48;
        g.beginPath();
        g.arc(star.x, star.y, star.r*.58, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // Sun: a disc with a wide glow that fades out as night comes in.
    const sunX = CANVAS_W * 0.5 + s.sunU * CANVAS_W * 0.4;
    const sunY = HORIZON_Y - s.sunV * 170;
    const sunR = s.sunRadius * CANVAS_H;
    const sunHex = `#${s.sunColor.getHexString()}`;

    const glow = g.createRadialGradient(sunX, sunY, sunR * 0.3, sunX, sunY, sunR * 6.5);
    glow.addColorStop(0, rgba(sunHex, 0.5 * (1 - s.night)));
    glow.addColorStop(1, rgba(sunHex, 0));
    g.fillStyle = glow;
    g.fillRect(sunX - sunR * 7, sunY - sunR * 7, sunR * 14, sunR * 14);

    g.globalAlpha=1-s.night;
    g.fillStyle = sunHex;
    g.beginPath();
    g.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    g.fill();

    g.globalAlpha=1;
    if (s.moon > 0.02) {
      const mx = CANVAS_W * 0.74;
      const my = HORIZON_Y - 150;
      const moonGlow = g.createRadialGradient(mx, my, 4, mx, my, 74);
      moonGlow.addColorStop(0, `rgba(210, 228, 255, ${0.35 * s.moon})`);
      moonGlow.addColorStop(0.55, `rgba(140, 178, 240, ${0.14 * s.moon})`);
      moonGlow.addColorStop(1, 'rgba(210, 228, 255, 0)');
      g.fillStyle = moonGlow;
      g.fillRect(mx - 84, my - 84, 168, 168);

      g.globalAlpha = s.moon;
      g.fillStyle = '#e8f0ff';
      g.beginPath();
      g.arc(mx, my, 17, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(160, 178, 210, 0.28)';
      for (const [dx, dy, r] of [[-5, -4, 4.2], [4.5, 2.5, 3.6], [-2, 6, 2.8]]) {
        g.beginPath();
        g.arc(mx + dx, my + dy, r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // Tokyo urban light-pollution dome above the horizon at dusk/night.
    if (s.night > 0.12) {
      const dome = g.createRadialGradient(CANVAS_W * 0.48, HORIZON_Y, 10, CANVAS_W * 0.48, HORIZON_Y, 220);
      dome.addColorStop(0, `rgba(245, 118, 82, ${0.20 * s.night})`);
      dome.addColorStop(0.32, `rgba(74, 118, 210, ${0.14 * s.night})`);
      dome.addColorStop(0.68, `rgba(28, 42, 88, ${0.09 * s.night})`);
      dome.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = dome;
      g.fillRect(0, HORIZON_Y - 195, CANVAS_W, 195);
    }

    this.drawRidge(g, this.ridgeFar, 94, `#${s.mountainA.getHexString()}`, hor, true);
    this.drawRidge(g, this.ridgeNear, 52, `#${s.mountainB.getHexString()}`, hor, false);

    // Layered distant Tokyo skyline silhouette along the horizon at night so
    // 3D towers merge seamlessly into the urban horizon without hard cutoff.
    if (s.night > 0.20) {
      let sseed = 3137;
      const srnd = () => ((sseed = Math.imul(sseed, 1664525) + 1013904223 >>> 0) / 4294967296);
      g.fillStyle = `rgba(10, 14, 28, ${0.58 * s.night})`;
      for (let x = 0; x < CANVAS_W; ) {
        const bw = 6 + Math.floor(srnd() * 14);
        const bh = 6 + Math.floor(srnd() ** 1.5 * 24);
        g.fillRect(x, HORIZON_Y - bh, bw, bh + 2);
        x += bw + Math.floor(srnd() * 3);
      }
      g.fillStyle = `rgba(6, 10, 22, ${0.72 * s.night})`;
      for (let x = 0; x < CANVAS_W; ) {
        const bw = 5 + Math.floor(srnd() * 10);
        const bh = 4 + Math.floor(srnd() ** 1.6 * 16);
        g.fillRect(x, HORIZON_Y - bh, bw, bh + 2);
        x += bw + Math.floor(srnd() * 4);
      }
    }

    // Distant Tokyo bay/foothill lights along the base of the horizon at night.
    if (s.night > 0.25) {
      let lseed = 8191;
      const lrnd = () => ((lseed = Math.imul(lseed, 1664525) + 1013904223 >>> 0) / 4294967296);
      const colors = ['#ffd084', '#7ed8f5', '#e84a62'];
      g.globalAlpha = Math.min(1, s.night * 0.78);
      for (let i = 0; i < 110; i++) {
        const lx = lrnd() * CANVAS_W;
        const ly = HORIZON_Y - 1 - lrnd() * 12;
        const roll = lrnd();
        g.fillStyle = roll < 0.62 ? colors[0] : roll < 0.88 ? colors[1] : colors[2];
        g.fillRect(lx, ly, 1.3, 1.3);
      }
      g.globalAlpha = 1;
    }

    this.texture.needsUpdate = true;
  }

  drawRidge(g, points, maxHeight, colorHex, horizonHex, fuji = false) {
    const n = points.length - 1;
    g.beginPath();
    g.moveTo(0, HORIZON_Y);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = t * CANVAS_W;
      // Tapered to nothing at both edges so the ridge never ends in a wall.
      let h = points[i] * Math.sin(t * Math.PI) * maxHeight;
      if (fuji) {
        const dt = (t - 0.34) / 0.14;
        h = Math.max(h, Math.exp(-dt * dt * 1.6) * maxHeight * 1.06);
      }
      g.lineTo(x, HORIZON_Y - h);
    }
    g.lineTo(CANVAS_W, HORIZON_Y);
    g.closePath();

    // Haze swallows the foot of every mountain.
    const grad = g.createLinearGradient(0, HORIZON_Y - maxHeight, 0, HORIZON_Y);
    grad.addColorStop(0, colorHex);
    grad.addColorStop(0.86, horizonHex);
    g.fillStyle = grad;
    g.fill();
  }

  updateClouds(dt, s) {
    const visible = s.clouds > 0.04;
    this.clouds.visible = visible;
    if (!visible) return;

    this.cloudMat.opacity = Math.min(0.85, s.clouds * 0.8);
    this.cloudMat.color.copy(s.cloudColor);

    for (let i = 0; i < CLOUD_COUNT; i++) {
      const cloud = this.cloudData[i];
      cloud.x += cloud.drift * dt;
      if (cloud.x > 520) cloud.x -= 1040;

      this.dummy.position.set(cloud.x, cloud.y, -425);
      this.dummy.scale.set(cloud.w, cloud.h, 1);
      this.dummy.updateMatrix();
      this.clouds.setMatrixAt(i, this.dummy.matrix);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
  }

  updateRain(dt, speed, rain, camera) {
    const active = rain > 0.03;
    this.rain.visible = active;
    if (!active) return;

    this.rainMat.opacity = Math.min(.4,rain*.36);
    // Drops live in a box around the camera; the road supplies their motion.
    this.rain.position.x = camera.position.x;

    const pos = this.rainPositions;
    const fall = 22;
    const length = 0.22 + speed * 0.008;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const o = i * 6;
      let x = pos[o];
      let y = pos[o + 1];
      let z = pos[o + 2];

      y -= fall * dt;
      z += speed * dt;

      if (y < 0) {
        y += RAIN_Y_SPAN;
        x = (Math.random() - 0.5) * RAIN_X_SPAN;
      }
      if (z > RAIN_Z_NEAR) {
        z -= RAIN_Z_SPAN;
        x = (Math.random() - 0.5) * RAIN_X_SPAN;
      }

      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      pos[o + 3] = x;
      pos[o + 4] = y + length;
      pos[o + 5] = z + length * 0.35;
    }
    this.rainGeometry.attributes.position.needsUpdate = true;
  }
}
