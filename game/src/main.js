// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens:
// title, play, paused and race over, with a three-light countdown between
// title and play.
//
// ?seed=N fixes the weather and the grid. ?shot=start|play|duel|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas, world.track, seed);
const audio = createAudio();
void createRandom;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.resume();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    lastLights = 0;
    announce('Lights out soon. Three laps of the Teluk Hujan coast road.');
  }

  function backToTitle() {
    world.reset();
    screen = SCREEN_TITLE;
    announce('Teluk Hujan GP. Press Enter or click to race.');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    const player = world.cars.find((c) => c.isPlayer);
    if (player.bestLapMs > 0 && (best === 0 || player.bestLapMs < best)) {
      best = player.bestLapMs;
      saveBest(best);
    }
    announce(`Race complete. You finished P${player.position}. Best lap ${player.bestLapMs} milliseconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) audio.resume();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      if (screen === SCREEN_TITLE) startRace();
      else backToTitle();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    const player = world.cars.find((c) => c.isPlayer);
    const events = world.step(STEP, input.controls());
    if (world.state.phase === 'countdown' && world.state.lightsLit !== lastLights) {
      lastLights = world.state.lightsLit;
      audio.lights(lastLights);
    }
    if (screen === SCREEN_PLAY && world.state.phase === 'over') finishRace();
    if (screen === SCREEN_PLAY && world.state.phase === 'race') {
      audio.engine(player.speed, player.nitroActive);
    }
    void events;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      // Attract mode: the field circulates behind the title.
      while (accumulator >= STEP) {
        const demo = { steer: 0, throttle: 0, brake: 0, nitro: false };
        world.step(STEP, demo);
        accumulator -= STEP;
        if (world.state.phase === 'over') world.reset();
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, now);
  }

  // Leaving the tab pauses a running race rather than letting the field drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY && world.state.phase === 'race') {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Teluk Hujan GP. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
