// Particles: tire smoke, wall sparks, gravel dust, and skid marks that stay on
// the asphalt so the race leaves a visible trace. Visual only; never simulated.

import { makeRng } from './random.js';

export function makeParticles(seed) {
  const rng = makeRng(seed);
  return {
    list: [],       // transient particles
    skids: [],      // persistent skid-mark segments (capped)
    rng,
    spawnSmoke(x, y, vx, vy, big) {
      if (this.list.length > 320) return;
      this.list.push({
        kind: 'smoke', x, y,
        vx: vx + (rng() - 0.5) * 40, vy: vy + (rng() - 0.5) * 40,
        life: 0.7 + rng() * 0.5, age: 0, size: (big ? 16 : 10) + rng() * 8,
      });
    },
    spawnSparks(x, y, nx, ny) {
      for (let i = 0; i < 10; i++) {
        if (this.list.length > 320) return;
        this.list.push({
          kind: 'spark', x, y,
          vx: nx * (60 + rng() * 160) + (rng() - 0.5) * 120,
          vy: ny * (60 + rng() * 160) + (rng() - 0.5) * 120,
          life: 0.25 + rng() * 0.3, age: 0, size: 2 + rng() * 2,
        });
      }
    },
    spawnDust(x, y) {
      if (this.list.length > 320) return;
      this.list.push({
        kind: 'dust', x: x + (rng() - 0.5) * 14, y: y + (rng() - 0.5) * 14,
        vx: (rng() - 0.5) * 30, vy: (rng() - 0.5) * 30,
        life: 0.5 + rng() * 0.4, age: 0, size: 6 + rng() * 8,
      });
    },
    addSkid(x1, y1, x2, y2) {
      this.skids.push({ x1, y1, x2, y2, a: 0.5 });
      if (this.skids.length > 420) this.skids.splice(0, this.skids.length - 420);
    },
    step(dt) {
      for (const p of this.list) {
        p.age += dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= (1 - 2.2 * dt); p.vy *= (1 - 2.2 * dt);
      }
      this.list = this.list.filter((p) => p.age < p.life);
      for (const s of this.skids) s.a = Math.max(0.28, s.a - dt * 0.004);
    },
    draw(ctx) {
      // Skid marks first (under everything else that moves).
      ctx.save();
      ctx.lineCap = 'round';
      for (const s of this.skids) {
        ctx.strokeStyle = `rgba(18,18,20,${s.a.toFixed(3)})`;
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      }
      ctx.restore();
      for (const p of this.list) {
        const k = 1 - p.age / p.life;
        if (p.kind === 'smoke') {
          ctx.fillStyle = `rgba(230,228,222,${(0.5 * k).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, Math.PI * 2); ctx.fill();
        } else if (p.kind === 'spark') {
          ctx.fillStyle = `rgba(255,${Math.round(160 + 80 * k)},40,${k.toFixed(3)})`;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        } else {
          ctx.fillStyle = `rgba(200,160,100,${(0.45 * k).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.4 - k * 0.4), 0, Math.PI * 2); ctx.fill();
        }
      }
    },
  };
}
