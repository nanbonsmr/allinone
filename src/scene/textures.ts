import * as THREE from 'three';

/**
 * Generates outer glass curtain-wall facade textures: light blue-silver reflective glass
 * with crisp horizontal silver aluminium floor-line bands and framed vertical glass mullions.
 */
export function createFacadeTextures(maxAnisotropy: number) {
  const w = 512;
  const h = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d')!;

  // Deep blue-black obsidian-sapphire glass gradient for a sleek, reflective modern curtain wall
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#091529');
  grad.addColorStop(0.42, '#102442');
  grad.addColorStop(1, '#050c18');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle alternating glass panel reflectivity between ink-black and midnight-sapphire sheen
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 16; col++) {
      const shade = ((row * 17 + col * 31) % 7) * 5 - 15;
      ctx.fillStyle = shade > 0 ? `rgba(72,126,188,${(shade / 255) * 1.45})` : `rgba(2,6,14,${(-shade / 255) * 1.8})`;
      ctx.fillRect(col * 32, row * 16, 32, 16);
    }
  }

  // Glossy specular sheen gradient across each lobe to accentuate 3D helical twist in dark glass
  const lobeGrad = ctx.createLinearGradient(0, 0, w, 0);
  lobeGrad.addColorStop(0, 'rgba(2, 7, 16, 0.42)');
  lobeGrad.addColorStop(0.28, 'rgba(92, 146, 206, 0.24)');
  lobeGrad.addColorStop(0.55, 'rgba(3, 8, 18, 0.34)');
  lobeGrad.addColorStop(0.82, 'rgba(110, 165, 224, 0.28)');
  lobeGrad.addColorStop(1, 'rgba(2, 7, 16, 0.42)');
  ctx.fillStyle = lobeGrad;
  ctx.fillRect(0, 0, w, h);

  // Ultra-fine smoked blue-slate horizontal floor-line seams (no bright silver bands)
  ctx.fillStyle = 'rgba(46, 82, 126, 0.50)';
  for (let row = 0; row < 32; row++) {
    ctx.fillRect(0, row * 16, w, row % 4 === 0 ? 2 : 1);
  }

  // Fine dark blue-steel vertical glass mullions following the twisting UVs
  for (let col = 0; col < 16; col++) {
    const isPrimary = col === 0 || col === 8;
    ctx.fillStyle = isPrimary ? 'rgba(84, 134, 190, 0.62)' : 'rgba(38, 68, 108, 0.46)';
    ctx.fillRect(col * 32, 0, isPrimary ? 3 : 1.5, h);
    if (isPrimary) {
      ctx.fillStyle = 'rgba(3, 8, 18, 0.62)';
      ctx.fillRect(col * 32 + 3, 0, 2, h);
    }
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(3, 4);
  colorTex.anisotropy = maxAnisotropy;

  // Roughness map: ultra-gloss mirror blue-black panes vs subtle satin dark mullions
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#0d0d0d'; // mirror-gloss glass panes
  rctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#6f6f6f'; // subtle satin dark-anodized seams
  for (let row = 0; row < 32; row++) rctx.fillRect(0, row * 16, w, row % 4 === 0 ? 2 : 1);
  for (let col = 0; col < 16; col++) {
    rctx.fillRect(col * 32, 0, col === 0 || col === 8 ? 3 : 1.5, h);
  }

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(3, 4);
  roughTex.anisotropy = maxAnisotropy;

  return { colorTex, roughTex };
}

/**
 * Generates inner cylindrical building facade texture with warm & cool lit office windows for night mode.
 */
export function createInnerOfficeTextures(maxAnisotropy: number) {
  const w = 512;
  const h = 512;

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = w;
  dayCanvas.height = h;
  const dctx = dayCanvas.getContext('2d')!;
  dctx.fillStyle = '#0c1626';
  dctx.fillRect(0, 0, w, h);

  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = w;
  nightCanvas.height = h;
  const nctx = nightCanvas.getContext('2d')!;
  nctx.fillStyle = '#070d16';
  nctx.fillRect(0, 0, w, h);

  // Deterministic pseudo-random helper
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 48;
  const cols = 32;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    // Alternating deep midnight-navy floors behind the blue-black outer skin
    dctx.fillStyle = r % 2 === 0 ? '#142338' : '#0e192b';
    dctx.fillRect(0, r * ch, w, ch - 2);

    const floorLitBias = rand() * 0.24 + 0.06;
    for (let c = 0; c < cols; c++) {
      if (rand() < floorLitBias) {
        const isWarm = rand() < 0.72;
        dctx.fillStyle = isWarm ? 'rgba(255, 224, 165, 0.2)' : 'rgba(186, 224, 255, 0.18)';
        dctx.fillRect(c * cw + 1, r * ch + 2, cw - 2, ch - 4);

        nctx.fillStyle = isWarm
          ? `rgb(${140 + Math.floor(rand() * 35)}, ${105 + Math.floor(rand() * 30)}, ${65 + Math.floor(rand() * 25)})`
          : `rgb(${85 + Math.floor(rand() * 30)}, ${115 + Math.floor(rand() * 30)}, ${145 + Math.floor(rand() * 30)})`;
        nctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      }
    }
  }

  const dayTex = new THREE.CanvasTexture(dayCanvas);
  dayTex.colorSpace = THREE.SRGBColorSpace;
  dayTex.wrapS = THREE.RepeatWrapping;
  dayTex.wrapT = THREE.RepeatWrapping;
  dayTex.repeat.set(2, 2);
  dayTex.anisotropy = maxAnisotropy;

  const nightEmissiveTex = new THREE.CanvasTexture(nightCanvas);
  nightEmissiveTex.colorSpace = THREE.SRGBColorSpace;
  nightEmissiveTex.wrapS = THREE.RepeatWrapping;
  nightEmissiveTex.wrapT = THREE.RepeatWrapping;
  nightEmissiveTex.repeat.set(2, 2);
  nightEmissiveTex.anisotropy = maxAnisotropy;

  return { dayTex, nightEmissiveTex };
}

/**
 * Generates brushed bronze/copper podium texture.
 */
export function createBronzeTexture(maxAnisotropy: number) {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b5636';
  ctx.fillRect(0, 0, w, h);

  // Horizontal bronze cladding bands
  for (let y = 0; y < h; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(255,220,185,0.12)' : 'rgba(40,20,10,0.18)';
    ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = 'rgba(255,215,160,0.08)';
    ctx.fillRect(0, y + 4, w, 8);
  }
  // Vertical recessed mullions / lobby windows
  for (let x = 0; x < w; x += 24) {
    ctx.fillStyle = 'rgba(28, 38, 52, 0.55)';
    ctx.fillRect(x + 4, 24, 16, h - 32);
    ctx.fillStyle = 'rgba(255, 224, 170, 0.25)';
    ctx.fillRect(x + 6, 48, 12, h - 58);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates soft radial contact shadow disc texture.
 */
export function createContactShadowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s * 0.48);
  grad.addColorStop(0, 'rgba(10, 18, 30, 0.55)');
  grad.addColorStop(0.55, 'rgba(10, 18, 30, 0.22)');
  grad.addColorStop(1, 'rgba(10, 18, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

/**
 * Generates granite plaza tile paving texture.
 */
export function createPlazaTexture(maxAnisotropy: number) {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c8a99';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 32) {
    for (let x = 0; x < s; x += 32) {
      const shade = ((x * 7 + y * 13) % 19) - 9;
      ctx.fillStyle = `rgb(${156 + shade}, ${166 + shade}, ${176 + shade})`;
      ctx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = maxAnisotropy;
  return tex;
}
