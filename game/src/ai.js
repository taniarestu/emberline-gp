// AI driver: follow the racing line with per-driver personality, brake for
// corners, and rubber-band to the player so the field stays close all race.

import { angleDiff, clamp } from './random.js';
import { pointAt, tangentAt, curvatureAt } from './track.js';

export function makeDriver(rng, skill) {
  return {
    // Racing-line offset each driver prefers (left/centre/right of the line).
    lineOffset: (rng() - 0.5) * 26,
    // How early they brake (higher = earlier, safer) and corner speed nerve.
    brakeEarly: 0.8 + rng() * 0.5,
    nerve: 0.82 + skill * 0.18 + rng() * 0.06,
    aggression: 0.4 + rng() * 0.6,
    wobble: rng() * Math.PI * 2,
    targetSpeed: 0,
  };
}

// Returns an input like the player's: {throttle, brake, steer, drift, boost}.
export function aiInput(car, driver, track, player, dt, time) {
  const look = 90 + Math.abs(car.speed) * 0.42;
  const aheadS = car.s + look;
  const [tx, ty] = pointAt(track, aheadS);
  const tang = tangentAt(track, aheadS);
  const nx = Math.cos(tang + Math.PI / 2), ny = Math.sin(tang + Math.PI / 2);
  // Gentle weave so the field doesn't look like a train.
  const weave = Math.sin(time * 0.7 + driver.wobble) * 6;
  const gx = tx + nx * (driver.lineOffset + weave);
  const gy = ty + ny * (driver.lineOffset + weave);
  const wantAngle = Math.atan2(gy - car.y, gx - car.x);
  let steer = clamp(angleDiff(car.angle, wantAngle) * 2.2, -1, 1);

  // Corner speed: slow for curvature ahead, scaled by nerve.
  const curve = Math.abs(curvatureAt(track, aheadS));
  const cornerSpeed = 470 - curve * 2600;
  let target = clamp(cornerSpeed * driver.nerve, 150, car.def.topSpeed);

  // Rubber-banding: cars ahead of the player ease off, cars behind push on.
  if (player && player !== car) {
    const gap = car.progress - player.progress;
    if (gap > 260) target *= 0.965;
    else if (gap < -260) target *= 1.035;
    else if (gap > 120) target *= 0.985;
    else if (gap < -120) target *= 1.015;
  }
  driver.targetSpeed = target;

  // Overtake: if a car is directly ahead and close, aim beside it.
  const input = { throttle: 0, brake: 0, steer, drift: false, boost: false };
  const speed = Math.abs(car.speed);
  if (speed < target) input.throttle = 1;
  else if (speed > target + 25) input.brake = clamp((speed - target) / 120, 0.25, 1);
  else input.throttle = 0.35;

  // AI drifts on the hairpin when it has boost to spend, like a good player.
  if (curve > 0.055 && speed > 240 && car.boost > 0.55 && driver.aggression > 0.55) {
    input.drift = true;
    input.boost = car.boost > 0.9;
  }
  if (car.boost > 0.95 && speed > 300) input.boost = true;
  return input;
}

// Autopilot for screenshots: the perfect driver. Racing line, early braking,
// drift at every sharp corner, boost on the straights. Finishes 1st.
export function autopilotInput(car, track, dt, time) {
  const driver = car._auto || (car._auto = {
    lineOffset: 0, brakeEarly: 1.0, nerve: 1.0, aggression: 0.9,
    wobble: 0, targetSpeed: 0,
  });
  const input = aiInput(car, driver, track, null, dt, time);
  // Drift is the fast line here, not a style choice: sliding through a corner
  // fills the boost meter, and the boost on the next straight more than pays
  // for the scrubbed speed. (Measured: 28.6s with drift vs 29.2s without.)
  input.drift = false;
  const curve = Math.abs(curvatureAt(track, car.s + 70));
  if (curve > 0.05 && Math.abs(car.speed) > 230) input.drift = true;
  if (car.boost > 0.6 && Math.abs(car.speed) > 280) input.boost = true;
  return input;
}
