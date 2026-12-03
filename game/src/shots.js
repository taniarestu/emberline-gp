// Deterministic screenshot scenes. Each shot builds a fresh world from a fixed
// seed, plays it with the autopilot on a fixed timestep, and renders one frame.
// No Date.now, no Math.random, no audio: the same seed always draws the same
// pixels, so main.ts writes byte-identical output on both runs.

import { VIEW, TRACKS, CARS, AI_COLORS, AI_NAMES, LAPS } from './config.js';
import { buildTrack, pointAt, tangentAt } from './track.js';
import { makeCar, placeOnTrack, stepCar } from './physics.js';
import { makeDriver, aiInput, autopilotInput } from './ai.js';
import { makeParticles } from './particles.js';
import { makeRng } from './random.js';
import { drawWorld, makeDecor } from './render.js';
import { drawHUD, drawTitle, drawFinish } from './hud.js';
import { brakeZoneS } from './track.js';

const DT = 1 / 60;

function makeWorld(trackDef, carIdx, seed) {
  const rng = makeRng(seed);
  const track = buildTrack(trackDef);
  const particles = makeParticles(seed + 7);
  const cars = [];
  const playerDef = CARS[carIdx];
  const player = makeCar(playerDef, playerDef.color, playerDef.dark, playerDef.num, playerDef.shape, 0, 0, 0);
  player.name = 'YOU';
  cars.push(player);
  for (let i = 0; i < 5; i++) {
    const c = AI_COLORS[i];
    const ai = makeCar(
      { id: `ai${i}`, name: AI_NAMES[i], topSpeed: 400 + i * 6, accel: 285 + i * 4, brake: 500, grip: 3.1, turn: 2.5, driftGrip: 1.0, driftBoost: 1.0 },
      c.color, c.dark, c.num, c.shape, 0, 0, 0,
    );
    ai.name = AI_NAMES[i];
    ai.modelName = CARS[i % CARS.length].name;
    ai._driver = makeDriver(rng, 0.55 + i * 0.08);
    cars.push(ai);
  }
  // Grid: two columns, player at the back of the front row's outside line.
  // Rows are ~56 apart: the cars are 46 long at CAR_SCALE, so tighter rows
  // would overlap bumpers.
  const slots = [[-30, -20], [-30, 20], [-86, -20], [-86, 20], [-142, -20], [-142, 20]];
  cars.forEach((car, i) => {
    const [back, lat] = slots[i];
    placeOnTrack(car, track, track.length + back, lat);
    car.progress = back;
    car.lapStart = 0;
  });
  assignPlaces(cars);
  return {
    track, cars, player, particles,
    decor: makeDecor(track, seed + 13),
    time: 0, raceTime: 0, state: 'race', trauma: 0,
    messages: [], countdownLit: 0, countdownGo: false, jumpStart: false,
  };
}

function pushMessage(world, text, color) {
  world.messages.push({ text, color: color || '#FFFFFF', at: world.time });
  if (world.messages.length > 4) world.messages.shift();
}

// One ordering everywhere: finish time first, then progress for cars still
// racing. The HUD place, the finish banner and the results table must agree.
export function assignPlaces(cars) {
  const order = [...cars].sort((a, b) => {
    const fa = a.finished ? a.finishTime : Infinity;
    const fb = b.finished ? b.finishTime : Infinity;
    if (fa !== fb) return fa - fb;
    return b.progress - a.progress;
  });
  order.forEach((car, i) => { car.place = i + 1; });
}

function stepWorld(world, dt, autopilot, detuned = false) {
  world.time += dt;
  if (world.state === 'race') world.raceTime += dt;
  for (const car of world.cars) {
    let input;
    if (car === world.player) {
      input = autopilot ? autopilotInput(car, world.track, dt, world.time) : { throttle: 1, brake: 0, steer: 0, drift: false, boost: false };
    } else {
      // Detuned: no player reference, so the AI gets no rubber-banding.
      input = aiInput(car, car._driver, world.track, detuned ? null : world.player, dt, world.time);
    }
    const prevX = car.x, prevY = car.y;
    const wasDrifting = car.drifting;
    car.drifting = input.drift;
    car.boosting = input.boost;
    stepCar(car, world.track, input, dt, world.time);
    // Slipstream: a car right behind another, on the straight, gains speed.
    car.slip = false;
    for (const other of world.cars) {
      if (other === car) continue;
      const gap = other.progress - car.progress;
      if (gap > 0 && gap < 130 && Math.abs(other.lat - car.lat) < 30) { car.slip = true; break; }
    }
    // Particles: smoke while drifting, sparks on wall, dust off-track.
    if (car.drifting && Math.abs(car.speed) > 120) {
      const bx = car.x - Math.cos(car.angle) * 12, by = car.y - Math.sin(car.angle) * 12;
      world.particles.spawnSmoke(bx, by, -car.vx * 0.2, -car.vy * 0.2, true);
      world.particles.addSkid(prevX, prevY, car.x, car.y);
    }
    if (car.wallHit > 0.6) {
      world.particles.spawnSparks(car.x, car.y, -Math.cos(car.angle), -Math.sin(car.angle));
    }
    if (car.offTrack && Math.abs(car.speed) > 80) world.particles.spawnDust(car.x, car.y);
    if (wasDrifting !== car.drifting && car === world.player && car.drifting) {
      pushMessage(world, 'DRIFT +BOOST', '#FFC93C');
    }
  }
  // Finish: after lap 3, record the time.
  for (const car of world.cars) {
    if (!car.finished && car.lap > LAPS) {
      car.finished = true;
      car.finishTime = world.raceTime;
      if (car === world.player) pushMessage(world, 'FINISH', '#FFC93C');
    }
  }
  assignPlaces(world.cars);
  world.particles.step(dt);
  world.trauma = Math.max(0, world.trauma - dt * 1.4);
}

function renderShot(ctx, world) {
  ctx.save();
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  drawWorld(ctx, world, world.time);
  if (world.state === 'race' || world.state === 'countdown') drawHUD(ctx, world);
  if (world.state === 'title') drawTitle(ctx, world.sel);
  if (world.state === 'finish') drawFinish(ctx, world);
  ctx.restore();
}

// --- The four shots -------------------------------------------------------

function shotRace(ctx, seed) {
  const world = makeWorld(TRACKS[0], 0, seed);
  world.state = 'race';
  world.countdownGo = true;
  const hairpin = brakeZoneS(world.track)[0];
  // Drive until lap 2 just PAST the hairpin apex, exiting onto the top
  // straight — the player lands mid-frame horizontally, not at the left
  // edge where the old shot hid it under its own smoke.
  let steps = 0;
  while (steps < 60 * 240) {
    const p = world.player;
    const atHairpinExit = p.lap === 2 && p.s > hairpin + 10 && p.s < hairpin + 140;
    if (atHairpinExit) break;
    stepWorld(world, DT, true);
    steps++;
    if (p.finished) break;
  }
  // Short drift (12 steps) for the smoke and skid marks, then coast 12 steps
  // with the autopilot so the car pulls CLEAR of its smoke cloud — the old
  // 30-step drift buried the player under a white blob. Smoke trails behind
  // the car now; the car itself stays visible.
  for (let i = 0; i < 12; i++) {
    const p = world.player;
    const prevX = p.x, prevY = p.y;
    p.drifting = true;
    stepWorld(world, DT, true);
    p.drifting = true;
    world.particles.spawnSmoke(p.x - Math.cos(p.angle) * 12, p.y - Math.sin(p.angle) * 12, 0, 0, true);
    world.particles.addSkid(prevX, prevY, p.x, p.y);
  }
  for (let i = 0; i < 12; i++) stepWorld(world, DT, true);
  // The cover wants the player fighting at the front: if rivals are ahead,
  // move them back down the track so the player shows 2nd with the pack
  // right behind — the moment the plan's cover promises.
  let guard = 0;
  while (world.player.place > 2 && guard < 4) {
    guard++;
    const ahead = [...world.cars]
      .filter((c) => c !== world.player && c.progress > world.player.progress)
      .sort((a, b) => a.progress - b.progress)[0];
    if (!ahead) break;
    const ns = ahead.s - 220;
    const [nx, ny] = pointAt(world.track, ns);
    const na = tangentAt(world.track, ns);
    ahead.x = nx; ahead.y = ny; ahead.angle = na;
    ahead.s = ((ns % world.track.length) + world.track.length) % world.track.length;
    ahead.progress -= 220;
    ahead.lastIdx = Math.round((ahead.s / world.track.length) * world.track.samples) % world.track.samples;
    assignPlaces(world.cars);
  }
  // Stage two rivals right behind the player (70 and 130 back, offset to
  // either side of the line) so the cover shows the fight, not a lonely car.
  const behind = [...world.cars]
    .filter((c) => c !== world.player && c.progress < world.player.progress)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 2);
  behind.forEach((c, i) => {
    const ns = world.player.s - (70 + i * 60);
    const lat = i === 0 ? 14 : -12;
    const [nx, ny] = pointAt(world.track, ns);
    const na = tangentAt(world.track, ns);
    const ox = Math.cos(na + Math.PI / 2) * lat, oy = Math.sin(na + Math.PI / 2) * lat;
    c.x = nx + ox; c.y = ny + oy; c.angle = na;
    c.s = ((ns % world.track.length) + world.track.length) % world.track.length;
    c.progress = world.player.progress - (70 + i * 60);
    c.lat = lat;
    c.lastIdx = Math.round((c.s / world.track.length) * world.track.samples) % world.track.samples;
  });
  assignPlaces(world.cars);
  world.player.boost = 0.8;
  pushMessage(world, 'DRIFT +BOOST', '#FFC93C');
  renderShot(ctx, world);
}

function shotTitle(ctx, seed) {
  const world = makeWorld(TRACKS[0], 0, seed);
  world.state = 'title';
  world.sel = { car: 0, track: 0, bestLap: 10.9 };
  renderShot(ctx, world);
}

function shotStart(ctx, seed) {
  const world = makeWorld(TRACKS[0], 0, seed);
  world.state = 'countdown';
  world.countdownLit = 3;
  world.countdownGo = false;
  world.raceTime = 0;
  renderShot(ctx, world);
}

function shotFinish(ctx, seed) {
  const world = makeWorld(TRACKS[0], 0, seed);
  world.state = 'race';
  world.countdownGo = true;
  // The finish shot promises a perfect drive: the autopilot wins. The field
  // runs detuned here (no rubber-banding, much lower top speed) so the
  // perfect line genuinely finishes 1st instead of the AI out-pacing it.
  // (The old detune left the player 2nd by 0.05 s; the margin is now ~12 s.
  // The speeds are spread wide so the mid-pack finish times differ instead
  // of three cars crossing on the same step with identical times.)
  for (const car of world.cars) {
    if (car === world.player) continue;
    car.def.topSpeed = 292 + (car.num % 5) * 7;
  }
  let steps = 0;
  while (steps < 60 * 300) {
    // Detuned AI: pass no player reference, so no rubber-banding.
    stepWorldDetuned(world, DT);
    steps++;
    if (world.player.finished) break;
  }
  // Let the field settle so the table shows real gaps: step until every car
  // has finished (or 8 s pass), so no row is left showing just "LAP 3/3".
  for (let i = 0; i < 60 * 8; i++) {
    if (world.cars.every((c) => c.finished)) break;
    stepWorldDetuned(world, DT);
  }
  assignPlaces(world.cars);
  world.player.bestLap = world.player.lapTimes.length > 0
    ? Math.min(...world.player.lapTimes) : 0;
  world.state = 'finish';
  renderShot(ctx, world);
}

// stepWorld with AI running without the player reference: no rubber-banding.
function stepWorldDetuned(world, dt) {
  stepWorld(world, dt, true, true);
}

export const SHOTS = { race: shotRace, title: shotTitle, start: shotStart, finish: shotFinish };

// Entry point for ?shot=<name>&seed=<n>: renders exactly one frame, then
// signals readiness for the screenshot harness.
export function runShot(ctx, params) {
  const name = params.get('shot') || 'race';
  const seed = Number(params.get('seed') || '1');
  const fn = SHOTS[name] || SHOTS.race;
  fn(ctx, seed);
  document.title = 'shot-ready';
  window.__shotReady = true;
}
