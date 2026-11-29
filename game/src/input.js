// Tumbleforge — mouse, keyboard and touch input.
// Converts screen pixels to world coordinates through a toWorld() supplied by main.js
// (input.js never imports the renderer, so the input contract stays independent).

const PART_KEYS = ['beam', 'plate', 'girder', 'wheel', 'ball', 'tnt', 'balloon', 'rope', 'spring', 'piston', 'bumper', 'anchor'];

export function attachInput(canvas, game, hooks, toWorld) {
  let placing = false;
  let dragStart = null;
  let jointFrom = null;
  let ghostAngle = 0;
  let panSpace = false;
  let lastPointer = null;

  function worldOf(e) {
    // main.js's toWorld() takes CLIENT coordinates: it subtracts the
    // canvas rect and converts CSS -> buffer pixels itself. Passing
    // pre-subtracted relative coords (as this function once did) made
    // toWorld subtract the rect TWICE — every placement landed offset
    // by the canvas's page position, mostly UP by the height of the
    // app chrome above the canvas. Pass client coords untouched.
    return toWorld(e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    if (hooks.audioUnlock) hooks.audioUnlock();
    if (e.pointerType === 'touch' && canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    const p = worldOf(e);
    lastPointer = { x: e.clientX, y: e.clientY };
    if (e.button === 2 || e.button === 1) {
      if (e.button === 2 && hooks.onDelete) hooks.onDelete(p.x, p.y);
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    const part = game.selectedPart;
    if (part === 'rope' || part === 'spring') {
      jointFrom = p;
      dragStart = p;
      return;
    }
    if (e.shiftKey || panSpace) { dragStart = { x: e.clientX, y: e.clientY, pan: true }; return; }
    placing = true;
    if (hooks.onPlace) hooks.onPlace(part, p.x, p.y, ghostAngle);
  }

  function onPointerMove(e) {
    const p = worldOf(e);
    game.cursor = p;
    if (dragStart && dragStart.pan && lastPointer) {
      if (hooks.onPan) hooks.onPan(e.clientX - lastPointer.x, e.clientY - lastPointer.y);
      lastPointer = { x: e.clientX, y: e.clientY };
      return;
    }
    if (placing && hooks.onPlace) hooks.onPlace(game.selectedPart, p.x, p.y, ghostAngle);
    if (jointFrom && hooks.onJointDrag) hooks.onJointDrag(jointFrom, p);
    lastPointer = { x: e.clientX, y: e.clientY };
  }

  function onPointerUp(e) {
    if (jointFrom) {
      const p = worldOf(e);
      if (hooks.onJoint) hooks.onJoint(game.selectedPart, jointFrom, p);
      jointFrom = null;
    }
    placing = false;
    dragStart = null;
    if (hooks.onDragEnd) hooks.onDragEnd();
  }

  function onWheel(e) {
    e.preventDefault();
    if (hooks.onZoom) hooks.onZoom(e.deltaY < 0 ? 1.1 : 0.9, worldOf(e));
  }

  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (hooks.onKey) hooks.onKey('undo'); return; }
    if (k === ' ') { e.preventDefault(); if (hooks.onKey) hooks.onKey('go'); return; }
    if (k === 'a' || k === 'arrowleft') { if (hooks.onDrive) hooks.onDrive(-1); return; }
    if (k === 'd' || k === 'arrowright') { if (hooks.onDrive) hooks.onDrive(1); return; }
    if (k === 'g') { if (hooks.onKey) hooks.onKey('gravityCycle'); return; }
    if (k === 'b') { if (hooks.onKey) hooks.onKey('bomb'); return; }
    if (k === 'q') { if (hooks.onKey) hooks.onKey('quake'); return; }
    if (k === 's') { if (hooks.onKey) hooks.onKey('slowmo'); return; }
    if (k === 'v') { if (hooks.onKey) hooks.onKey('stress'); return; }
    if (k === 'c') { if (hooks.onKey) hooks.onKey('blueprint'); return; }
    if (k === 'w') { if (hooks.onKey) hooks.onKey('wrecking'); return; }
    if (k === 'r') { ghostAngle += Math.PI / 12; if (hooks.onKey) hooks.onKey('rotate'); return; }
    if (k === 'p' || k === 'escape') { if (hooks.onKey) hooks.onKey('pause'); return; }
    if (k === 'm') { if (hooks.onKey) hooks.onKey('mute'); return; }
    if (k === 'delete' || k === 'backspace') { if (game.cursor && hooks.onDelete) hooks.onDelete(game.cursor.x, game.cursor.y); return; }
    if (k === 'shift') { panSpace = true; return; }
    const num = k === '0' ? 10 : k === '-' ? 11 : k === '=' ? 12 : parseInt(k, 10);
    if (num >= 1 && num <= PART_KEYS.length && hooks.onSelectPart) hooks.onSelectPart(PART_KEYS[num - 1]);
  }

  function onKeyUp(e) {
    const k = e.key.toLowerCase();
    if (k === 'a' || k === 'arrowleft' || k === 'd' || k === 'arrowright') {
      if (hooks.onDrive) hooks.onDrive(0);
    }
    if (k === 'shift') panSpace = false;
  }

  function onContext(e) { e.preventDefault(); }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContext);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return function detach() {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContext);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
