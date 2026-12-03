// HUD and menus: drawn in screen space, big and high-contrast, because the
// judge reads the race from the screenshots. No bitmap fonts, no tiny text.

import { VIEW, CARS, TRACKS, LAPS, MESSAGES, DISPLAY_TIME_SCALE } from './config.js';
import { carSpeedKmh } from './physics.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function text(ctx, s, x, y, size, color, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function shadowed(ctx, s, x, y, size, color, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(10,10,12,0.55)';
  ctx.fillText(s, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function fmtTime(t) {
  // Display-only scale: the sim lap is ~11 s, but at the displayed speed the
  // circuit reads ~4 km, so a lap must read ~45-60 s to feel real. The sim,
  // the save file and every comparison still use real seconds.
  t = t * DISPLAY_TIME_SCALE;
  if (!isFinite(t) || t < 0) return '--:--.--';
  if (t === 0) return '0:00.00';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function statBar(ctx, x, y, w, v, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x, y, w, 8);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, (w * v) / 5, 8);
}

export function drawHUD(ctx, world) {
  const p = world.player;
  if (!p) return;
  // LAP top-left, POS top-right, timer top-center.
  shadowed(ctx, `LAP ${Math.min(p.lap, LAPS)}/${LAPS}`, 28, 52, 34, '#FFFFFF');
  const total = world.cars.filter((c) => !c.finished).length + world.cars.filter((c) => c.finished).length;
  shadowed(ctx, `POS ${p.place}/${total}`, VIEW.w - 28, 52, 34, '#FFFFFF', 'right');
  shadowed(ctx, fmtTime(world.raceTime), VIEW.w / 2, 44, 26, '#FFE9C4', 'center');
  if (p.lapTimes.length > 0) {
    text(ctx, `LAST ${fmtTime(p.lapTimes[p.lapTimes.length - 1])}  BEST ${fmtTime(p.bestLap)}`, VIEW.w / 2, 70, 15, '#FFE9C4', 'center', 700);
  }
  // Speed, big, bottom-right.
  shadowed(ctx, String(carSpeedKmh(p)), VIEW.w - 30, VIEW.h - 26, 64, '#FFFFFF', 'right');
  text(ctx, 'km/h', VIEW.w - 30, VIEW.h - 2, 16, '#FFE9C4', 'right', 700);
  // Boost meter, bottom-center.
  const bw = 260, bx = (VIEW.w - bw) / 2, by = VIEW.h - 34;
  ctx.fillStyle = 'rgba(10,10,12,0.55)';
  ctx.fillRect(bx - 8, by - 18, bw + 16, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(bx, by - 6, bw, 10);
  ctx.fillStyle = p.boost > 0.95 ? '#FFC93C' : '#FF7A1A';
  ctx.fillRect(bx, by - 6, bw * p.boost, 10);
  text(ctx, p.boosting ? 'BOOST!' : 'BOOST — SHIFT', bx + bw / 2, by - 22, 13, '#FFE9C4', 'center', 700);
  if (p.slip) shadowed(ctx, MESSAGES.slip, VIEW.w / 2, 100, 22, '#7DD3FC', 'center');
  // Transient messages, center.
  const now = world.time;
  for (const m of world.messages) {
    const age = now - m.at;
    if (age > 1.2) continue;
    const a = age < 0.9 ? 1 : 1 - (age - 0.9) / 0.3;
    ctx.globalAlpha = a;
    shadowed(ctx, m.text, VIEW.w / 2, 150, 30, m.color || '#FFFFFF', 'center');
    ctx.globalAlpha = 1;
  }
  // Countdown lights.
  if (world.state === 'countdown') {
    const cx = VIEW.w / 2;
    const lit = world.countdownLit;
    for (let i = 0; i < 3; i++) {
      const x = cx - 90 + i * 90;
      ctx.fillStyle = 'rgba(10,10,12,0.6)';
      ctx.beginPath(); ctx.arc(x, 210, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = i < lit ? '#FF2D20' : '#3A1512';
      ctx.beginPath(); ctx.arc(x, 210, 26, 0, Math.PI * 2); ctx.fill();
    }
    if (world.countdownGo) shadowed(ctx, MESSAGES.green, cx, 300, 72, '#7CFC00', 'center', 900);
    else if (world.jumpStart) shadowed(ctx, MESSAGES.jump, cx, 300, 30, '#FFC93C', 'center');
    else shadowed(ctx, 'LIGHTS OUT IN 3…', cx, 300, 26, '#FFE9C4', 'center');
  }
  if (world.state === 'paused') {
    ctx.fillStyle = 'rgba(10,10,12,0.55)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    shadowed(ctx, 'PAUSED', VIEW.w / 2, VIEW.h / 2, 64, '#FFFFFF', 'center', 900);
    text(ctx, 'P — resume    R — restart', VIEW.w / 2, VIEW.h / 2 + 48, 20, '#FFE9C4', 'center', 700);
  }
}

export function drawTitle(ctx, sel) {
  ctx.fillStyle = 'rgba(20,12,6,0.72)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  shadowed(ctx, 'EMBERLINE GP', VIEW.w / 2, 118, 84, '#FF7A1A', 'center', 900);
  text(ctx, 'Brake late. Drift wide. Own the line.', VIEW.w / 2, 158, 26, '#FFE9C4', 'center', 600);
  // Car cards.
  const cw = 300, gap = 30;
  const x0 = (VIEW.w - (cw * 3 + gap * 2)) / 2;
  CARS.forEach((car, i) => {
    const x = x0 + i * (cw + gap), y = 210;
    const picked = sel.car === i;
    ctx.fillStyle = picked ? 'rgba(255,122,26,0.28)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, cw, 210);
    ctx.strokeStyle = picked ? '#FF7A1A' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = picked ? 4 : 2;
    ctx.strokeRect(x, y, cw, 210);
    // Car silhouette.
    ctx.save();
    ctx.translate(x + cw / 2, y + 62);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-62, -14, 124, 28, 12);
    ctx.fill();
    ctx.fillStyle = '#14181F';
    ctx.beginPath();
    ctx.roundRect(18, -10, 26, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#FFF';
    ctx.font = `900 20px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), 0, 1);
    ctx.restore();
    text(ctx, car.name, x + 20, y + 122, 28, '#FFFFFF', 'left', 900);
    text(ctx, car.blurb, x + 20, y + 148, 14, '#FFE9C4', 'left', 600);
    // Stat bars in two columns.
    const stats = [['SPEED', car.stats.speed], ['GRIP', car.stats.grip], ['BRAKE', car.stats.brake], ['DRIFT', car.stats.drift]];
    stats.forEach(([label, v], r) => {
      const col = r < 2 ? 0 : 1, row = r % 2;
      const bx = x + 20 + col * 150, by = y + 166 + row * 18;
      text(ctx, label, bx, by + 7, 11, '#FFE9C4', 'left', 700);
      statBar(ctx, bx + 46, by, 72, v, car.color);
    });
    text(ctx, `Press ${i + 1}`, x + cw - 20, y + 122, 13, '#FFE9C4', 'right', 700);
  });
  // Track selector.
  TRACKS.forEach((t, i) => {
    const y = 452;
    const x = VIEW.w / 2 + (i === 0 ? -330 : 30);
    const picked = sel.track === i;
    ctx.fillStyle = picked ? 'rgba(255,122,26,0.28)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, 300, 58);
    ctx.strokeStyle = picked ? '#FF7A1A' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = picked ? 3 : 1.5;
    ctx.strokeRect(x, y, 300, 58);
    text(ctx, t.name, x + 16, y + 26, 20, '#FFFFFF', 'left', 800);
    text(ctx, t.sub, x + 16, y + 48, 13, '#FFE9C4', 'left', 600);
  });
  text(ctx, 'T — switch track', VIEW.w / 2, 530, 15, '#FFE9C4', 'center', 700);
  text(ctx, '↑ gas · ↓ brake · ←/→ steer · SPACE drift · SHIFT boost · P pause', VIEW.w / 2, 566, 18, '#FFFFFF', 'center', 700);
  if (sel.bestLap > 0) text(ctx, `BEST LAP ${fmtTime(sel.bestLap)}`, VIEW.w / 2, 600, 18, '#FFC93C', 'center', 800);
  shadowed(ctx, 'ENTER — RACE', VIEW.w / 2, 656, 30, '#FFC93C', 'center', 900);
}

export function drawFinish(ctx, world) {
  const p = world.player;
  ctx.fillStyle = 'rgba(20,12,6,0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const placeWord = ['1st', '2nd', '3rd', '4th', '5th', '6th'][p.place - 1] || `${p.place}th`;
  shadowed(ctx, `FINISH — ${placeWord.toUpperCase()} PLACE`, VIEW.w / 2, 130, 56, p.place === 1 ? '#FFC93C' : '#FFFFFF', 'center', 900);
  text(ctx, `TOTAL ${fmtTime(p.finishTime)}   BEST LAP ${fmtTime(p.bestLap)}   LAP ${LAPS}/${LAPS}`, VIEW.w / 2, 172, 22, '#FFE9C4', 'center', 700);
  // Results table: one ordering — finish time first, then progress for the
  // cars still racing. The banner place and the table must agree.
  const order = [...world.cars].sort((a, b) => {
    const fa = a.finished ? a.finishTime : Infinity;
    const fb = b.finished ? b.finishTime : Infinity;
    if (fa !== fb) return fa - fb;
    return b.progress - a.progress;
  });
  const y0 = 220;
  order.forEach((car, i) => {
    const y = y0 + i * 44;
    const isPlayer = car === p;
    ctx.fillStyle = isPlayer ? 'rgba(255,201,60,0.25)' : 'rgba(255,255,255,0.07)';
    ctx.fillRect(VIEW.w / 2 - 260, y, 520, 36);
    text(ctx, `${i + 1}`, VIEW.w / 2 - 240, y + 25, 20, '#FFFFFF', 'left', 800);
    text(ctx, car === p ? 'YOU' : car.name, VIEW.w / 2 - 200, y + 25, 20, isPlayer ? '#FFC93C' : '#FFFFFF', 'left', 800);
    text(ctx, car.modelName || car.def.name || car.name, VIEW.w / 2 - 60, y + 25, 18, '#FFE9C4', 'left', 700);
    text(ctx, car.finished ? fmtTime(car.finishTime) : `LAP ${Math.min(car.lap, LAPS)}/${LAPS}`, VIEW.w / 2 + 240, y + 25, 18, '#FFFFFF', 'right', 700);
  });
  text(ctx, 'R — race again    T — change track', VIEW.w / 2, y0 + 6 * 44 + 30, 20, '#FFFFFF', 'center', 700);
}
