// Keyboard and mouse, read every frame. Arrows or WASD drive, Space is
// nitro, P or Escape pauses, Enter/Space/click confirms on the title and
// results screens. The controls object the world reads is rebuilt fresh
// each frame from the held keys, so a stuck key cannot wedge the car.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let mouse = { x: 0, y: 0, clicked: false };

  function codeOf(event) {
    return event.code;
  }

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    held.add(codeOf(event));
    if (event.code === 'Enter' || event.code === 'Space') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
  }

  function onKeyUp(event) {
    held.delete(codeOf(event));
  }

  function onMouseDown(event) {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, clicked: true };
    actions |= ACTION_CONFIRM;
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, clicked: mouse.clicked };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);

  function down(...codes) {
    return codes.some((c) => held.has(c));
  }

  /** The driving controls for this frame. */
  function controls() {
    const throttle = down('ArrowUp', 'KeyW') ? 1 : 0;
    const brake = down('ArrowDown', 'KeyS') ? 1 : 0;
    const steer = (down('ArrowLeft', 'KeyA') ? -1 : 0) + (down('ArrowRight', 'KeyD') ? 1 : 0);
    return {
      throttle,
      brake,
      steer,
      nitro: down('Space', 'ShiftLeft', 'ShiftRight'),
    };
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    mouse.clicked = false;
    return taken;
  }

  function takeMouse() {
    const taken = { ...mouse };
    mouse.clicked = false;
    return taken;
  }

  return { controls, takeActions, takeMouse };
}
