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

  // Deep glacier pearl-teal gradient so the twisting lobes slice cleanly against the sky all the way to the crown
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#6c9eb8');
  grad.addColorStop(0.42, '#92bdd2');
  grad.addColorStop(1, '#58859e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Alternating glass panel reflectivity for strong spiral surface reading
  for (let row = 0; row < 32; row++) {
    for (let col = 0; col < 16; col++) {
      const shade = ((row * 17 + col * 31) % 7) * 5 - 15;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(12,38,68,${-shade / 255})`;
      ctx.fillRect(col * 32, row * 16, 32, 16);
    }
  }

  // Subtle horizontal metallic sheen gradient across each lobe to accentuate 3D twist curvature
  const lobeGrad = ctx.createLinearGradient(0, 0, w, 0);
  lobeGrad.addColorStop(0, 'rgba(20, 48, 76, 0.22)');
  lobeGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.14)');
  lobeGrad.addColorStop(0.55, 'rgba(18, 44, 70, 0.18)');
  lobeGrad.addColorStop(0.82, 'rgba(255, 255, 255, 0.18)');
  lobeGrad.addColorStop(1, 'rgba(20, 48, 76, 0.22)');
  ctx.fillStyle = lobeGrad;
  ctx.fillRect(0, 0, w, h);

  // Crisp horizontal silver aluminium floor-line bands
  ctx.fillStyle = 'rgba(235, 245, 255, 0.88)';
  for (let row = 0; row < 32; row++) {
    ctx.fillRect(0, row * 16, w, row % 4 === 0 ? 3 : 2);
  }

  // Crisp vertical glass mullions following the twisting UVs (primary seam per lobe stands out subtly)
  for (let col = 0; col < 16; col++) {
    const isPrimary = col === 0 || col === 8;
    ctx.fillStyle = isPrimary ? 'rgba(248, 252, 255, 0.95)' : 'rgba(218, 234, 248, 0.78)';
    ctx.fillRect(col * 32, 0, isPrimary ? 5 : 2, h);
    if (isPrimary) {
      ctx.fillStyle = 'rgba(25, 52, 82, 0.45)';
      ctx.fillRect(col * 32 + 5, 0, 3, h);
    }
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(3, 4);
  colorTex.anisotropy = maxAnisotropy;

  // Bump/roughness map for glossy glass panes vs crisp satin aluminium mullions
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#141414'; // mirror-gloss glass panes
  rctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#adadad'; // rougher brushed aluminium mullions
  for (let row = 0; row < 32; row++) rctx.fillRect(0, row * 16, w, row % 4 === 0 ? 3 : 2);
  for (let col = 0; col < 16; col++) {
    rctx.fillRect(col * 32, 0, col === 0 || col === 8 ? 5 : 2, h);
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
  dctx.fillStyle = '#1d2d3d';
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
    // Alternating deep gunmetal slate floors for crisp 3D depth behind outer skin
    dctx.fillStyle = r % 2 === 0 ? '#273a4e' : '#1f3042';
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
