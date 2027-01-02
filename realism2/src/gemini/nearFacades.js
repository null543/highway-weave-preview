import * as THREE from 'three';

// Original procedural volumetric near-facade geometry, baked contact AO
// and paired albedo/emissive atlases created for Highway Weave (Photorealism 2.0, G6).
// Zero external third-party textures or models are used by this module.

function pushBox(out, x0, x1, y0, y1, z0, z1, uvFn, aoFn) {
  const faces = [
    // +X (right)
    { n: [1, 0, 0], f: '+x', v: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] },
    // -X (left)
    { n: [-1, 0, 0], f: '-x', v: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] },
    // +Y (top)
    { n: [0, 1, 0], f: '+y', v: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]] },
    // -Y (bottom)
    { n: [0, -1, 0], f: '-y', v: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] },
    // +Z (front / approaching driver)
    { n: [0, 0, 1], f: '+z', v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
    // -Z (back)
    { n: [0, 0, -1], f: '-z', v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] }
  ];
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const face of faces) {
    const base = out.pos.length / 3;
    for (let k = 0; k < 4; k++) {
      const [px, py, pz] = face.v[k];
      const [cu, cv] = corners[k];
      const [u, v] = uvFn(face.f, cu, cv);
      const ao = aoFn(face.f, cu, cv, py);
      out.pos.push(px, py, pz);
      out.norm.push(face.n[0], face.n[1], face.n[2]);
      out.uv.push(u, v);
      out.col.push(ao, ao, ao);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

export function buildNearFacadeGeometry() {
  const out = { pos: [], norm: [], uv: [], col: [], idx: [] };

  // Atlas V bands (flipY = true):
  //   0.00..0.56 -> 5 stories of detailed recessed windows & masonry
  //   0.56..0.82 -> upper fascia (selective muted signage on 4/8 tiles, concrete on 4/8)
  //   0.82..0.92 -> dark louvered mechanical / technical floor
  //   0.92..1.00 -> weathered concrete trim / ledges / pilasters / parapets
  const trimUv = (f, u, v) => [0.06 + u * 0.88, 0.926 + v * 0.068];
  const mechUv = (f, u, v) => [0.04 + u * 0.92, 0.824 + v * 0.092];

  // 1. Recessed main building core (windows sit back behind 3D ledges & pilasters).
  pushBox(
    out, -0.468, 0.468, -0.50, 0.44, -0.472, 0.472,
    (f, u, v) => {
      if (f === '+y' || f === '-y') return trimUv(f, u, v);
      if (f === '+x' || f === '-x') return [u, v * 0.555];
      return [u, v * 0.815];
    },
    (f, u, v, py) => {
      if (f === '+y') return 0.48;
      // Baked sidewalk contact shadow at base & under-parapet contact shadow at top.
      const baseAo = 0.44 + 0.56 * THREE.MathUtils.smoothstep(py, -0.50, -0.34);
      const topAo = 0.56 + 0.44 * (1 - THREE.MathUtils.smoothstep(py, 0.30, 0.44));
      const edgeAo = 0.72 + 0.28 * Math.min(1, Math.min(u, 1 - u) * 5);
      return baseAo * topAo * edgeAo;
    }
  );

  // 2. Volumetric 3D horizontal concrete window ledges / floor slab eyebrows.
  const ledgeLevels = [-0.305, -0.145, 0.015, 0.175];
  for (const ly of ledgeLevels) {
    pushBox(
      out, -0.506, 0.506, ly - 0.013, ly + 0.013, -0.504, 0.504,
      trimUv,
      (f, u, v) => (f === '-y' ? 0.42 : f === '+y' ? 0.94 : 0.76 + 0.16 * v)
    );
  }

  // 3. Vertical structural concrete pilasters / mullions framing recessed window bays.
  for (const pz of [-0.31, 0.0, 0.31]) {
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -0.502 : 0.466;
      const x1 = side < 0 ? -0.466 : 0.502;
      pushBox(
        out, x0, x1, -0.495, 0.442, pz - 0.019, pz + 0.019,
        trimUv,
        (f, u, v) => (f === '+y' || f === '-y' ? 0.46 : 0.62 + 0.30 * Math.sin(v * Math.PI))
      );
    }
  }
  // Approach-face pilasters on +Z (and corner frames on -Z) for 3D depth on arrival & rewind.
  for (const px of [-0.21, 0.21]) {
    pushBox(
      out, px - 0.022, px + 0.022, -0.495, 0.442, 0.468, 0.504,
      trimUv,
      (f, u, v) => (f === '+y' || f === '-y' ? 0.46 : 0.64 + 0.28 * Math.sin(v * Math.PI))
    );
  }
  for (const side of [-1, 1]) {
    for (const zSide of [-1, 1]) {
      const x0 = side < 0 ? -0.504 : 0.466;
      const x1 = side < 0 ? -0.466 : 0.504;
      const z0 = zSide < 0 ? -0.504 : 0.468;
      const z1 = zSide < 0 ? -0.468 : 0.504;
      pushBox(
        out, x0, x1, -0.498, 0.444, z0, z1,
        trimUv,
        (f, u, v) => 0.58 + 0.32 * v
      );
    }
  }

  // 4. Stepped 3D roof parapets & overhanging coping lip.
  const parapets = [
    [-0.508, 0.508, 0.44, 0.50, 0.455, 0.508],
    [-0.508, 0.508, 0.44, 0.50, -0.508, -0.455],
    [-0.508, -0.455, 0.44, 0.50, -0.455, 0.455],
    [0.455, 0.508, 0.44, 0.50, -0.455, 0.455]
  ];
  for (const [x0, x1, y0, y1, z0, z1] of parapets) {
    pushBox(
      out, x0, x1, y0, y1, z0, z1,
      trimUv,
      (f, u, v) => (f === '+y' ? 0.90 : f === '-y' ? 0.40 : 0.46 + 0.42 * v)
    );
  }

  // 5. Recessed stepped mechanical / technical penthouse + two HVAC louver housings.
  pushBox(
    out, -0.34, 0.34, 0.44, 0.568, -0.36, 0.36,
    (f, u, v) => (f === '+y' ? trimUv(f, u, v) : mechUv(f, u, v)),
    (f, u, v, py) => (f === '+y' ? 0.78 : 0.38 + 0.54 * THREE.MathUtils.smoothstep(py, 0.44, 0.55))
  );
  // Roofline cap lip over mechanical penthouse.
  pushBox(
    out, -0.355, 0.355, 0.556, 0.576, -0.375, 0.375,
    trimUv,
    (f) => (f === '-y' ? 0.38 : 0.86)
  );
  // Two stepped HVAC cooling units seated forward of the penthouse.
  for (const ux of [-0.21, 0.21]) {
    pushBox(
      out, ux - 0.11, ux + 0.11, 0.44, 0.525, 0.36, 0.445,
      mechUv,
      (f, u, v) => (f === '+y' ? 0.74 : 0.42 + 0.44 * v)
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  geo.setIndex(out.idx);
  return geo;
}

const SIGN_META = [
  { jp: '夜桜', en: 'SAKURA', tag: 'FM 82.4', neon: '#c9436b' },
  null,
  { jp: '食堂', en: 'RAMEN', tag: 'OPEN 24H', neon: '#c78a3e' },
  null,
  { jp: '湾岸', en: 'BAYSIDE', tag: 'P / 24H', neon: '#3eaec4' },
  null,
  { jp: '深夜', en: 'MIDNIGHT', tag: 'TUNING', neon: '#7c6bc4' },
  null
];

export function nearFacadeAtlases() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext('2d');

  const e = document.createElement('canvas');
  e.width = 1024;
  e.height = 512;
  const eg = e.getContext('2d');
  eg.fillStyle = '#000000';
  eg.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 8; i++) {
    let seed = 6203 + i * 1993;
    const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);

    g.save();
    g.translate(i * 256, 0);
    eg.save();
    eg.translate(i * 128, 0);

    // Base concrete wall tone (alternating dark slate, warm charcoal, cool precast).
    const baseWall = ['#141822', '#181b24', '#121720', '#1a1c24', '#131922', '#171a22', '#141722', '#181b23'][i];
    g.fillStyle = baseWall;
    g.fillRect(0, 0, 256, 1024);

    // Band 1: y = 0..82 (v = 0.92..1.00) Weathered architectural concrete trim/ledges/parapets.
    const trimGrad = g.createLinearGradient(0, 0, 0, 82);
    trimGrad.addColorStop(0, '#464d59');
    trimGrad.addColorStop(0.28, '#2d333d');
    trimGrad.addColorStop(0.84, '#242933');
    trimGrad.addColorStop(1, '#14171f');
    g.fillStyle = trimGrad;
    g.fillRect(0, 0, 256, 82);
    // Subtle vertical formwork seams & rain drip weathering on concrete trim.
    for (let x = 0; x < 256; x += 64) {
      g.fillStyle = 'rgba(10,12,16,0.48)';
      g.fillRect(x, 0, 2, 82);
    }
    for (let k = 0; k < 28; k++) {
      g.fillStyle = `rgba(12,14,18,${0.10 + rand() * 0.14})`;
      g.fillRect(rand() * 256, rand() * 20, 2 + rand() * 7, 30 + rand() * 52);
    }

    // Band 2: y = 82..184 (v = 0.82..0.92) Dark louvered technical / mechanical floor.
    g.fillStyle = '#0c1018';
    g.fillRect(0, 82, 256, 102);
    for (let y = 92; y < 176; y += 7) {
      g.fillStyle = '#1e2634';
      g.fillRect(10, y, 236, 3);
      g.fillStyle = '#06080e';
      g.fillRect(10, y + 3, 236, 4);
    }
    // Mechanical access door frame.
    g.fillStyle = '#1d222c';
    g.fillRect(184, 106, 44, 72);
    g.strokeStyle = '#384152';
    g.lineWidth = 2;
    g.strokeRect(184, 106, 44, 72);
    // Dim service status indicator LEDs on emissive map.
    eg.fillStyle = i % 2 ? 'rgba(255,140,68,0.55)' : 'rgba(110,196,255,0.45)';
    eg.fillRect(12, 54, 3, 2);
    eg.fillRect(112, 54, 3, 2);

    // Band 3: y = 184..450 (v = 0.56..0.82) Upper fascia — selective muted signage on 4/8 tiles.
    const sign = SIGN_META[i];
    if (sign) {
      g.fillStyle = '#0b0e16';
      g.fillRect(0, 184, 256, 266);
      // Recessed dark steel signboard housing + top shadow.
      g.fillStyle = '#151923';
      g.fillRect(12, 200, 232, 224);
      g.fillStyle = '#07090f';
      g.fillRect(18, 208, 220, 208);
      g.strokeStyle = sign.neon;
      g.lineWidth = 3;
      g.strokeRect(22, 212, 212, 200);
      g.fillStyle = sign.neon;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '800 72px sans-serif';
      g.fillText(sign.jp, 128, 274, 188);
      g.font = '800 34px sans-serif';
      g.fillText(sign.en, 128, 336, 190);
      g.fillRect(36, 366, 184, 24);
      g.fillStyle = '#0a0c14';
      g.font = '800 18px sans-serif';
      g.fillText(sign.tag, 128, 378, 170);

      // Soft controlled signboard glow in emissive map (low glare, non-garish).
      eg.strokeStyle = sign.neon;
      eg.lineWidth = 2;
      eg.strokeRect(11, 106, 106, 100);
      eg.fillStyle = sign.neon;
      eg.globalAlpha = 0.72;
      eg.textAlign = 'center';
      eg.textBaseline = 'middle';
      eg.font = '800 36px sans-serif';
      eg.fillText(sign.jp, 64, 137, 94);
      eg.font = '800 17px sans-serif';
      eg.fillText(sign.en, 64, 168, 95);
      eg.fillRect(18, 183, 92, 12);
      eg.globalAlpha = 1;
      eg.fillStyle = '#000000';
      eg.font = '800 9px sans-serif';
      eg.fillText(sign.tag, 64, 189, 85);
    } else {
      // Pure architectural concrete/tile upper commercial stories (no billboard).
      g.fillStyle = baseWall;
      g.fillRect(0, 184, 256, 266);
      for (let r = 0; r < 2; r++) {
        const y = 204 + r * 116;
        g.fillStyle = '#202632';
        g.fillRect(0, y, 256, 14);
        // Dark contact AO shadow below slab overhang.
        const ao = g.createLinearGradient(0, y + 14, 0, y + 32);
        ao.addColorStop(0, 'rgba(4,6,10,0.78)');
        ao.addColorStop(1, 'rgba(4,6,10,0)');
        g.fillStyle = ao;
        g.fillRect(0, y + 14, 256, 18);
        for (let col = 0; col < 6; col++) {
          const x = 14 + col * 39;
          const lit = rand() < 0.28;
          const wCol = lit ? ['#d9ae72', '#8cb8d6', '#e0d6b8'][Math.floor(rand() * 3)] : '#111824';
          g.fillStyle = '#080b12';
          g.fillRect(x - 2, y + 24, 32, 62);
          g.fillStyle = wCol;
          g.globalAlpha = lit ? 0.45 + rand() * 0.35 : 0.78;
          g.fillRect(x, y + 26, 28, 58);
          g.globalAlpha = 1;
          if (lit) {
            eg.fillStyle = wCol;
            eg.globalAlpha = 0.42 + rand() * 0.30;
            eg.fillRect(x * 0.5, (y + 26) * 0.5, 14, 29);
            eg.globalAlpha = 1;
          }
          g.fillStyle = '#0e131d';
          g.fillRect(x + 13, y + 26, 2, 58);
        }
      }
    }

    // Band 4: y = 450..1024 (v = 0.00..0.56) 5 detailed stories with baked reveal contact AO.
    for (let j = 0; j < 5; j++) {
      const y = 454 + j * 114;
      // Horizontal floor spandrel beam.
      g.fillStyle = '#222834';
      g.fillRect(0, y, 256, 14);
      g.fillStyle = '#363f4f';
      g.fillRect(0, y, 256, 3);
      // Baked contact shadow immediately under slab overhang.
      const overhang = g.createLinearGradient(0, y + 14, 0, y + 36);
      overhang.addColorStop(0, 'rgba(3,5,9,0.82)');
      overhang.addColorStop(1, 'rgba(3,5,9,0)');
      g.fillStyle = overhang;
      g.fillRect(0, y + 14, 256, 22);

      const darkFloor = (j + i) % 4 === 2;
      const cols = i % 2 === 0 ? 8 : 6;
      const stepX = 240 / cols;
      for (let n = 0; n < cols; n++) {
        const x = 8 + n * stepX;
        const ww = stepX - 6;
        const wh = 68;
        const wy = y + 24;
        // Deep recessed window surround + sill highlight.
        g.fillStyle = '#070a10';
        g.fillRect(x - 2, wy - 2, ww + 4, wh + 4);
        g.fillStyle = '#313847';
        g.fillRect(x - 2, wy + wh + 1, ww + 4, 3);

        const lit = !darkFloor && rand() < 0.34;
        const warm = rand() < 0.56;
        const tint = lit ? (warm ? '#dbb074' : '#8db8d6') : '#121926';
        g.fillStyle = tint;
        g.globalAlpha = lit ? 0.42 + rand() * 0.40 : 0.85;
        g.fillRect(x, wy, ww, wh);
        g.globalAlpha = 1;

        if (lit) {
          // Baked interior depth gradient & desk/blind silhouette.
          g.fillStyle = 'rgba(8,12,20,0.48)';
          g.fillRect(x, wy + wh * 0.56, ww, wh * 0.44);
          if (rand() < 0.38) {
            for (let bl = 0; bl < wh * 0.45; bl += 4) g.fillRect(x, wy + bl, ww, 1.5);
          }
          // Subtle warm/cool window glow on paired emissive atlas.
          eg.fillStyle = tint;
          eg.globalAlpha = 0.38 + rand() * 0.42;
          eg.fillRect(x * 0.5, wy * 0.5, ww * 0.5, wh * 0.5);
          eg.fillStyle = 'rgba(0,0,0,0.42)';
          eg.fillRect(x * 0.5, (wy + wh * 0.62) * 0.5, ww * 0.5, wh * 0.19);
          eg.globalAlpha = 1;
        }
        // Dark window mullion & top lintel reveal shadow.
        g.fillStyle = '#090d16';
        g.fillRect(x + ww * 0.5, wy, 2, wh);
        g.fillStyle = 'rgba(2,4,8,0.68)';
        g.fillRect(x, wy, ww, 7);
      }
    }

    // Sidewalk base splash grime & ambient contact occlusion along bottom edge.
    const grime = g.createLinearGradient(0, 946, 0, 1024);
    grime.addColorStop(0, 'rgba(6,7,10,0)');
    grime.addColorStop(1, 'rgba(4,5,8,0.82)');
    g.fillStyle = grime;
    g.fillRect(0, 946, 256, 78);

    // Subtle rain-runoff weathering streaks across concrete facade.
    for (let s = 0; s < 18; s++) {
      g.fillStyle = `rgba(8,10,14,${0.08 + rand() * 0.10})`;
      g.fillRect(rand() * 256, 184 + rand() * 480, 3 + rand() * 9, 90 + rand() * 280);
    }

    g.restore();
    eg.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(e);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 2;

  return { map, emissiveMap };
}

export function createNearFacadeMaterial(road) {
  const { map, emissiveMap } = nearFacadeAtlases();
  const mat = new THREE.MeshStandardMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap,
    emissiveIntensity: 0.9,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.08
  });
  road.light.bind(mat, 'rail');
  const prevCompile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'highway-near-facade-p2';
  mat.onBeforeCompile = shader => {
    prevCompile?.(shader);
    shader.vertexShader = 'attribute float shop;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         #ifdef USE_MAP
           vMapUv.x = (shop + 0.004 + 0.992 * vMapUv.x) / 8.0;
         #endif
         #ifdef USE_EMISSIVEMAP
           vEmissiveMapUv.x = (shop + 0.004 + 0.992 * vEmissiveMapUv.x) / 8.0;
         #endif`
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `
        #ifdef USE_FOG
          float nfDist = smoothstep(90., 235., vFogDepth);
          float nfLuma = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(nfLuma) * vec3(.88, .95, 1.06), nfDist * .46);
          float nfHaze = smoothstep(fogNear, fogFar, vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, nfHaze * .96);
        #endif
      `
    );
  };
  return mat;
}
