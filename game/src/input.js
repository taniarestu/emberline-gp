// Input: one map from physical keys to named actions. Simulation reads actions,
// never raw keys, so the same action map drives keyboard play and the autopilot.

export const ACTIONS = ['gas', 'brake', 'left', 'right', 'drift', 'boost', 'pause', 'restart', 'confirm'];

const KEYMAP = {
  ArrowUp: 'gas', KeyW: 'gas',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift',
  ShiftLeft: 'boost', ShiftRight: 'boost',
  KeyP: 'pause', Escape: 'pause',
  KeyR: 'restart',
  Enter: 'confirm',
};

export function makeInput() {
  const held = new Set();
  const pressed = new Set();
  const listeners = [];
  function onKeyDown(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!held.has(action)) pressed.add(action);
    held.add(action);
    for (const fn of listeners) fn(action, true);
  }
  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    held.delete(action);
    for (const fn of listeners) fn(action, false);
  }
  return {
    held, pressed,
    attach() {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
    },
    detach() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
    onAction(fn) { listeners.push(fn); },
    // Per-frame poll: clears the pressed set after the frame reads it.
    endFrame() { pressed.clear(); },
    isDown(action) { return held.has(action); },
    wasPressed(action) { return pressed.has(action); },
    // Mouse position in canvas pixels, for the select screens.
    mouse: { x: -1, y: -1, clicked: false },
    attachMouse(canvas) {
      canvas.addEventListener('mousemove', (e) => {
        const r = canvas.getBoundingClientRect();
        this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
        this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
      });
      canvas.addEventListener('mousedown', (e) => {
        const r = canvas.getBoundingClientRect();
        this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
        this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
        this.mouse.clicked = true;
      });
    },
    endMouseFrame() { this.mouse.clicked = false; },
  };
}

// Player input state -> physics input. Boost is Shift, or Space+gas double-tap free:
// here boost = Shift held while the meter is full enough; drift = Space.
export function playerPhysicsInput(input, car) {
  const steer = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);
  const drifting = input.isDown('drift') && Math.abs(car.speed) > 60;
  return {
    throttle: input.isDown('gas') ? 1 : 0,
    brake: input.isDown('brake') ? 1 : 0,
    steer,
    drift: drifting,
    boost: input.isDown('boost') && car.boost > 0.05,
  };
}
