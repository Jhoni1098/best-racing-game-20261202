// The race itself: cars, physics, the AI field, lap validation and the
// clock. A car is a point with a heading and a velocity vector; the engine
// pushes along the heading, the tyres scrub sideways slide off at a rate
// that depends on the surface — asphalt grips, a puddle does not, grass
// barely moves the car at all. Laps only count when every one of the eight
// gates is passed in order, so cutting the hairpin buys nothing.

import { CAR, COUNTDOWN, FIELD_SIZE, LAPS, STEP } from './config.js';
import { createTrack } from './track.js';

export const EVENT_NONE = 0;
export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;

const AI_DEFS = [
  { name: 'R. MAHARANI', color: '#37c8e8', number: 7, skill: 0.99, line: -34 },
  { name: 'D. SAPUTRA', color: '#e5534b', number: 12, skill: 0.97, line: 30 },
  { name: 'S. WIJAYA', color: '#7ee081', number: 23, skill: 0.95, line: -18 },
  { name: 'A. PRATAMA', color: '#c98bf0', number: 44, skill: 0.93, line: 36 },
  { name: 'L. KUSUMA', color: '#f2ede2', number: 58, skill: 0.91, line: -8 },
];

const PLAYER_DEF = { name: 'YOU', color: '#ffb03a', number: 3, skill: 1, line: 0 };

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeCar(def, slot, track) {
  return {
    ...def,
    isPlayer: def === PLAYER_DEF,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    u: slot.s - track.length, // grid sits just behind the line: u starts negative
    s: slot.s,
    index: slot.index,
    lap: 1,
    gateIndex: 0,
    nextGateU: track.gates[1],
    lapStart: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    totalTime: 0,
    finished: false,
    finishMs: 0,
    position: 0,
    nitro: CAR.nitroSeconds,
    nitroActive: false,
    offTrack: false,
    inPuddle: false,
    slide: 0,
    skid: 0,
  };
}

export function createWorld(seed) {
  const track = createTrack(seed);
  const cars = [];
  const state = {
    phase: 'countdown', // countdown | race | over
    countdown: COUNTDOWN.lights * COUNTDOWN.lightSeconds,
    lightsLit: 0,
    raceMs: 0,
    overMs: 0,
    winner: null,
  };
  const particles = [];

  function reset() {
    cars.length = 0;
    // Player starts last (P6) so the race is a fight forward.
    const order = [...AI_DEFS, PLAYER_DEF];
    for (let i = 0; i < FIELD_SIZE; i += 1) {
      cars.push(makeCar(order[i], track.gridSlot(i), track));
    }
    state.phase = 'countdown';
    state.countdown = COUNTDOWN.lights * COUNTDOWN.lightSeconds;
    state.lightsLit = 0;
    state.raceMs = 0;
    state.overMs = 0;
    state.winner = null;
    particles.length = 0;
  }

  /** How fast this stretch of road allows, from the bends ahead. */
  function cornerSpeed(car) {
    let bend = 0;
    const ahead = car.u + car.speed * 0.55 + 120;
    for (let d = 0; d < 260; d += 26) {
      bend += Math.abs(track.at(car.u + d).curvature);
    }
    void ahead;
    return clamp(560 - bend * 1500, 220, 560);
  }

  function aiControls(car, dt) {
    // Off the road, the job is getting back on it: aim at the road just
    // ahead and keep it slow, instead of chasing a racing line from the
    // infield, which only wanders the car in circles.
    if (car.offTrack) {
      const target = track.at(car.s + 40);
      const want = Math.atan2(target.y - car.y, target.x - car.x);
      const steer = clamp(angleDiff(want, car.angle) * 2.4, -1, 1);
      return { steer, throttle: car.speed < 260 ? 1 : 0.25, brake: car.speed > 280 ? 1 : 0, nitro: false };
    }
    const look = car.u + Math.max(90, car.speed * 0.85);
    const target = track.at(look);
    const def = AI_DEFS.find((d) => d.number === car.number);
    const line = def ? def.line : 0;
    const nx = Math.cos(target.angle + Math.PI / 2);
    const ny = Math.sin(target.angle + Math.PI / 2);
    const tx = target.x + nx * line;
    const ty = target.y + ny * line;
    const want = Math.atan2(ty - car.y, tx - car.x);
    const steer = clamp(angleDiff(want, car.angle) * 2.4, -1, 1);
    let targetSpeed = cornerSpeed(car) * (def ? def.skill : 1);
    // Rubber band: the field never runs away from the player, and never
    // gets left for dead either.
    const player = cars.find((c) => c.isPlayer);
    if (player && !car.isPlayer) {
      const gap = player.u - car.u;
      if (gap > 500) targetSpeed *= 1.07;
      else if (gap < -700) targetSpeed *= 0.94;
    }
    const throttle = car.speed < targetSpeed ? 1 : 0.25;
    const brake = car.speed > targetSpeed + 40 ? 1 : 0;
    return { steer, throttle, brake, nitro: false };
  }

  function stepCar(car, controls, dt) {
    const speed = Math.hypot(car.vx, car.vy);
    car.speed = speed;
    const near = track.nearest(car.x, car.y, car.index);
    car.index = near.index;
    car.offTrack = near.dist > track.halfWidth + 4;
    car.inPuddle = !car.offTrack && track.inPuddle(near.s);
    const grip = car.offTrack ? CAR.gripGrass : car.inPuddle ? CAR.gripPuddle : CAR.gripAsphalt;

    // Steering bites less the faster the car goes, and less again in a puddle.
    const steerAuthority = clamp(1.15 - speed / 620, 0.35, 1.15) * (car.inPuddle ? 0.55 : 1);
    car.angle += controls.steer * CAR.steerRate * steerAuthority * dt * (speed > 12 ? 1 : 0.4);

    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    let accel = 0;
    if (controls.throttle > 0) accel += CAR.accel * controls.throttle;
    if (controls.brake > 0) accel -= CAR.brake * controls.brake;
    if (car.offTrack) accel *= 0.45;
    car.nitroActive = false;
    if (controls.nitro && car.nitro > 0 && !car.offTrack) {
      accel += CAR.nitroAccel;
      car.nitro = Math.max(0, car.nitro - dt);
      car.nitroActive = true;
    }
    car.vx += fx * accel * dt;
    car.vy += fy * accel * dt;

    // Split velocity into along-heading and sideways, scrub the sideways
    // part off at the grip rate: this is what makes a puddle feel wet.
    const forward = car.vx * fx + car.vy * fy;
    const sideX = car.vx - fx * forward;
    const sideY = car.vy - fy * forward;
    const scrub = Math.max(0, 1 - grip * dt);
    car.vx = fx * forward + sideX * scrub;
    car.vy = fy * forward + sideY * scrub;
    car.slide = Math.hypot(sideX, sideY);

    // Drag and the surface speed cap.
    const top = car.nitroActive ? CAR.nitroTop : car.offTrack ? CAR.grassTop : CAR.topSpeed;
    const drag = 1 - 0.22 * dt;
    car.vx *= drag;
    car.vy *= drag;
    const v2 = Math.hypot(car.vx, car.vy);
    if (v2 > top) {
      car.vx = (car.vx / v2) * top;
      car.vy = (car.vy / v2) * top;
    }
    if (Math.abs(forward) < 6 && controls.throttle <= 0 && controls.brake <= 0) {
      car.vx *= 0.9;
      car.vy *= 0.9;
    }

    const px = car.x;
    const py = car.y;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Progress along the loop: project this step's movement onto the road's
    // direction at the nearest sample. The road doubles back on itself at
    // the hairpin and the two legs run close together there, so comparing
    // sample positions across the start/finish joint can flip the car onto
    // the wrong leg and send its lap count backwards; the projection only
    // ever moves as far as the car itself moved, and in the direction it
    // actually travelled.
    const after = track.nearest(car.x, car.y, car.index);
    car.index = after.index;
    const dirX = Math.cos(after.angle);
    const dirY = Math.sin(after.angle);
    const du = (car.x - px) * dirX + (car.y - py) * dirY;
    car.u += clamp(du, -40, 40);
    car.s = track.wrapS(car.u);
  }

  function stepGates(car) {
    while (car.u >= car.nextGateU && car.gateIndex < 8) {
      car.gateIndex += 1;
      car.nextGateU += track.length / 8;
    }
    if (car.gateIndex >= 8 && !car.finished) {
      const lapMs = state.raceMs - car.lapStart;
      car.lastLapMs = lapMs;
      if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lap += 1;
      car.gateIndex = 0;
      car.nextGateU = (car.lap - 1) * track.length + track.length / 8;
      car.lapStart = state.raceMs;
      car.nitro = Math.min(CAR.nitroSeconds, car.nitro + CAR.nitroRefillPerLap);
      if (car.lap > LAPS) {
        car.finished = true;
        car.finishMs = state.raceMs;
        car.totalTime = state.raceMs;
      }
      return EVENT_LAP;
    }
    return EVENT_NONE;
  }

  function rankCars() {
    const order = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.u - a.u;
    });
    order.forEach((c, i) => {
      c.position = i + 1;
    });
    return order;
  }

  function spawnSpray(car) {
    if (particles.length > 240) return;
    const bx = car.x - Math.cos(car.angle) * 22;
    const by = car.y - Math.sin(car.angle) * 22;
    for (let i = 0; i < 2; i += 1) {
      particles.push({
        x: bx + (Math.random() - 0.5) * 16,
        y: by + (Math.random() - 0.5) * 16,
        vx: -car.vx * 0.12 + (Math.random() - 0.5) * 60,
        vy: -car.vy * 0.12 + (Math.random() - 0.5) * 60,
        life: 0.5 + Math.random() * 0.4,
        max: 0.9,
        kind: car.offTrack ? 'dust' : 'spray',
      });
    }
  }

  function step(dt, playerControls) {
    let events = EVENT_NONE;
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      const total = COUNTDOWN.lights * COUNTDOWN.lightSeconds;
      const elapsed = total - state.countdown;
      state.lightsLit = Math.min(COUNTDOWN.lights, Math.floor(elapsed / COUNTDOWN.lightSeconds) + 1);
      if (state.countdown <= 0) {
        state.phase = 'race';
        for (const c of cars) c.lapStart = 0;
      }
      return events;
    }
    if (state.phase === 'over') {
      state.overMs += dt * 1000;
      return events;
    }

    state.raceMs += dt * 1000;
    for (const car of cars) {
      if (car.finished) {
        // A finished car coasts on, slowing gently, so the field does not freeze.
        car.vx *= 1 - 0.5 * dt;
        car.vy *= 1 - 0.5 * dt;
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        continue;
      }
      const controls = car.isPlayer ? playerControls : aiControls(car, dt);
      stepCar(car, controls, dt);
      if ((car.inPuddle || car.offTrack) && car.speed > 180) spawnSpray(car);
      if (car.slide > 90) car.skid = Math.min(1, car.skid + dt * 3);
      else car.skid = Math.max(0, car.skid - dt * 2);
      events |= stepGates(car);
    }

    // Bump the cars apart: two discs may not overlap.
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = 44;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const swap = (a.vx * nx + a.vy * ny - (b.vx * nx + b.vy * ny)) * 0.4;
          a.vx -= nx * swap;
          a.vy -= ny * swap;
          b.vx += nx * swap;
          b.vy += ny * swap;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    rankCars();
    const player = cars.find((c) => c.isPlayer);
    if (player && player.finished && state.phase === 'race') {
      state.phase = 'over';
      state.overMs = 0;
      state.winner = rankCars()[0];
      events |= EVENT_FINISH;
    }
    return events;
  }

  reset();
  return { track, cars, state, particles, reset, step, rankCars, EVENT_LAP, EVENT_FINISH };
}
