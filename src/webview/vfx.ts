import { BeamStyle, BigBangOrb, FighterState, ImpactRing, KiBlast, LoadedAssets } from './types';

function buildJaggedBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  depth: number,
  seedVal: number
): Array<[number, number]> {
  if (depth === 0) {
    return [
      [x1, y1],
      [x2, y2],
    ];
  }
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const h = Math.sin(seedVal * 127.1 + depth * 311.7) * 43758.5453;
  const rnd = (h - Math.floor(h)) * 2 - 1;
  const px = mx + nx * rnd * jitter;
  const py = my + ny * rnd * jitter;
  const left = buildJaggedBolt(x1, y1, px, py, jitter * 0.55, depth - 1, seedVal * 1.37 + 1);
  const right = buildJaggedBolt(px, py, x2, y2, jitter * 0.55, depth - 1, seedVal * 2.13 + 7);
  return left.slice(0, -1).concat(right);
}

export function drawSSJ2AuraSprite(
  ctx: CanvasRenderingContext2D,
  assets: LoadedAssets,
  fighter: FighterState,
  sc: number,
  time: number,
  isLight: boolean,
  auraOpacitySetting: number,
  seedOffset: number,
  frontSheen: boolean
): void {
  const intensity = (fighter.auraSurging ? 1.0 : 0.44) * auraOpacitySetting;
  const auraImg = isLight ? assets.aura.light : assets.aura.dark;
  const { frameW: fw, frameH: fh, frames } = assets.aura;

  const w = 80 * sc;
  const h = 80 * sc;
  const pulse = 1 + Math.sin(time * 20 + seedOffset * 2.1) * 0.025;
  const aw = w * 1.18 * pulse;
  const ah = h * 1.38 * (1 + Math.cos(time * 17 + seedOffset) * 0.03);
  const ax = fighter.x - aw / 2;
  const ay = fighter.y - ah + h * 0.08;

  const rate = fighter.auraSurging ? 15 : 10;
  const fPos = (time * rate + seedOffset * 1.7) % frames;
  const f0 = Math.floor(fPos);
  const f1 = (f0 + 1) % frames;
  const blend = fPos - f0;

  ctx.save();
  ctx.imageSmoothingEnabled = true;

  if (!frontSheen) {
    const haloCy = fighter.y - h * 0.45;
    const hg = ctx.createRadialGradient(fighter.x, haloCy, 2, fighter.x, haloCy, h * 0.58);
    if (isLight) {
      hg.addColorStop(0, `rgba(245, 165, 10, ${(0.11 * intensity).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(245, 165, 10, 0)');
    } else {
      hg.addColorStop(0, `rgba(255, 205, 55, ${(0.15 * intensity).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(255, 190, 20, 0)');
    }
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.ellipse(fighter.x, haloCy, w * 0.48, h * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    const baseAlpha = Math.min(1, intensity * (isLight ? 0.96 : 0.92));
    ctx.globalAlpha = baseAlpha * (1 - blend * 0.5);
    ctx.drawImage(auraImg, f0 * fw, 0, fw, fh, ax, ay, aw, ah);
    ctx.globalAlpha = baseAlpha * (blend * 0.55);
    ctx.drawImage(auraImg, f1 * fw, 0, fw, fh, ax, ay, aw, ah);
  } else {
    ctx.globalAlpha = intensity * 0.16;
    ctx.drawImage(auraImg, f0 * fw, 0, fw, fh, ax, ay, aw, ah);
  }

  ctx.restore();
}

export function drawSSJ2BioLightning(
  ctx: CanvasRenderingContext2D,
  fighter: FighterState,
  sc: number,
  time: number,
  isLight: boolean,
  seedOffset: number
): void {
  const intensity = fighter.boltIntensity || 1;
  const tick = Math.floor(time * (14 + intensity * 3) + seedOffset * 11);
  const w = 80 * sc;
  const h = 80 * sc;
  const cx = fighter.x;
  const bottomY = fighter.y + 1;

  const anchors: Array<[number, number, number, number]> = [
    [-0.25, -0.74, -0.21, -0.52],
    [0.24, -0.82, 0.27, -0.62],
    [-0.12, -0.92, 0.06, -0.86],
    [-0.22, -0.34, -0.14, -0.18],
    [0.18, -0.44, 0.24, -0.26],
    [-0.08, -0.56, 0.08, -0.48],
  ];

  const activeCount = intensity >= 2.5 ? 3 : intensity >= 1.5 ? 2 : tick % 3 === 0 ? 2 : 1;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'miter';

  for (let b = 0; b < activeCount; b++) {
    const idx = (tick * 5 + b * 2 + seedOffset) % anchors.length;
    const [x1f, y1f, x2f, y2f] = anchors[idx];
    const flip = ((tick + b) % 2 === 0 ? 1 : -1) * fighter.facing;
    const x1 = cx + x1f * flip * w;
    const y1 = bottomY + y1f * h;
    const x2 = cx + x2f * flip * w;
    const y2 = bottomY + y2f * h;
    const seed = tick * 13.7 + b * 29.3 + seedOffset * 7.1;

    const pts = buildJaggedBolt(x1, y1, x2, y2, 0.045 * w, 3, seed);
    const mid = pts[Math.floor(pts.length / 2)];
    const bAng = (seed * 1.7) % (Math.PI * 2);
    const bLen = 0.075 * w;
    const branchPts = buildJaggedBolt(
      mid[0],
      mid[1],
      mid[0] + Math.cos(bAng) * bLen,
      mid[1] + Math.sin(bAng) * bLen,
      0.018 * w,
      2,
      seed + 5.5
    );

    ctx.strokeStyle = isLight ? 'rgba(0, 138, 255, 0.50)' : 'rgba(48, 205, 255, 0.48)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();

    ctx.lineWidth = 1.15;
    ctx.beginPath();
    branchPts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();

    ctx.strokeStyle = isLight ? 'rgba(210, 246, 255, 0.92)' : 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();

    ctx.strokeStyle = isLight ? 'rgba(85, 190, 255, 0.82)' : 'rgba(170, 238, 255, 0.78)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    branchPts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
  }
  ctx.restore();
}

export function drawAnimeBeam(
  ctx: CanvasRenderingContext2D,
  assets: LoadedAssets,
  styleKey: BeamStyle,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  time: number,
  isLight: boolean,
  forStruggle: boolean
): void {
  const themeKey = isLight ? 'light' : 'dark';
  const img = assets.beams[styleKey][themeKey];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.max(16, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);

  const flutter = 1 + Math.sin(time * 46) * 0.055 + Math.cos(time * 73) * 0.03;
  const drawH = thickness * flutter;

  const srcW = forStruggle ? Math.round(img.width * 0.85) : img.width;
  const srcH = img.height;
  const originFrac = forStruggle ? 0.13 / 0.85 : 0.13;
  const endFrac = forStruggle ? 0.96 : 0.93;
  const drawW = Math.max(24, dist / (endFrac - originFrac));
  const originPx = drawW * originFrac;

  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(angle);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, srcW, srcH, -originPx, -drawH / 2, drawW, drawH);

  // Animated concentric translucent shockwave ring racing along the beam
  const ringPhase = (time * 3.2) % 1;
  const ringX = dist * (0.12 + ringPhase * 0.72);
  const ringAlpha = Math.sin(ringPhase * Math.PI) * 0.52;
  ctx.strokeStyle =
    styleKey === 'ff'
      ? `rgba(255, 218, 72, ${ringAlpha.toFixed(3)})`
      : styleKey === 'galick'
        ? `rgba(220, 125, 255, ${ringAlpha.toFixed(3)})`
        : `rgba(135, 228, 255, ${ringAlpha.toFixed(3)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(ringX, 0, drawH * 0.09, drawH * (0.28 + ringPhase * 0.08), 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export function drawAnimeClash(
  ctx: CanvasRenderingContext2D,
  assets: LoadedAssets,
  cx: number,
  cy: number,
  diameter: number,
  angleRad: number,
  time: number,
  isLight: boolean
): void {
  const themeKey = isLight ? 'light' : 'dark';
  const img = assets.beams.clash[themeKey];
  const pulse = 1 + Math.sin(time * 38) * 0.075 + Math.cos(time * 61) * 0.03;
  const d = diameter * pulse;
  const wobble = Math.sin(time * 24) * 0.05;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad + wobble);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, -d / 2, -d / 2, d, d);
  ctx.restore();
}

export function drawBigBangOrb(
  ctx: CanvasRenderingContext2D,
  orb: BigBangOrb,
  time: number,
  isLight: boolean
): void {
  const pulse = 1 + Math.sin(time * 34) * 0.08;
  const r = orb.r * pulse;
  ctx.save();
  const g = ctx.createRadialGradient(orb.x, orb.y, r * 0.15, orb.x, orb.y, r * 1.55);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.42, isLight ? '#38b6ff' : '#7be8ff');
  g.addColorStop(0.76, isLight ? 'rgba(0, 115, 240, 0.55)' : 'rgba(0, 130, 255, 0.65)');
  g.addColorStop(1, 'rgba(0, 120, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(orb.x, orb.y, r * 1.55, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting plasma ring around Big Bang sphere
  ctx.translate(orb.x, orb.y);
  ctx.rotate(time * 6);
  ctx.strokeStyle = isLight ? 'rgba(0, 130, 255, 0.65)' : 'rgba(180, 242, 255, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.25, r * 0.42, 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawKiBlast(ctx: CanvasRenderingContext2D, blast: KiBlast, isLight: boolean): void {
  const isGoku = blast.owner === 'goku';
  const speed = Math.hypot(blast.vx, blast.vy) || 1;
  const dx = blast.vx / speed;
  const dy = blast.vy / speed;
  const tailLen = blast.r * 3.4;

  const midColor = isGoku
    ? isLight
      ? '#1698ff'
      : '#66e0ff'
    : isLight
      ? '#f5a600'
      : '#ffe259';
  const outerRgba = isGoku
    ? isLight
      ? 'rgba(0, 120, 245, 0.55)'
      : 'rgba(30, 175, 255, 0.65)'
    : isLight
      ? 'rgba(235, 140, 0, 0.55)'
      : 'rgba(255, 175, 20, 0.65)';
  const fadeRgba = isGoku ? 'rgba(0, 140, 255, 0)' : 'rgba(255, 165, 0, 0)';

  ctx.save();

  // Streaking luminous anime comet tail trailing behind the Ki orb
  const tailX = blast.x - dx * tailLen;
  const tailY = blast.y - dy * tailLen;
  const tg = ctx.createLinearGradient(blast.x, blast.y, tailX, tailY);
  tg.addColorStop(0, midColor);
  tg.addColorStop(0.55, outerRgba);
  tg.addColorStop(1, fadeRgba);
  ctx.strokeStyle = tg;
  ctx.lineCap = 'round';
  ctx.lineWidth = blast.r * 1.45;
  ctx.beginPath();
  ctx.moveTo(blast.x, blast.y);
  ctx.lineTo(tailX, tailY);
  ctx.stroke();

  // Glowing plasma orb head
  const g = ctx.createRadialGradient(blast.x, blast.y, 1, blast.x, blast.y, blast.r * 2.1);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.42, midColor);
  g.addColorStop(0.78, outerRgba);
  g.addColorStop(1, fadeRgba);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(blast.x, blast.y, blast.r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawImpactRing(
  ctx: CanvasRenderingContext2D,
  ring: ImpactRing,
  isLight: boolean
): void {
  const prog = 1 - ring.life / ring.maxLife;
  const alpha = Math.max(0, 1 - prog);

  ctx.save();
  ctx.translate(ring.x, ring.y);

  if (ring.kind === 'vanish') {
    // Iconic DBZ Instant Transmission / Z-Vanish flash: crisp horizontal speed streaks + thin fade ring
    const rx = ring.maxR * (0.45 + prog * 0.95);
    const ry = ring.maxR * (0.18 + prog * 0.25);
    ctx.strokeStyle = isLight
      ? `rgba(220, 150, 0, ${(alpha * 0.65).toFixed(3)})`
      : `rgba(255, 248, 200, ${(alpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp horizontal speed-lines mimicking DBZ vanish warp
    ctx.strokeStyle = isLight
      ? `rgba(60, 145, 255, ${(alpha * 0.6).toFixed(3)})`
      : `rgba(255, 255, 255, ${(alpha * 0.75).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    for (const dy of [-8, 0, 8]) {
      const half = ring.maxR * (0.55 + prog * 0.7) * (dy === 0 ? 1.2 : 0.75);
      ctx.beginPath();
      ctx.moveTo(-half, dy);
      ctx.lineTo(half, dy);
      ctx.stroke();
    }
  } else {
    // Punch / Kick contact shockwave ring + sharp directional impact burst rays
    const r = ring.maxR * (0.25 + prog * 0.85);
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = alpha * 0.82;
    ctx.lineWidth = Math.max(1, 2.4 * (1 - prog * 0.65));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp white-gold contact flash rays on initial frames
    if (prog < 0.55) {
      const rayA = (1 - prog / 0.55) * 0.9;
      ctx.strokeStyle = isLight ? ring.color : '#ffffff';
      ctx.globalAlpha = rayA;
      ctx.lineWidth = 1.3;
      const rays = 6;
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2 + 0.3;
        const r1 = r * 0.35;
        const r2 = r * 1.15;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
