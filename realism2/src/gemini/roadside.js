import * as THREE from 'three';

// Shared roadside shading, acoustic panel atlas and headlight-reactive
// delineators for G5. Zero extra render passes and batched instancing.

export function enhanceBarrierMaterial(material) {
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'highway-light-rail-barrier';
  material.onBeforeCompile = shader => {
    prevCompile?.(shader);
    // Long-period concrete batch variation + wet lower road-spray darkening
    // + anti-strobe contrast compression at distance.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        float bSide = hwPos.x < 0. ? 1.7 : 4.3;
        float bBatch = 1. + .048 * sin(sMod * .17 + bSide) + .032 * sin(sMod * .089 + 1.9 * bSide);
        float bBase = 1. - smoothstep(.04, .30, vMapUv.x);
        float bWet = hwBeam.w;
        float bStrobe = 1. - smoothstep(28., 88., ahead);
        vec3 bAvg = vec3(dot(outgoingLight, vec3(.2126, .7152, .0722)));
        outgoingLight = mix(mix(bAvg, outgoingLight, .62), outgoingLight, bStrobe);
        outgoingLight *= bBatch * (1. - .34 * bWet * bBase);
        outgoingLight += hwSky * bWet * bBase * .035 * (1. - skyShelter);
        #include <opaque_fragment>
      `
    );
  };
}

export function acousticAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');

  for (let v = 0; v < 4; v++) {
    const ox = v * 256;
    g.save();
    g.translate(ox, 0);

    let seed = 9103 + v * 1777;
    const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);

    // Base weathered galvanized steel / aluminum tone per variant.
    const topCol = ['#3f4754', '#373f4b', '#333d4b', '#3b434f'][v];
    const midCol = ['#6d7887', '#5e6875', '#616c7b', '#667180'][v];
    const lowCol = ['#3d4450', '#353b45', '#39404b', '#383e48'][v];
    const face = g.createLinearGradient(0, 0, 0, 512);
    face.addColorStop(0, topCol);
    face.addColorStop(0.14, midCol);
    face.addColorStop(0.76, lowCol);
    face.addColorStop(1, '#1d2128');
    g.fillStyle = face;
    g.fillRect(0, 0, 256, 512);

    if (v === 2) {
      // Variant 2: Shutoko smoked translucent upper sightline polycarbonate bay.
      const poly = g.createLinearGradient(0, 26, 0, 210);
      poly.addColorStop(0, '#2a3748');
      poly.addColorStop(0.5, '#3b4d63');
      poly.addColorStop(1, '#222c38');
      g.fillStyle = poly;
      g.fillRect(16, 26, 224, 184);
      // Subtle diagonal reflection glint across smoked acrylic.
      g.fillStyle = 'rgba(182, 206, 228, 0.11)';
      g.beginPath();
      g.moveTo(46, 26);
      g.lineTo(106, 26);
      g.lineTo(54, 210);
      g.lineTo(16, 210);
      g.closePath();
      g.fill();
      // Internal framing mullions.
      g.fillStyle = '#1b222e';
      g.fillRect(16, 206, 224, 10);
      g.fillRect(125, 26, 6, 184);
      // Fastener clips along frame edge.
      g.fillStyle = '#8b96a6';
      for (const fy of [58, 118, 178]) {
        g.fillRect(18, fy, 7, 5);
        g.fillRect(231, fy, 7, 5);
      }
    }

    // Wide band-limited acoustic cassettes (anti-moire: ~60-68 px tall, not 1px stripes).
    const cassetteStart = v === 2 ? 220 : 28;
    const cassetteH = v === 2 ? 68 : 76;
    for (let y = cassetteStart; y < 484; y += cassetteH) {
      const h = Math.min(cassetteH - 4, 484 - y);
      if (h < 22) break;
      const toneShift = (rand() - 0.5) * 14;
      g.fillStyle = `rgba(${toneShift > 0 ? 200 : 12}, ${toneShift > 0 ? 208 : 16}, ${toneShift > 0 ? 220 : 22}, ${Math.abs(toneShift) / 220})`;
      g.fillRect(14, y, 228, h);

      // Soft recessed louver channel (broad anti-aliased shade, zero zebra strobe).
      const rib = g.createLinearGradient(0, y, 0, y + h);
      rib.addColorStop(0, 'rgba(18, 22, 30, 0.52)');
      rib.addColorStop(0.18, 'rgba(190, 202, 216, 0.14)');
      rib.addColorStop(0.55, 'rgba(0, 0, 0, 0.0)');
      rib.addColorStop(0.86, 'rgba(18, 22, 30, 0.28)');
      rib.addColorStop(1, 'rgba(10, 14, 20, 0.58)');
      g.fillStyle = rib;
      g.fillRect(14, y, 228, h);

      // Corner fastener bolts on each cassette.
      for (const bx of [22, 228]) {
        for (const by of [y + 10, y + h - 14]) {
          g.fillStyle = '#181e28';
          g.fillRect(bx - 1, by - 1, 7, 7);
          g.fillStyle = '#9aa4b2';
          g.fillRect(bx, by, 5, 5);
          g.fillStyle = '#4f5866';
          g.fillRect(bx + 2, by + 2, 2, 2);
        }
      }
    }

    if (v === 3) {
      // Variant 3: recessed maintenance access hatch with bolted rim.
      g.fillStyle = '#252c36';
      g.fillRect(148, 260, 74, 156);
      g.strokeStyle = '#7e8999';
      g.lineWidth = 3;
      g.strokeRect(150, 262, 70, 152);
      g.fillStyle = '#4b5563';
      g.fillRect(154, 266, 62, 144);
      for (const hy of [276, 336, 396]) {
        g.fillStyle = '#a4aebc';
        g.fillRect(158, hy, 5, 5);
        g.fillRect(207, hy, 5, 5);
      }
      g.fillStyle = '#1c222b';
      g.fillRect(164, 326, 8, 26);
    }

    // Subtle vertical rain-runoff weathering streaks (stronger on variant 1).
    const streakCount = v === 1 ? 26 : 14;
    for (let i = 0; i < streakCount; i++) {
      const sx = 18 + rand() * 220;
      const sw = 3 + rand() * 12;
      const sh = 60 + rand() * 280;
      const sy = rand() * 180;
      g.fillStyle = `rgba(14, 16, 22, ${0.06 + rand() * (v === 1 ? 0.14 : 0.08)})`;
      g.fillRect(sx, sy, sw, sh);
    }

    // Fine mineral/grime speckle.
    for (let i = 0; i < 650; i++) {
      g.fillStyle = rand() > 0.5 ? 'rgba(12,14,18,0.12)' : 'rgba(200,208,218,0.06)';
      g.fillRect(14 + rand() * 228, rand() * 512, 2 + rand() * 6, 2 + rand() * 4);
    }

    // Left/right dark H-beam vertical flanges & bolted clips.
    for (const fx of [0, 240]) {
      g.fillStyle = '#151b24';
      g.fillRect(fx, 0, 16, 512);
      g.fillStyle = '#3f4958';
      g.fillRect(fx + (fx === 0 ? 2 : 4), 0, 9, 512);
      g.fillStyle = '#7e8999';
      g.fillRect(fx + (fx === 0 ? 11 : 3), 0, 2, 512);
    }

    // Top weather-cap beam & bottom bolted mounting rail.
    g.fillStyle = '#171d26';
    g.fillRect(0, 0, 256, 24);
    g.fillStyle = '#8b99a8';
    g.fillRect(0, 4, 256, 5);
    g.fillStyle = '#0d1118';
    g.fillRect(0, 22, 256, 4);

    // Bottom road-spray grime & tire splash band blending into concrete barrier.
    const grime = g.createLinearGradient(0, 390, 0, 512);
    grime.addColorStop(0, 'rgba(16, 14, 12, 0)');
    grime.addColorStop(0.58, 'rgba(18, 16, 14, 0.42)');
    grime.addColorStop(1, 'rgba(14, 12, 10, 0.80)');
    g.fillStyle = grime;
    g.fillRect(0, 390, 256, 122);

    // Base steel flange plate with anchor bolts.
    g.fillStyle = '#202630';
    g.fillRect(0, 492, 256, 20);
    g.fillStyle = '#657080';
    for (let bx = 28; bx < 240; bx += 48) {
      g.fillRect(bx, 497, 8, 8);
      g.fillStyle = '#252b34';
      g.fillRect(bx + 2, 499, 4, 4);
      g.fillStyle = '#657080';
    }

    g.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function enhanceSoundWallMaterial(material) {
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'highway-light-rail-soundwall';
  material.onBeforeCompile = shader => {
    prevCompile?.(shader);
    shader.vertexShader = 'attribute float panelVariant;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n vMapUv.x=(panelVariant+.008+.984*vMapUv.x)/4.;'
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        float swBatch = .94 + .12 * fract(sin(floor(sMod / 4.5) * 12.9898 + (hwPos.x < 0. ? 1.7 : 4.1)) * 43758.5453);
        float swBase = 1. - smoothstep(.04, .28, vMapUv.y);
        float swWet = hwBeam.w;
        float swAntiMoire = 1. - smoothstep(32., 100., ahead);
        vec3 swAvg = vec3(dot(outgoingLight, vec3(.2126, .7152, .0722)));
        outgoingLight = mix(mix(swAvg, outgoingLight, .58), outgoingLight, swAntiMoire);
        outgoingLight *= swBatch * (1. - .28 * swWet * swBase);
        #ifdef USE_FOG
          float swPop = smoothstep(215., 300., vFogDepth);
          outgoingLight = mix(outgoingLight, fogColor, swPop * .92);
        #endif
        #include <opaque_fragment>
      `
    );
  };
}

function reflectorTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  // Dark steel delineator housing rim.
  g.fillStyle = '#14171d';
  g.fillRect(0, 0, 64, 64);
  // Subtle micro-prismatic reflective lens centered inside housing.
  const lens = g.createRadialGradient(32, 32, 4, 32, 32, 26);
  lens.addColorStop(0, '#ffffff');
  lens.addColorStop(0.68, '#d8d8d8');
  lens.addColorStop(1, '#404040');
  g.fillStyle = lens;
  g.fillRect(10, 12, 44, 40);
  // Subtle diamond micro-prism facets.
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 12; y < 52; y += 8) {
    for (let x = 10; x < 54; x += 8) {
      g.fillRect(x, y, 4, 4);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createRetroreflectorMaterial(light) {
  const mat = new THREE.MeshBasicMaterial({
    map: reflectorTexture(),
    color: 0xffffff,
    fog: true
  });
  mat.customProgramCacheKey = () => 'highway-retroreflector';
  mat.onBeforeCompile = shader => {
    shader.uniforms.hwBeam = { value: light.beam };
    shader.uniforms.hwStreet = { value: light.street };
    shader.vertexShader = 'varying vec3 hwPos;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
          #include <project_vertex>
          vec4 hwVertex = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            hwVertex = instanceMatrix * hwVertex;
          #endif
          hwPos = (modelMatrix * hwVertex).xyz;
        `
      );
    shader.fragmentShader = 'varying vec3 hwPos; uniform vec4 hwBeam, hwStreet;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
          float ahead = -hwPos.z;
          float span = .90 + .21 * max(ahead, 0.);
          float axis = hwPos.x - hwBeam.x - ahead * hwBeam.y;
          float align = exp2(-1.45 * (axis / span) * (axis / span));
          float dist = smoothstep(3.5, 11., ahead) * (1. - smoothstep(46., 92., ahead));
          float row = mod(ahead + hwStreet.x + 9., 18.) - 9.;
          float wash = exp2(-.05 * row * row) * hwStreet.z;
          float lumaMask = smoothstep(.18, .65, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
          float glow = (.10 + .12 * wash) + lumaMask * (.06 + .92 * align * dist * hwBeam.z * (1. + .18 * hwBeam.w));
          outgoingLight *= glow;
          #include <opaque_fragment>
        `
      );
  };
  return mat;
}
