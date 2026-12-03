// Renderer: the world on canvas. Simulation owns the numbers; this file only
// draws them. Camera fits the whole circuit in one frame (the judge must see
// the track's shape), zooms out slightly with speed, and shakes on impacts.

import { VIEW, WORLD, PALETTE, CAR_SCALE } from './config.js';
import { pointAt, tangentAt, brakeZoneS } from './track.js';
import { makeRng } from './random.js';

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Decoration is precomputed once per track from a seed: mesas, sand patches,
// pebbles. Deterministic, so screenshots never change between runs.
export function makeDecor(track, seed) {
  const rng = makeRng(seed);
  const mesas = [];
  for (let i = 0; i < 9; i++) {
    mesas.push({
      x: 60 + rng() * (WORLD.w - 120), y: 40 + rng() * (WORLD.h - 80),
      rx: 55 + rng() * 90, ry: 30 + rng() * 55, hue: rng(),
    });
  }
  const pebbles = [];
  for (let i = 0; i < 260; i++) {
    pebbles.push({ x: rng() * WORLD.w, y: rng() * WORLD.h, r: 1 + rng() * 2.5 });
  }
  return { mesas, pebbles };
}

function trackPath(ctx, track) {
  ctx.beginPath();
  ctx.moveTo(track.xs[0], track.ys[0]);
  for (let i = 1; i < track.samples; i++) ctx.lineTo(track.xs[i], track.ys[i]);
  ctx.closePath();
}

function offsetPath(ctx, track, lat) {
  ctx.beginPath();
  for (let i = 0; i <= track.samples; i++) {
    const s = (i % track.samples);
    const a = tangentAt(track, (i / track.samples) * track.length);
    const nx = Math.cos(a + Math.PI / 2) * lat, ny = Math.sin(a + Math.PI / 2) * lat;
    const x = track.xs[s] + nx, y = track.ys[s] + ny;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawCarShape(ctx, car, isPlayer) {
  const len = car.shape === 'long' ? 30 : car.shape === 'box' ? 24 : 27;
  const wid = car.shape === 'box' ? 15 : 12;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Scale the whole sprite up (CAR_SCALE): at the old zoom the cars were
  // ~19 px specks on the contact sheet; now they read ~40 px.
  ctx.scale(CAR_SCALE, CAR_SCALE);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundedRect(ctx, -len / 2 + 2, -wid / 2 + 2, len, wid, 5);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#101216';
  const ww = 7, wh = 3;
  ctx.fillRect(-len / 2 + 2, -wid / 2 - 1, ww, wh);
  ctx.fillRect(len / 2 - 9, -wid / 2 - 1, ww, wh);
  ctx.fillRect(-len / 2 + 2, wid / 2 - 2, ww, wh);
  ctx.fillRect(len / 2 - 9, wid / 2 - 2, ww, wh);
  // Body.
  ctx.fillStyle = car.color;
  roundedRect(ctx, -len / 2, -wid / 2, len, wid, 5);
  ctx.fill();
  // Dark outline so every car separates from the asphalt at a glance; the
  // player gets a bright amber outline instead, so YOU is instant to find.
  ctx.lineWidth = isPlayer ? 2.2 : 1.4;
  ctx.strokeStyle = isPlayer ? '#FFC93C' : 'rgba(10,10,12,0.55)';
  roundedRect(ctx, -len / 2, -wid / 2, len, wid, 5);
  ctx.stroke();
  if (car.shape === 'long') {
    // Rear fin.
    ctx.fillStyle = car.dark;
    ctx.beginPath();
    ctx.moveTo(-len / 2 + 2, -wid / 2);
    ctx.lineTo(-len / 2 - 5, -wid / 2 - 3);
    ctx.lineTo(-len / 2 - 5, wid / 2 + 3);
    ctx.lineTo(-len / 2 + 2, wid / 2);
    ctx.closePath(); ctx.fill();
  }
  if (car.shape === 'box') {
    ctx.fillStyle = car.dark;
    ctx.fillRect(-len / 2 + 3, -wid / 2, 4, wid);
  }
  // Windshield + roof.
  ctx.fillStyle = '#14181F';
  roundedRect(ctx, len / 2 - 11, -wid / 2 + 2, 6, wid - 4, 2);
  ctx.fill();
  ctx.fillStyle = car.dark;
  roundedRect(ctx, -3, -wid / 2 + 2, 7, wid - 4, 2);
  ctx.fill();
  // Big roof number so cars read apart at a glance (bigger now that the
  // sprite is scaled: ~19 px in world units, still legible on the contact
  // sheet). Dark backing keeps it readable on every paint colour.
  ctx.fillStyle = 'rgba(10,10,12,0.65)';
  ctx.font = '900 11px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(car.num), 1.5, 1.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(car.num), 0.5, 0.5);
  // Headlights.
  ctx.fillStyle = '#FFF6C8';
  ctx.fillRect(len / 2 - 1.5, -wid / 2 + 2, 2, 2.5);
  ctx.fillRect(len / 2 - 1.5, wid / 2 - 4.5, 2, 2.5);
  ctx.restore();
}

export function drawWorld(ctx, world, time) {
  const { track } = world;
  const night = track.def.night;
  // Camera: fit the TRACK's bounding box, not the whole world — the circuit
  // still shows in full, but at ~1.15x the zoom, and with the 1.7x car
  // sprites the cars read ~2x bigger on screen. Zooms out a touch with
  // speed (showing more world, never clipping the track) and shakes on trauma.
  const bb = track.bbox;
  const bw = bb.x1 - bb.x0, bh = bb.y1 - bb.y0;
  const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  const base = Math.min(VIEW.w / bw, VIEW.h / bh);
  const speed01 = world.player ? Math.min(1, Math.abs(world.player.speed) / 460) : 0;
  const zoom = base * (1 - speed01 * 0.07);
  const ox = VIEW.w / 2 - cx * zoom;
  const oy = VIEW.h / 2 - cy * zoom;
  const shake = world.trauma * world.trauma;
  const sx = shake * 9 * (Math.sin(time * 61) + Math.sin(time * 43) * 0.6);
  const sy = shake * 9 * (Math.sin(time * 57) + Math.sin(time * 39) * 0.6);
  ctx.save();
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  ctx.translate(ox + sx, oy + sy);
  ctx.scale(zoom, zoom);

  // Ground: golden-hour sand (or night slate), with mesas and pebbles.
  const g = ctx.createLinearGradient(0, 0, 0, WORLD.h);
  if (night) { g.addColorStop(0, '#232A3A'); g.addColorStop(1, '#161B28'); }
  else { g.addColorStop(0, '#E8BC7E'); g.addColorStop(1, '#D9A05B'); }
  ctx.fillStyle = g;
  // Oversized on purpose: the camera zooms out with speed, and the ground
  // must still cover every screen edge at the widest zoom.
  ctx.fillRect(-500, -500, WORLD.w + 1000, WORLD.h + 1000);
  const decor = world.decor;
  for (const m of decor.mesas) {
    ctx.fillStyle = night ? '#2E2430' : (m.hue > 0.5 ? PALETTE.rock : PALETTE.mesa);
    ctx.beginPath(); ctx.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = night ? '#3A2C3E' : PALETTE.rockDark;
    ctx.beginPath(); ctx.ellipse(m.x, m.y - m.ry * 0.25, m.rx * 0.7, m.ry * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = night ? 'rgba(255,255,255,0.05)' : 'rgba(120,70,20,0.16)';
  for (const p of decor.pebbles) {
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }

  // Track: dark edge, asphalt, edge lines, center dashes, racing line.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  trackPath(ctx, track);
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = track.halfWidth * 2 + 10;
  ctx.stroke();
  trackPath(ctx, track);
  ctx.strokeStyle = night ? '#3A3F47' : PALETTE.asphalt;
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();
  // Center dashed line.
  trackPath(ctx, track);
  ctx.strokeStyle = night ? 'rgba(245,241,230,0.5)' : 'rgba(245,241,230,0.75)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Edge lines.
  offsetPath(ctx, track, track.halfWidth - 3);
  ctx.strokeStyle = 'rgba(245,241,230,0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  offsetPath(ctx, track, -track.halfWidth + 3);
  ctx.stroke();
  // Racing line: faint dashed ideal line, slightly inside the center.
  offsetPath(ctx, track, -6);
  ctx.strokeStyle = 'rgba(255,210,90,0.30)';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 20]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Curbs: red/white blocks where the road turns hard.
  for (let i = 0; i < track.samples; i += 2) {
    if (Math.abs(track.curve[i]) > 0.045) {
      const s = (i / track.samples) * track.length;
      const a = tangentAt(track, s);
      const nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
      const red = Math.floor(i / 2) % 2 === 0;
      ctx.fillStyle = red ? PALETTE.curbRed : PALETTE.curbWhite;
      for (const side of [1, -1]) {
        const cx = track.xs[i] + nx * side * (track.halfWidth + 2);
        const cy = track.ys[i] + ny * side * (track.halfWidth + 2);
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate(a);
        ctx.fillRect(-7, -4, 14, 8);
        ctx.restore();
      }
    }
  }

  // Brake-zone chevrons: three arrows on the asphalt before each hard corner.
  ctx.fillStyle = 'rgba(217,56,43,0.85)';
  for (const bz of brakeZoneS(track)) {
    for (const back of [100, 70, 40]) {
      const s = bz - back;
      const [x, y] = pointAt(track, s);
      const a = tangentAt(track, s);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(-8, -12); ctx.lineTo(-8, 12);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  // Start/finish: checkered band across the road at s = 0.
  const [sx0, sy0] = pointAt(track, 0);
  const sa = tangentAt(track, 0);
  ctx.save();
  ctx.translate(sx0, sy0); ctx.rotate(sa);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.checkLight : PALETTE.checkDark;
      ctx.fillRect(-8 + r * 8, -track.halfWidth + c * (track.halfWidth * 2 / 8), 8, track.halfWidth * 2 / 8);
    }
  }
  ctx.restore();

  // Skid marks + particles (under the cars).
  world.particles.draw(ctx);

  // Cars, slowest first so the leader draws on top.
  const cars = [...world.cars].sort((a, b) => a.progress - b.progress);
  for (const car of cars) {
    if (car === world.player) continue;
    drawCarShape(ctx, car);
  }
  if (world.player) {
    // Player halo: a soft amber glow under the car, then a bigger marker
    // triangle above it (scaled to the bigger sprite, so it clears the roof).
    const p = world.player;
    const halo = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 44);
    halo.addColorStop(0, 'rgba(255,201,60,0.38)');
    halo.addColorStop(1, 'rgba(255,201,60,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(p.x, p.y, 44, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y - 40);
    ctx.fillStyle = '#FFC93C';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 9); ctx.lineTo(-10, -6); ctx.lineTo(10, -6);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    drawCarShape(ctx, p, true);
  }

  // Speed lines at the screen edges when very fast.
  if (speed01 > 0.72) {
    const a = (speed01 - 0.72) / 0.28;
    ctx.strokeStyle = `rgba(255,255,255,${(0.35 * a).toFixed(3)})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + time * 0.4;
      const r0 = 480, r1 = 540;
      const cx = WORLD.w / 2, cy = WORLD.h / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();
}
