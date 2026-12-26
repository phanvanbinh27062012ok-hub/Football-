import * as THREE from 'three';
import { PITCH_LENGTH, PITCH_WIDTH } from './rules';
import type { TournamentMode } from './types';

/**
 * Generates crisp procedural soccer pitch turf texture with mowed grass stripes,
 * fine turf noise, and FIFA-proportioned chalk markings for our 42m x 64m 7v7 field.
 */
export function createPitchTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const cw = 1024;
  const ch = 1536;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  // Base deep rich emerald surround
  ctx.fillStyle = '#1b5a2f';
  ctx.fillRect(0, 0, cw, ch);

  // Inner playable area coordinates (leave small green apron border inside texture)
  const padX = Math.round((3.0 / (PITCH_WIDTH + 6.0)) * cw);
  const padZ = Math.round((3.5 / (PITCH_LENGTH + 7.0)) * ch);
  const innerW = cw - padX * 2;
  const innerH = ch - padZ * 2;

  // 12 horizontal mowed grass stripes (rich broadcast emerald)
  const stripeCount = 12;
  const stripeH = innerH / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1e6e35' : '#165528';
    ctx.fillRect(padX, padZ + i * stripeH, innerW, stripeH + 1);
  }

  // Subtle vertical mow cross-sheen
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(padX + (i * innerW) / 8, padZ, innerW / 8, innerH);
  }

  // Micro grass blade grain
  for (let i = 0; i < 16000; i++) {
    const gx = Math.random() * cw;
    const gy = Math.random() * ch;
    const light = Math.random() > 0.5;
    ctx.fillStyle = light ? 'rgba(130, 210, 120, 0.08)' : 'rgba(10, 40, 20, 0.09)';
    ctx.fillRect(gx, gy, 2, 3);
  }

  // Chalk lines
  const pxPerMeterX = innerW / PITCH_WIDTH;
  const pxPerMeterZ = innerH / PITCH_LENGTH;
  ctx.strokeStyle = 'rgba(246, 250, 247, 0.94)';
  ctx.fillStyle = 'rgba(246, 250, 247, 0.95)';
  ctx.lineWidth = Math.max(4, Math.round(pxPerMeterX * 0.16));

  // Outer touchlines & goal lines
  ctx.strokeRect(padX, padZ, innerW, innerH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(padX, ch / 2);
  ctx.lineTo(padX + innerW, ch / 2);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.ellipse(cw / 2, ch / 2, 5.5 * pxPerMeterX, 5.5 * pxPerMeterZ, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cw / 2, ch / 2, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes (19m x 10.5m) & 6-yard boxes (10m x 4m)
  const penW = 19 * pxPerMeterX;
  const penH = 10.5 * pxPerMeterZ;
  const sixW = 10 * pxPerMeterX;
  const sixH = 4.0 * pxPerMeterZ;

  // Top goal box (-Z)
  ctx.strokeRect((cw - penW) / 2, padZ, penW, penH);
  ctx.strokeRect((cw - sixW) / 2, padZ, sixW, sixH);
  ctx.beginPath();
  ctx.arc(cw / 2, padZ + 7.5 * pxPerMeterZ, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cw / 2, padZ + 7.5 * pxPerMeterZ, 4.2 * pxPerMeterX, 4.2 * pxPerMeterZ, 0, 0.35 * Math.PI, 0.65 * Math.PI);
  ctx.stroke();

  // Bottom goal box (+Z)
  ctx.strokeRect((cw - penW) / 2, padZ + innerH - penH, penW, penH);
  ctx.strokeRect((cw - sixW) / 2, padZ + innerH - sixH, sixW, sixH);
  ctx.beginPath();
  ctx.arc(cw / 2, padZ + innerH - 7.5 * pxPerMeterZ, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cw / 2, padZ + innerH - 7.5 * pxPerMeterZ, 4.2 * pxPerMeterX, 4.2 * pxPerMeterZ, 0, 1.35 * Math.PI, 1.65 * Math.PI);
  ctx.stroke();

  // Corner arcs
  const cr = 1.2 * pxPerMeterX;
  const drawArc = (cx: number, cy: number, a1: number, a2: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, cr, a1, a2);
    ctx.stroke();
  };
  drawArc(padX, padZ, 0, Math.PI / 2);
  drawArc(padX + innerW, padZ, Math.PI / 2, Math.PI);
  drawArc(padX, padZ + innerH, -Math.PI / 2, 0);
  drawArc(padX + innerW, padZ + innerH, Math.PI, Math.PI * 1.5);

  // Subtle roughness map (mowed stripes have slight specular sheen difference)
  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 384;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#cfcfcf';
  rctx.fillRect(0, 0, 256, 384);
  for (let i = 0; i < stripeCount; i++) {
    rctx.fillStyle = i % 2 === 0 ? '#bdbdbd' : '#dedede';
    rctx.fillRect(0, (i / stripeCount) * 384, 256, 384 / stripeCount + 1);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.anisotropy = Math.min(4, maxAnisotropy);

  return { map, roughnessMap };
}

/**
 * Generates modern panel soccer ball CanvasTexture.
 */
export function createBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Clean classic black/cobalt pentagon-inspired modern match ball panels
  const drawStarPanel = (cx: number, cy: number, r: number, color: string) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  for (let row = 0; row < 3; row++) {
    const y = 44 + row * 84;
    const offset = row % 2 === 0 ? 0 : 42;
    for (let x = offset; x < 540; x += 86) {
      drawStarPanel(x, y, 22, row === 1 ? '#0f172a' : '#1e3a8a');
    }
  }

  // Subtle gold/amber trim accents so spin is unmistakably visible
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(512, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates procedural stadium seating / crowd texture for tiered stands.
 */
export function createCrowdTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);

  const palette = ['#f8fafc', '#dc2626', '#2563eb', '#eab308', '#16a34a', '#94a3b8', '#0284c7', '#e11d48'];
  for (let row = 0; row < 12; row++) {
    const y = row * 10 + 4;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, y + 6, 512, 2);
    for (let col = 0; col < 64; col++) {
      if (Math.random() < 0.14) continue; // occasional empty seat
      const x = col * 8 + (Math.random() - 0.5) * 2;
      const shirt = palette[Math.floor(Math.random() * palette.length)];
      ctx.fillStyle = shirt;
      ctx.globalAlpha = 0.72 + Math.random() * 0.25;
      ctx.fillRect(x, y + 1, 5, 6);
      ctx.fillStyle = '#e2c1a0';
      ctx.fillRect(x + 1, y - 2, 3, 3);
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1.5);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/**
 * Generates perimeter LED advertising board texture matching the tournament theme.
 */
export function createAdBoardTexture(mode: TournamentMode, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = mode === 'champions' ? '#0b1b3f' : '#0f291e';
  ctx.fillRect(0, 0, 1024, 128);

  const label = mode === 'champions' ? 'CÚP CLB CHÂU ÂU · 7V7' : 'GIẢI VÔ ĐỊCH QUỐC GIA · 7V7';
  const accent = mode === 'champions' ? '#38bdf8' : '#eab308';

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 1024, 8);
  ctx.fillRect(0, 120, 1024, 8);

  ctx.font = 'bold 44px Arial, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(label, 512, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates soft radial contact shadow disc texture placed under players and the ball.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.52)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * Generates simple goal net grid alpha texture.
 */
export function createNetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(248,250,252,0.88)';
  ctx.lineWidth = 4;
  const step = 16;
  for (let i = 0; i <= 128; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
