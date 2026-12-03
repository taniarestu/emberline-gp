// EMBERLINE GP — entry point. Owns the state machine (title, countdown, race,
// finish, pause) and the fixed-timestep loop. Simulation lives in physics.js
// and ai.js; this file only wires input, audio and rendering to it.

import { VIEW, TRACKS, CARS, AI_COLORS, AI_NAMES, LAPS, COUNTDOWN, MESSAGES } from './config.js';
import { buildTrack } from './track.js';
import { makeCar, placeOnTrack, stepCar, maybeSpin } from './physics.js';
import { makeDriver, aiInput } from './ai.js';
import { makeInput, playerPhysicsInput } from './input.js';
import { makeAudio } from './audio.js';
import { makeParticles } from './particles.js';
import { makeRng } from './random.js';
import { drawWorld, makeDecor } from './render.js';
import { drawHUD, drawTitle, drawFinish } from './hud.js';
import { bestLapFor, saveBestLap } from './save.js';
import { runShot, assignPlaces } from './shots.js';

const DT = 1 / 60;
const canvas = document.getElementById('game');
canvas.width = VIEW.w;
canvas.height = VIEW.h;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);

// Shot mode: one deterministic frame, no loop, no audio.
if (params.has('shot')) {
  runShot(ctx, params);
} else {
  startGame();
}

function createWorld(trackIdx, carIdx, seed) {
  const rng = makeRng(seed);
  const trackDef = TRACKS[trackIdx];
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
    track, trackDef, cars, player, particles,
    decor: makeDecor(track, seed + 13),
    time: 0, raceTime: 0, state: 'title', trauma: 0,
    messages: [], countdownLit: 0, countdownGo: false, countdownT: 0,
    jumpStart: false, sel: { car: carIdx, track: trackIdx, bestLap: bestLapFor(trackDef.id, playerDef.id) },
    rng, seed,
  };
}

function startGame() {
  const input = makeInput();
  input.attach();
  input.attachMouse(canvas);
  const audio = makeAudio();
  let world = createWorld(0, 0, (Date.now() % 2147483647) || 1);
  let prevState = 'title';
  let lastMsgAt = {};
  let lastWall = 0, lastOff = 0, lastSlip = false, lastDrift = false;

  function pushMessage(text, color) {
    const now = world.time;
    if (lastMsgAt[text] && now - lastMsgAt[text] < 1.6) return;
    lastMsgAt[text] = now;
    world.messages.push({ text, color: color || '#FFFFFF', at: now });
    if (world.messages.length > 4) world.messages.shift();
  }

  function beginCountdown() {
    world.state = 'countdown';
    world.countdownT = 0;
    world.countdownLit = 0;
    world.countdownGo = false;
    world.jumpStart = false;
    world.raceTime = 0;
    audio.unlock();
  }

  function beginRace() {
    world.state = 'race';
    world.countdownGo = true;
    world.raceTime = 0;
    for (const car of world.cars) {
      car.lapStart = 0;
      car.lapTimes = [];
      car.bestLap = 0;
      car.lap = 1;
    }
    audio.countBeep(true);
  }

  function finishRace() {
    world.state = 'finish';
    const p = world.player;
    p.finishTime = world.raceTime;
    if (p.bestLap > 0) saveBestLap(world.trackDef.id, p.def.id, p.bestLap);
    audio.finish();
    audio.setNormalTempo();
  }

  function restart() {
    const { track, car } = { track: world.sel.track, car: world.sel.car };
    world = createWorld(track, car, (Date.now() % 2147483647) || 1);
    beginCountdown();
  }

  function step(dt) {
    world.time += dt;
    if (world.state === 'countdown') {
      world.countdownT += dt * 1000;
      const lit = Math.min(3, Math.floor(world.countdownT / COUNTDOWN.lightMs));
      if (lit > world.countdownLit) {
        world.countdownLit = lit;
        audio.countBeep(false);
      }
      if (input.isDown('gas') && !world.jumpStart) {
        world.jumpStart = true;
        pushMessage(MESSAGES.jump, '#FFC93C');
      }
      // GO once the third light has shown for a beat.
      if (world.countdownT >= 3 * COUNTDOWN.lightMs + 250) beginRace();
      return;
    }
    if (world.state !== 'race') return;
    world.raceTime += dt;

    // Player.
    const p = world.player;
    const prevLap = p.lap;
    const pin = playerPhysicsInput(input, p);
    const wasDrifting = p.drifting;
    p.drifting = pin.drift;
    p.boosting = pin.boost && p.boost > 0;
    stepCar(p, world.track, pin, dt, world.raceTime);
    if (maybeSpin(p, world.rng)) {
      pushMessage(MESSAGES.spun, '#FF6B6B');
      world.trauma = Math.min(1, world.trauma + 0.7);
    }
    if (p.drifting && !wasDrifting) pushMessage(MESSAGES.drift, '#FFC93C');
    if (p.wallHit > 0.6 && lastWall <= 0.6) {
      pushMessage(`${MESSAGES.wall} −${Math.round(Math.abs(p.speed) * 0.12)} km/h`, '#FF6B6B');
      audio.scrape();
      world.trauma = Math.min(1, world.trauma + 0.55);
    }
    lastWall = p.wallHit;
    if (p.offTrack && world.time - lastOff > 2.5) {
      lastOff = world.time;
      pushMessage(MESSAGES.offTrack, '#FFC93C');
      audio.gravel();
    }
    if (p.slip && !lastSlip) pushMessage(MESSAGES.slip, '#7DD3FC');
    lastSlip = p.slip;
    if (p.lap > prevLap) {
      if (p.lap <= LAPS) {
        pushMessage(`LAP ${p.lap}/${LAPS}`, '#FFFFFF');
        audio.lap();
        if (p.lap === LAPS) {
          pushMessage(MESSAGES.finalLap, '#FFC93C');
          audio.setFinalLap();
        }
      }
    }

    // AI.
    for (const car of world.cars) {
      if (car === p) continue;
      const ain = aiInput(car, car._driver, world.track, p, dt, world.time);
      car.drifting = ain.drift;
      car.boosting = ain.boost;
      stepCar(car, world.track, ain, dt, world.raceTime);
    }

    // Particles for every car.
    for (const car of world.cars) {
      if (car.drifting && Math.abs(car.speed) > 120) {
        const bx = car.x - Math.cos(car.angle) * 12, by = car.y - Math.sin(car.angle) * 12;
        world.particles.spawnSmoke(bx, by, -car.vx * 0.2, -car.vy * 0.2, true);
      }
      if (car.wallHit > 0.6) world.particles.spawnSparks(car.x, car.y, -Math.cos(car.angle), -Math.sin(car.angle));
      if (car.offTrack && Math.abs(car.speed) > 80) world.particles.spawnDust(car.x, car.y);
    }

    // Places + finish (finish time first, then progress).
    assignPlaces(world.cars);
    for (const car of world.cars) {
      if (!car.finished && car.lap > LAPS) {
        car.finished = true;
        car.finishTime = world.raceTime;
      }
    }
    world.particles.step(dt);
    world.trauma = Math.max(0, world.trauma - dt * 1.4);

    // Audio follows the player.
    audio.engine(Math.min(1, Math.abs(p.speed) / p.def.topSpeed), pin.throttle);
    audio.drift(p.drifting, Math.min(1, Math.abs(p.speed) / p.def.topSpeed));

    if (p.finished) finishRace();
  }

  function render() {
    ctx.save();
    ctx.clearRect(0, 0, VIEW.w, VIEW.h);
    drawWorld(ctx, world, world.time);
    if (world.state === 'title') drawTitle(ctx, world.sel);
    else if (world.state === 'finish') drawFinish(ctx, world);
    else drawHUD(ctx, world);
    ctx.restore();
  }

  // Title-screen clicks: car cards, track boxes.
  function titleClick(x, y) {
    const cw = 300, gap = 30;
    const x0 = (VIEW.w - (cw * 3 + gap * 2)) / 2;
    for (let i = 0; i < 3; i++) {
      const cx = x0 + i * (cw + gap);
      if (x >= cx && x <= cx + cw && y >= 210 && y <= 420) {
        world.sel.car = i;
        world = createWorld(world.sel.track, i, world.seed);
        audio.click();
        return;
      }
    }
    for (let i = 0; i < 2; i++) {
      const tx = VIEW.w / 2 + (i === 0 ? -330 : 30);
      if (x >= tx && x <= tx + 300 && y >= 452 && y <= 510) {
        world.sel.track = i;
        world = createWorld(i, world.sel.car, world.seed);
        audio.click();
        return;
      }
    }
    if (y >= 630 && y <= 680) beginCountdown();
  }

  input.onAction((action, down) => {
    if (!down) return;
    audio.unlock();
    if (action === 'confirm') {
      if (world.state === 'title') beginCountdown();
      else if (world.state === 'finish') restart();
    } else if (action === 'restart') {
      if (world.state === 'race' || world.state === 'finish' || world.state === 'paused') restart();
    } else if (action === 'pause') {
      if (world.state === 'race' || world.state === 'countdown') {
        prevState = world.state;
        world.state = 'paused';
      } else if (world.state === 'paused') {
        world.state = prevState;
      }
    }
  });

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    // Title keys: 1/2/3 pick a car, T switches track.
    if (world.state === 'title') {
      if (input.wasPressed('gas') || input.isDown('gas')) { /* ignore */ }
      if (input.mouse.clicked) titleClick(input.mouse.x, input.mouse.y);
      if (input.wasPressed('confirm')) { /* handled in onAction */ }
      // Digit keys via keydown listener on window (KeyDigit1..3).
    }
    if (world.state === 'finish' && input.mouse.clicked) {
      if (input.mouse.y >= 500) restart();
    }
    acc += dt;
    let n = 0;
    while (acc >= DT && n < 5) {
      step(DT);
      acc -= DT;
      n++;
    }
    if (n === 5) acc = 0;
    render();
    input.endFrame();
    input.endMouseFrame();
  }

  // Digit keys + T for selection (not in the shared action map).
  window.addEventListener('keydown', (e) => {
    if (world.state !== 'title' && world.state !== 'finish') return;
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      const i = Number(e.code.slice(-1)) - 1;
      world.sel.car = i;
      world = createWorld(world.sel.track, i, world.seed);
      audio.click();
    }
    if (e.code === 'KeyT') {
      const t = (world.sel.track + 1) % TRACKS.length;
      world.sel.track = t;
      world = createWorld(t, world.sel.car, world.seed);
      audio.click();
    }
    if (e.code === 'KeyM') audio.setMuted(!audio.isMuted());
  });

  window.__game = { get world() { return world; }, get state() { return world.state; } };
  requestAnimationFrame(frame);
}
