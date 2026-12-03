// The screenshot scenes behind ?shot=start|play|duel|end. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by an autopilot that drives the player's car the way the AI
// drives the field (aim at a point up the road, brake for the bends), so
// the frame is what a real race looks like and the same seed always gives
// the same frame.

import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 42;
const DUEL_SECONDS = 150;
const END_LIMIT_SECONDS = 420;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Drive the player's car: aim up the road, lift for the bends. Off the
 * road, aim back at it and keep it slow, as the AI field does. */
function autopilot(world, car) {
  const track = world.track;
  if (car.offTrack) {
    const target = track.at(car.s + 40);
    const want = Math.atan2(target.y - car.y, target.x - car.x);
    return {
      steer: clamp(angleDiff(want, car.angle) * 2.4, -1, 1),
      throttle: car.speed < 260 ? 1 : 0.25,
      brake: car.speed > 280 ? 1 : 0,
      nitro: false,
    };
  }
  const look = track.at(car.u + Math.max(90, car.speed * 0.85));
  const want = Math.atan2(look.y - car.y, look.x - car.x);
  const steer = clamp(angleDiff(want, car.angle) * 2.4, -1, 1);
  let bend = 0;
  for (let d = 0; d < 260; d += 26) bend += Math.abs(track.at(car.u + d).curvature);
  const targetSpeed = clamp(560 - bend * 1500, 250, 560);
  return {
    steer,
    throttle: car.speed < targetSpeed ? 1 : 0.25,
    brake: car.speed > targetSpeed + 40 ? 1 : 0,
    nitro: false,
  };
}

function drive(world, seconds, until) {
  const steps = Math.floor(seconds / STEP);
  const player = world.cars.find((c) => c.isPlayer);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, autopilot(world, player));
    if (until && until(world, player)) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best lap to show. Any unknown name is the title scene.
 */
export function stageShot(name, world) {
  world.reset();
  const player = world.cars.find((c) => c.isPlayer);
  if (name === 'play') {
    drive(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY, best: player.bestLapMs };
  }
  if (name === 'duel') {
    // Lap 3, on the run to the line, nitro lit. (Position is whatever the
    // race gave; the shot is the chase, not a podium promise.)
    drive(world, DUEL_SECONDS, (w, p) => p.lap >= 3 && (p.u % w.track.length) > w.track.length * 0.7);
    player.nitroActive = true;
    player.nitro = 2.4;
    return { screen: SCREEN_PLAY, best: player.bestLapMs };
  }
  if (name === 'end') {
    drive(world, END_LIMIT_SECONDS, (w, p) => p.finished);
    return { screen: SCREEN_OVER, best: player.bestLapMs };
  }
  drive(world, START_SECONDS);
  return { screen: SCREEN_TITLE, best: 0 };
}
