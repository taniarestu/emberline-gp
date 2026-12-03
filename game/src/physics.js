// Car physics: one arcade bicycle model shared by the player and the AI.
// Velocity is a vector; lateral grip pulls it back toward the heading. Drifting
// cuts the grip, so the car slides, smokes and fills the boost meter.

import { PHYSICS } from './config.js';
import { clamp, wrapAngle, angleDiff } from './random.js';
import { pointAt, tangentAt, nearestIndex, indexToS, lateralOffset } from './track.js';

export function makeCar(def, color, dark, num, shape, s, lat, angle) {
  return {
    def, color, dark, num, shape,
    x: 0, y: 0, angle, vx: 0, vy: 0,
    s, lat, lap: 1, progress: s, lastIdx: 0,
    speed: 0, drift: false, drifting: false, boost: 0.35, boosting: false,
    offTrack: false, wallHit: 0, wasBeyondWall: false, spun: 0, slip: false, finished: false,
    finishTime: 0, lapTimes: [], lapStart: 0, bestLap: 0, place: 0,
    steerVis: 0, throttleVis: 0,
  };
}

export function placeOnTrack(car, track, s, lat) {
  const [x, y] = pointAt(track, s);
  const a = tangentAt(track, s);
  const nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
  car.x = x + nx * lat; car.y = y + ny * lat;
  car.angle = a; car.s = s; car.lat = lat; car.progress = s;
  car.vx = 0; car.vy = 0; car.speed = 0;
  car.lastIdx = Math.round((s / track.length) * track.samples) % track.samples;
}

// One fixed step. input: {throttle 0..1, brake 0..1, steer -1..1, drift bool, boost bool}
export function stepCar(car, track, input, dt, time) {
  const d = car.def;
  const fwdX = Math.cos(car.angle), fwdY = Math.sin(car.angle);
  const fwdSpeed = car.vx * fwdX + car.vy * fwdY;
  const latX = -fwdY, latY = fwdX;
  let latSpeed = car.vx * latX + car.vy * latY;

  // Steering: authority grows with speed but never vanishes (a wedged car
  // must still be able to turn away from the wall), and the turn rate eases
  // off at high speed so full lock stays controllable instead of spinning.
  const steerAuthority = Math.max(0.3, clamp(Math.abs(fwdSpeed) / 120, 0, 1));
  const speedTurnScale = 1 / (1 + Math.abs(fwdSpeed) / 380);
  const steerRate = d.turn * speedTurnScale * input.steer * steerAuthority * (fwdSpeed >= 0 ? 1 : -1);
  const driftTurn = car.drifting ? 1.35 : 1.0;
  car.angle += steerRate * driftTurn * dt;
  car.steerVis = input.steer;

  // Longitudinal forces.
  let accel = 0;
  if (input.throttle > 0) accel += d.accel * input.throttle;
  if (input.brake > 0) accel -= d.brake * input.brake;
  accel -= PHYSICS.rolling * Math.sign(fwdSpeed);
  accel -= PHYSICS.drag * fwdSpeed * Math.abs(fwdSpeed);
  if (car.offTrack) accel -= PHYSICS.offTrackDrag * fwdSpeed * Math.abs(fwdSpeed);
  let top = d.topSpeed + (car.slip ? PHYSICS.slipBonus : 0);
  if (car.boosting && car.boost > 0) {
    accel += PHYSICS.boostPower;
    car.boost = Math.max(0, car.boost - PHYSICS.boostDrain * dt);
    top += 40;
  }
  let newFwd = fwdSpeed + accel * dt;
  if (newFwd > top) newFwd = top;
  if (newFwd < -60) newFwd = -60;
  if (input.throttle <= 0 && input.brake <= 0 && Math.abs(newFwd) < 8) newFwd = 0;

  // Lateral grip: velocity eases back toward the heading. Drifting cuts it hard.
  const grip = car.drifting ? d.driftGrip : (car.offTrack ? PHYSICS.offTrackGrip : d.grip);
  const lineBonus = car.onLine ? PHYSICS.lineGripBonus : 0;
  latSpeed *= Math.exp(-(grip + lineBonus) * dt);
  if (car.drifting) {
    // A drifting car keeps sliding sideways: cap the slide so it stays controllable.
    latSpeed = clamp(latSpeed, -140, 140);
    car.boost = Math.min(1, car.boost + PHYSICS.boostGainDrift * d.driftBoost * dt);
  }
  if (car.slip) car.boost = Math.min(1, car.boost + PHYSICS.boostGainSlip * dt);

  const nfx = Math.cos(car.angle), nfy = Math.sin(car.angle);
  const nlx = -nfy, nly = nfx;
  car.vx = nfx * newFwd + nlx * latSpeed;
  car.vy = nfy * newFwd + nly * latSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.throttleVis = input.throttle;

  // Track position: nearest sample, lateral offset, off-track and wall.
  const idx = nearestIndex(track, car.x, car.y, car.lastIdx);
  car.lastIdx = idx;
  const s = indexToS(track, idx);
  const lat = lateralOffset(track, car.x, car.y, idx);
  // Lap progress: unwrapped arc distance, robust to the start-line wrap.
  let ds = s - car.s;
  if (ds > track.length / 2) ds -= track.length;
  if (ds < -track.length / 2) ds += track.length;
  car.s = s;
  car.lat = lat;
  car.progress += ds;
  car.onLine = Math.abs(lat) < 14;
  car.offTrack = Math.abs(lat) > track.halfWidth - 4;
  if (Math.abs(lat) > track.halfWidth + 10) {
    // Wall: push back inside. Speed is scrubbed only on first contact — a car
    // grinding along the wall keeps its speed and can steer away instead of
    // getting wedged forever at speed 6 with no steering authority.
    const over = Math.abs(lat) - (track.halfWidth + 10);
    const sign = Math.sign(lat);
    const tx = Math.cos(tangentAt(track, s) + Math.PI / 2) * sign;
    const ty = Math.sin(tangentAt(track, s) + Math.PI / 2) * sign;
    car.x -= tx * over; car.y -= ty * over;
    if (!car.wasBeyondWall) {
      const keep = PHYSICS.wallBounce;
      car.vx *= keep; car.vy *= keep;
      car.speed *= keep;
      car.wallHit = 1;
    }
    car.wasBeyondWall = true;
    car.lat = lateralOffset(track, car.x, car.y, car.lastIdx);
    car.offTrack = Math.abs(car.lat) > track.halfWidth - 4;
  } else {
    car.wasBeyondWall = false;
    if (car.wallHit > 0) car.wallHit = Math.max(0, car.wallHit - dt * 3);
  }
  if (car.spun > 0) car.spun = Math.max(0, car.spun - dt);

  // Lap counting from unwrapped progress.
  const lapFloat = car.progress / track.length;
  const lap = Math.floor(lapFloat) + 1;
  if (lap > car.lap && !car.finished) {
    const lapTime = time - car.lapStart;
    car.lapTimes.push(lapTime);
    if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = time;
    car.lap = lap;
  }
  return car;
}

// Spin-out: VIPER loses the rear when drifting too long at high lateral slide.
export function maybeSpin(car, rng) {
  if (car.drifting && Math.abs(car.speed) > 300 && car.def.id === 'viper') {
    if (rng() < 0.0035) {
      car.spun = 0.9;
      car.angle += (rng() < 0.5 ? 1 : -1) * 1.9;
      car.vx *= 0.4; car.vy *= 0.4;
      return true;
    }
  }
  return false;
}

export function carSpeedKmh(car) { return Math.round(Math.abs(car.speed) * 0.9); }
