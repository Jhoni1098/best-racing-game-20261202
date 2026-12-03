// Everything the eye sees: the coast road, the cars, the rain, the HUD and
// the screens. The world is drawn through a camera that follows the player;
// the HUD is drawn in fixed 1280x720 logical space on top. All decoration
// (grass patches, trees, kerbs, corner numbers) is laid out once from a
// seeded stream, so the same seed always paints the same circuit.

import { CAR, FONT, LAPS, PALETTE } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const VIEW = { width: 1280, height: 720 };
const ZOOM = 0.92;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function formatMs(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const r = total % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

function kmh(pxPerSec) {
  return Math.round(Math.abs(pxPerSec) * 0.9);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas, track, seed) {
  const ctx = canvas.getContext('2d');
  const rng = createRandom(seed ^ 0x5f3759df);

  // ---- static decoration, laid out once ---------------------------------
  const grassPatches = [];
  for (let i = 0; i < 260; i += 1) {
    const x = rng() * 2800;
    const y = rng() * 1800;
    const near = track.nearest(x, y);
    if (near.dist < track.halfWidth + 60) continue;
    grassPatches.push({ x, y, r: 24 + rng() * 70, light: rng() < 0.5 });
  }
  const trees = [];
  for (let i = 0; i < 130; i += 1) {
    const x = 60 + rng() * 2680;
    const y = 60 + rng() * 1680;
    const near = track.nearest(x, y);
    if (near.dist < track.halfWidth + 46) continue;
    trees.push({ x, y, r: 12 + rng() * 10 });
  }
  const rain = [];
  for (let i = 0; i < 110; i += 1) {
    rain.push({ x: rng() * VIEW.width, y: rng() * VIEW.height, len: 9 + rng() * 12, speed: 520 + rng() * 260 });
  }
  const skidTrails = [];

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }
  resize();
  window.addEventListener('resize', resize);

  // ---- world -------------------------------------------------------------
  function drawGround(cam) {
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(cam.x - 760, cam.y - 460, 1520, 920);
    for (const p of grassPatches) {
      ctx.fillStyle = p.light ? PALETTE.grassLight : PALETTE.grassDark;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // The sea, south of the start straight, with a sand edge.
    ctx.fillStyle = PALETTE.sand;
    ctx.fillRect(cam.x - 760, 1568, 1520, 26);
    ctx.fillStyle = PALETTE.water;
    ctx.fillRect(cam.x - 760, 1594, 1520, 400);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    for (let x = Math.floor((cam.x - 760) / 90) * 90; x < cam.x + 760; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 1640);
      ctx.quadraticCurveTo(x + 22, 1632, x + 45, 1640);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 30, 1720);
      ctx.quadraticCurveTo(x + 52, 1712, x + 75, 1720);
      ctx.stroke();
    }
  }

  function traceCentreline() {
    ctx.beginPath();
    const s = track.samples;
    ctx.moveTo(s[0].x, s[0].y);
    for (let i = 1; i < s.length; i += 1) ctx.lineTo(s[i].x, s[i].y);
    ctx.closePath();
  }

  function drawTrack() {
    // Runoff, then asphalt, then a lighter inner band for the edge.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    traceCentreline();
    ctx.strokeStyle = PALETTE.grassDark;
    ctx.lineWidth = (track.halfWidth + 30) * 2;
    ctx.stroke();
    traceCentreline();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke();
    traceCentreline();
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = (track.halfWidth - 10) * 2;
    ctx.stroke();
    // Centre dashes.
    traceCentreline();
    ctx.strokeStyle = PALETTE.lineYellow;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Kerbs on the bends: red/white blocks on the outside edge.
    const s = track.samples;
    let red = true;
    for (let i = 0; i < s.length; i += 10) {
      if (Math.abs(s[i].curvature) < 0.016) continue;
      const a = s[i].angle;
      const nx = Math.cos(a + Math.PI / 2);
      const ny = Math.sin(a + Math.PI / 2);
      const side = s[i].curvature > 0 ? 1 : -1;
      const cx = s[i].x + nx * side * (track.halfWidth + 2);
      const cy = s[i].y + ny * side * (track.halfWidth + 2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.fillStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.fillRect(-13, -7, 26, 14);
      ctx.restore();
      red = !red;
    }
    // Standing water.
    for (const z of track.puddles) {
      const p = track.at((z.start + z.end) / 2);
      const nx = Math.cos(p.angle + Math.PI / 2);
      const ny = Math.sin(p.angle + Math.PI / 2);
      ctx.save();
      ctx.translate(p.x + nx * 18, p.y + ny * 18);
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(70, 140, 175, 0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 62, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(220, 240, 250, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-8, -6, 34, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Start / finish: a chequered band across the road at s = 0.
    const start = track.at(0);
    const nx = Math.cos(start.angle + Math.PI / 2);
    const ny = Math.sin(start.angle + Math.PI / 2);
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(start.angle);
    const sq = 11;
    for (let row = -track.halfWidth; row < track.halfWidth; row += sq) {
      for (let col = -8; col < 8; col += sq) {
        const on = (Math.floor(row / sq) + Math.floor(col / sq)) % 2 === 0;
        ctx.fillStyle = on ? '#f2ede2' : '#14161a';
        ctx.fillRect(col, row, sq, sq);
      }
    }
    ctx.restore();
    // Trees.
    for (const t of trees) {
      ctx.fillStyle = '#0c241b';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d5c40';
      ctx.beginPath();
      ctx.arc(t.x - 3, t.y - 3, t.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    if (car.nitroActive) {
      ctx.fillStyle = 'rgba(55, 200, 232, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-CAR.length / 2, -8);
      ctx.lineTo(-CAR.length / 2 - 26 - Math.random() * 10, 0);
      ctx.lineTo(-CAR.length / 2, 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, -CAR.length / 2 + 2, -CAR.width / 2 + 3, CAR.length, CAR.width, 8);
    ctx.fill();
    ctx.fillStyle = car.color;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(10, 16, 20, 0.85)';
    roundRect(ctx, -6, -CAR.width / 2 + 4, 16, CAR.width - 8, 4);
    ctx.fill();
    ctx.fillStyle = car.color;
    ctx.fillRect(CAR.length / 2 - 8, -CAR.width / 2 + 2, 4, 5);
    ctx.fillRect(CAR.length / 2 - 8, CAR.width / 2 - 7, 4, 5);
    // Headlights.
    ctx.fillStyle = '#fff8d0';
    ctx.beginPath();
    ctx.arc(CAR.length / 2 - 1, -8, 2.4, 0, Math.PI * 2);
    ctx.arc(CAR.length / 2 - 1, 8, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // Number roundel on the roof.
    ctx.fillStyle = '#10141a';
    ctx.beginPath();
    ctx.arc(2, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 2, 0.5);
    ctx.restore();
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.kind === 'dust' ? `rgba(160, 140, 110, ${a * 0.5})` : PALETTE.spray;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.kind === 'dust' ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---- HUD ---------------------------------------------------------------
  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(world, timeMs) {
    const player = world.cars.find((c) => c.isPlayer);
    const state = world.state;
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap.
    panel(18, 16, 250, 86);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 34, 40);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 40px ' + FONT;
    ctx.fillText(`${Math.min(player.lap, LAPS)} / ${LAPS}`, 34, 80);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.fillText(`BEST  ${formatMs(player.bestLapMs)}`, 150, 40);
    ctx.fillText(`LAST  ${formatMs(player.lastLapMs)}`, 150, 62);
    ctx.fillText(`GATE  ${player.gateIndex}/8`, 150, 84);
    // Top-centre: position + race time.
    panel(490, 16, 300, 86);
    ctx.fillStyle = player.position === 1 ? PALETTE.hudAccent : PALETTE.hudText;
    ctx.font = '800 40px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(`P${player.position}`, 590, 62);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.fillText(`OF ${world.cars.length}`, 640, 56);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '700 20px ' + FONT;
    ctx.fillText(formatMs(state.raceMs), 640, 88);
    // Top-right: speed + nitro.
    panel(1012, 16, 250, 86);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 44px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh(player.speed)), 1180, 66);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.fillText('km/h', 1244, 62);
    ctx.fillStyle = player.nitroActive ? PALETTE.hudNitro : PALETTE.hudMuted;
    ctx.font = '700 13px ' + FONT;
    ctx.fillText(player.nitroActive ? 'NITRO!' : `NITRO ${player.nitro.toFixed(1)}s`, 1244, 88);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(1028, 92, 218, 5);
    ctx.fillStyle = PALETTE.hudNitro;
    ctx.fillRect(1028, 92, 218 * (player.nitro / CAR.nitroSeconds), 5);
    // Bottom-left: controls hint.
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('↑/W accelerate · ↓/S brake · ←/→ steer · SPACE nitro · P pause', 20, 700);
    if (player.offTrack) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.font = '800 18px ' + FONT;
      ctx.fillText('OFF TRACK — SLOW!', 20, 668);
    } else if (player.inPuddle) {
      ctx.fillStyle = PALETTE.hudNitro;
      ctx.font = '800 18px ' + FONT;
      ctx.fillText('STANDING WATER — EASY ON THE STEERING', 20, 668);
    }
    drawMinimap(world);
    drawRain(timeMs);
  }

  function drawMinimap(world) {
    const s = track.samples;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of s) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const w = 190;
    const h = 118;
    const x0 = VIEW.width - w - 18;
    const y0 = VIEW.height - h - 18;
    const sc = Math.min(w / (maxX - minX), h / (maxY - minY));
    panel(x0 - 8, y0 - 8, w + 16, h + 16);
    ctx.strokeStyle = 'rgba(244, 241, 230, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= s.length; i += 4) {
      const p = s[i % s.length];
      const px = x0 + (p.x - minX) * sc;
      const py = y0 + (p.y - minY) * sc;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of world.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x0 + (car.x - minX) * sc, y0 + (car.y - minY) * sc, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function drawRain(timeMs) {
    ctx.strokeStyle = PALETTE.rain;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const r of rain) {
      const y = (r.y + timeMs * r.speed / 1000) % (VIEW.height + 40) - 20;
      const x = r.x + (y * 0.12) % 40;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + r.len);
    }
    ctx.stroke();
  }

  // ---- screens -----------------------------------------------------------
  function drawTitle(world, bestMs) {
    ctx.fillStyle = 'rgba(6, 14, 16, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.title;
    ctx.font = '800 76px ' + FONT;
    ctx.fillText('TELUK HUJAN GP', VIEW.width / 2, 250);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '600 24px ' + FONT;
    ctx.fillText('Monsoon Coast Grand Prix — 3 laps, 6 cars, one wet road', VIEW.width / 2, 300);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 18px ' + FONT;
    ctx.fillText('The rain never stops. The puddles never dry. Brake late, and the sea is waiting.', VIEW.width / 2, 336);
    if (bestMs > 0) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.font = '700 18px ' + FONT;
      ctx.fillText(`Your best lap here: ${formatMs(bestMs)}`, VIEW.width / 2, 372);
    }
    const pulse = 0.65 + 0.35 * Math.sin(Date.now() / 280);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px ' + FONT;
    ctx.fillText('CLICK OR PRESS ENTER TO RACE', VIEW.width / 2, 460);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 16px ' + FONT;
    ctx.fillText('↑/W accelerate   ↓/S brake   ←/→ steer   SPACE nitro   P pause', VIEW.width / 2, 500);
    ctx.fillText('Finish all 3 laps — every gate counts, cutting the hairpin does not.', VIEW.width / 2, 528);
  }

  function drawLights(world) {
    const lit = world.state.lightsLit;
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < lit ? '#ff3b30' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(VIEW.width / 2 - 70 + i * 70, 150, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 30px ' + FONT;
    ctx.fillText('LIGHTS OUT IN…', VIEW.width / 2, 100);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6, 14, 16, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 54px ' + FONT;
    ctx.fillText('PAUSED', VIEW.width / 2, 330);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 20px ' + FONT;
    ctx.fillText('Press P or click to keep racing', VIEW.width / 2, 372);
  }

  function drawOver(world) {
    ctx.fillStyle = 'rgba(6, 14, 16, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const player = world.cars.find((c) => c.isPlayer);
    const order = world.rankCars();
    ctx.textAlign = 'center';
    ctx.fillStyle = player.position === 1 ? PALETTE.title : PALETTE.hudText;
    ctx.font = '800 58px ' + FONT;
    ctx.fillText(player.position === 1 ? 'YOU WIN THE MONSOON!' : 'RACE COMPLETE', VIEW.width / 2, 130);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '700 24px ' + FONT;
    ctx.fillText(`You finished P${player.position} — best lap ${formatMs(player.bestLapMs)}`, VIEW.width / 2, 176);
    // Results table.
    const x0 = 400;
    const y0 = 220;
    panel(x0 - 30, y0 - 34, 510, 54 + order.length * 40);
    ctx.textAlign = 'left';
    order.forEach((car, i) => {
      const y = y0 + i * 40;
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x0, y + 2, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = '700 20px ' + FONT;
      ctx.fillText(`P${i + 1}  ${car.name}`, x0 + 22, y + 9);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.fillText(car.finished ? formatMs(car.finishMs) : `LAP ${Math.min(car.lap, LAPS)}`, x0 + 450, y + 9);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 18px ' + FONT;
    ctx.fillText('Press Enter or click to race again', VIEW.width / 2, y0 + 54 + order.length * 40 + 20);
  }

  // ---- main draw ---------------------------------------------------------
  function draw(world, screen, bestMs, timeMs) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = Math.min(canvas.width / (VIEW.width * dpr), canvas.height / (VIEW.height * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b1512';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const ox = (canvas.width - VIEW.width * dpr * scale) / 2;
    const oy = (canvas.height - VIEW.height * dpr * scale) / 2;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, ox, oy);

    const player = world.cars.find((c) => c.isPlayer);
    const camX = clamp(player.x, 640 / ZOOM, 2800 - 640 / ZOOM);
    const camY = clamp(player.y, 360 / ZOOM, 1800 - 360 / ZOOM);

    // Skid trails: record where a sliding car has been.
    for (const car of world.cars) {
      if (car.skid > 0.45 && car.speed > 120) {
        skidTrails.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
        if (skidTrails.length > 300) skidTrails.shift();
      }
    }
    for (const t of skidTrails) t.life -= 0.004;

    ctx.save();
    ctx.translate(VIEW.width / 2, VIEW.height / 2);
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-camX, -camY);
    drawGround({ x: camX, y: camY });
    drawTrack();
    for (let i = skidTrails.length - 1; i >= 0; i -= 1) {
      const t = skidTrails[i];
      if (t.life <= 0) {
        skidTrails.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.angle);
      ctx.fillStyle = `rgba(12, 12, 14, ${t.life * 0.4})`;
      ctx.fillRect(-20, -10, 40, 3);
      ctx.fillRect(-20, 7, 40, 3);
      ctx.restore();
    }
    drawParticles(world.particles);
    const sorted = [...world.cars].sort((a, b) => a.y - b.y);
    for (const car of sorted) drawCar(car);
    ctx.restore();

    if (screen === SCREEN_TITLE) drawTitle(world, bestMs);
    else {
      if (screen !== SCREEN_OVER) drawHud(world, timeMs);
      if (world.state.phase === 'countdown') drawLights(world);
      if (screen === SCREEN_PAUSED) drawPaused();
      if (screen === SCREEN_OVER) drawOver(world);
    }
  }

  return { draw, VIEW };
}
