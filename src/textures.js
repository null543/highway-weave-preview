// Canvas-painted textures. Everything is drawn in code — there are no image
// files to load — and each factory returns a fresh texture so a scene's
// teardown can dispose it without touching another scene's copy.

import * as THREE from 'three';

/// A white disc fading to nothing at its edge. Tint it for shadows, light
/// pools, headlights — anything that needs a soft round falloff.
export function softDiscTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/// Dark grainy tarmac, tiled along the road.
export function asphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');

  g.fillStyle = '#3a3d44';
  g.fillRect(0, 0, 128, 128);

  // Coarse aggregate, so the road catches light unevenly as it scrolls.
  for (let i = 0; i < 2600; i++) {
    const v = 40 + Math.floor(Math.random() * 60);
    g.fillStyle = `rgba(${v}, ${v}, ${v + 4}, ${0.2 + Math.random() * 0.4})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.7, 1.7);
  }
  // A few lighter worn patches.
  for (let i = 0; i < 16; i++) {
    const v = 70 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgba(${v}, ${v}, ${v}, 0.12)`;
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 8 + Math.random() * 18, 0, Math.PI * 2);
    g.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/// A soft bank of cloud, white on transparent, tinted by the weather.
export function cloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  for (let i = 0; i < 18; i++) {
    const x = 46 + Math.random() * 164;
    const y = 48 + Math.random() * 44;
    const r = 22 + Math.random() * 34;
    const grad = g.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/// The instrument cluster: two lit dials with needles, glazing in the dark.
export function instrumentTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const g = canvas.getContext('2d');

  g.fillStyle = '#05070c';
  g.fillRect(0, 0, 256, 96);

  const dial = (cx, cy, r, accent, needle) => {
    g.strokeStyle = 'rgba(120, 170, 255, 0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = accent;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, r - 6, Math.PI * 0.75, Math.PI * 1.85);
    g.stroke();

    g.strokeStyle = 'rgba(200, 225, 255, 0.8)';
    g.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (Math.PI * 1.1 * i) / 10;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.beginPath();
      g.moveTo(cx + c * (r - 8), cy + s * (r - 8));
      g.lineTo(cx + c * (r - 13), cy + s * (r - 13));
      g.stroke();
    }

    const na = Math.PI * 0.75 + Math.PI * 1.1 * needle;
    g.strokeStyle = '#ff5a78';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(na) * (r - 15), cy + Math.sin(na) * (r - 15));
    g.stroke();

    g.fillStyle = '#0b0e16';
    g.beginPath();
    g.arc(cx, cy, 5, 0, Math.PI * 2);
    g.fill();
  };

  dial(72, 56, 40, '#49e0ff', 0.62);
  dial(186, 56, 40, '#ff9a3c', 0.38);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}


/// Glowing chevrons painted on the tarmac: a boost strip, seen from above.
export function boostPadTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');

  // Chevrons whose point faces up the texture: forwards, away from the car.
  for (let i = 0; i < 3; i++) {
    const y = 30 + i * 76;
    g.strokeStyle = 'rgba(255, 190, 60, 0.32)';
    g.lineWidth = 26;
    g.beginPath();
    g.moveTo(12, y + 50);
    g.lineTo(64, y);
    g.lineTo(116, y + 50);
    g.stroke();

    g.strokeStyle = 'rgba(130, 240, 255, 0.95)';
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(14, y + 48);
    g.lineTo(64, y);
    g.lineTo(114, y + 48);
    g.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/// Asymmetric dual-beam xenon/LED headlight pattern projected onto the road.
export function headlightBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  // Soft wide spread covering the lane ahead.
  const wide = g.createRadialGradient(64, 240, 8, 64, 150, 150);
  wide.addColorStop(0, 'rgba(240, 247, 255, 0.55)');
  wide.addColorStop(0.5, 'rgba(215, 232, 255, 0.2)');
  wide.addColorStop(1, 'rgba(180, 210, 255, 0)');
  g.fillStyle = wide;
  g.fillRect(0, 0, 128, 256);
  // Crisp twin beam cores with subtle left-hand kick-up (Japanese left-side traffic style).
  for (const [cx, reach] of [[40, 225], [88, 195]]) {
    const beam = g.createRadialGradient(cx, 250, 4, cx, 250 - reach * 0.42, reach * 0.58);
    beam.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    beam.addColorStop(0.28, 'rgba(232, 244, 255, 0.5)');
    beam.addColorStop(1, 'rgba(200, 228, 255, 0)');
    g.fillStyle = beam;
    g.fillRect(0, 0, 128, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
