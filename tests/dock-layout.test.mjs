import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOCK_EDGE_ZONE,
  DOCK_LAYOUT_KEY,
  clampDockCenter,
  dockEdge,
  dockSpot,
  parseDockLayout,
  readDockLayout,
  viewportOrientation,
  withDockSpot,
  writeDockLayout,
} from '../web/dock-layout.js';
import { installMobileUI } from '../web/mobile-ui.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    has: (k) => map.has(k),
  };
}

test('viewportOrientation distinguishes landscape from portrait', () => {
  assert.equal(viewportOrientation(844, 390), 'landscape');
  assert.equal(viewportOrientation(390, 844), 'portrait');
  assert.equal(viewportOrientation(500, 500), 'portrait');
});

test('parseDockLayout keeps only valid docks and clamps fractions', () => {
  assert.deepEqual(parseDockLayout(''), {});
  assert.deepEqual(parseDockLayout('not json'), {});
  assert.deepEqual(parseDockLayout('[1,2]'), {});
  assert.deepEqual(
    parseDockLayout(JSON.stringify({
      landscape: { mouse: { x: 1.4, y: -0.2 }, keyboard: { x: 0.5 }, extra: { x: 0.1, y: 0.1 } },
      portrait: 'bad',
      diagonal: { mouse: { x: 0.1, y: 0.1 } },
    })),
    { landscape: { mouse: { x: 1, y: 0 } } },
  );
});

test('readDockLayout and writeDockLayout round-trip through storage', () => {
  const storage = memoryStorage();
  assert.deepEqual(readDockLayout(storage), {});
  const layout = withDockSpot({}, 'landscape', 'keyboard', { x: 0.25, y: 0.75 });
  writeDockLayout(storage, layout);
  assert.deepEqual(readDockLayout(storage), { landscape: { keyboard: { x: 0.25, y: 0.75 } } });
  writeDockLayout(storage, {});
  assert.equal(storage.has(DOCK_LAYOUT_KEY), false);
  assert.deepEqual(readDockLayout(null), {});
  assert.deepEqual(readDockLayout({ getItem() { throw new Error('blocked'); } }), {});
  assert.doesNotThrow(() => writeDockLayout({ setItem() { throw new Error('quota'); } }, layout));
});

test('withDockSpot sets, rounds, and removes spots per orientation', () => {
  let layout = withDockSpot({}, 'landscape', 'mouse', { x: 0.123456, y: 0.987654 });
  assert.deepEqual(layout, { landscape: { mouse: { x: 0.1235, y: 0.9877 } } });
  layout = withDockSpot(layout, 'portrait', 'keyboard', { x: 0.5, y: 0.5 });
  assert.deepEqual(dockSpot(layout, 'portrait', 'keyboard'), { x: 0.5, y: 0.5 });
  assert.equal(dockSpot(layout, 'portrait', 'mouse'), null);
  layout = withDockSpot(layout, 'landscape', 'mouse', null);
  assert.deepEqual(layout, { portrait: { keyboard: { x: 0.5, y: 0.5 } } });
});

test('dockEdge only reports edges inside the edge zone', () => {
  assert.equal(dockEdge(0), 'left');
  assert.equal(dockEdge(DOCK_EDGE_ZONE), 'left');
  assert.equal(dockEdge(0.5), null);
  assert.equal(dockEdge(1 - DOCK_EDGE_ZONE), 'right');
  assert.equal(dockEdge(1), 'right');
  assert.equal(dockEdge(Number.NaN), null);
});

test('clampDockCenter keeps the whole dock inside the viewport', () => {
  assert.deepEqual(clampDockCenter(-50, 9999, 100, 80, 844, 390), { x: 50, y: 350 });
  assert.deepEqual(clampDockCenter(400, 200, 100, 80, 844, 390), { x: 400, y: 200 });
  assert.deepEqual(clampDockCenter(10, 10, 1000, 1000, 300, 200), { x: 150, y: 100 });
});

function fakeNode(rect = { left: 0, top: 0, width: 0, height: 0 }) {
  const listeners = new Map();
  const classes = new Set();
  const props = new Map();
  const captured = new Set();
  return {
    hidden: true,
    rect,
    offsetHeight: rect.height,
    classes,
    props,
    style: {
      transform: '',
      transition: '',
      setProperty: (k, v) => props.set(k, v),
      removeProperty: (k) => props.delete(k),
    },
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    getBoundingClientRect() {
      return this.rect;
    },
    setAttribute() {},
    querySelectorAll: () => [],
    setPointerCapture: (id) => captured.add(id),
    releasePointerCapture: (id) => captured.delete(id),
    hasPointerCapture: (id) => captured.has(id),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, props = {}) {
      const event = { preventDefault() {}, stopPropagation() {}, ...props };
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };
}

function setupMobileUI({ width = 844, height = 390, stored } = {}) {
  const storage = memoryStorage(stored ? { [DOCK_LAYOUT_KEY]: JSON.stringify(stored) } : {});
  const mouseDock = fakeNode({ left: 322, top: 290, width: 200, height: 100 });
  const dockKeyboard = fakeNode({ left: 500, top: 330, width: 46, height: 46 });
  const grip = fakeNode();
  const noop = fakeNode();
  const byId = {
    mouseDock,
    dockKeyboard,
    mouseDockGrip: grip,
    mouseButton: noop,
    keyBar: fakeNode(),
    softKeyboard: fakeNode(),
  };
  globalThis.window = { innerWidth: width, innerHeight: height, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { getElementById: (id) => byId[id] ?? null };
  globalThis.localStorage = storage;
  let keyboardToggles = 0;
  const ui = installMobileUI({
    touchViewer: true,
    zoom: {},
    input: {
      showCursor() {},
      syncCursor() {},
      isSoftKeyboardOpen: () => false,
      openSoftKeyboard: () => { keyboardToggles += 1; },
      closeSoftKeyboard() {},
    },
    getHost: () => null,
    getPrefs: () => ({ touch: 'trackpad' }),
    save() {},
    closePanel() {},
  });
  ui.refreshTouchMode();
  return { ui, storage, mouseDock, dockKeyboard, grip, keyboardToggles: () => keyboardToggles };
}

test('dragging the mouse dock grip moves the dock and saves its spot for the orientation', () => {
  const { storage, mouseDock, grip } = setupMobileUI();
  assert.equal(mouseDock.classes.has('dock-placed'), false);

  grip.dispatch('pointerdown', { pointerId: 3, clientX: 422, clientY: 280 });
  grip.dispatch('pointermove', { pointerId: 3, clientX: 425, clientY: 281 });
  assert.equal(mouseDock.classes.has('dock-moving'), false, 'small jitter must not start a move');
  mouseDock.rect = { left: 0, top: 0, width: 200, height: 86 };
  mouseDock.offsetHeight = 86;
  grip.dispatch('pointermove', { pointerId: 3, clientX: 322, clientY: 180 });
  assert.equal(mouseDock.classes.has('dock-moving'), true);
  assert.equal(mouseDock.classes.has('dock-placed'), true);
  assert.equal(mouseDock.classes.has('dock-vertical'), false);
  assert.equal(mouseDock.props.get('--dock-left'), '322.0px');
  assert.equal(mouseDock.props.get('--dock-top'), '197.0px');
  grip.dispatch('pointerup', { pointerId: 3 });

  assert.equal(mouseDock.classes.has('dock-moving'), false);
  const saved = JSON.parse(storage.getItem(DOCK_LAYOUT_KEY));
  assert.deepEqual(Object.keys(saved), ['landscape']);
  assert.equal(saved.landscape.mouse.x, Math.round((322 / 844) * 1e4) / 1e4);
  assert.equal(saved.landscape.mouse.y, Math.round((240 / 390) * 1e4) / 1e4);
});

test('dropping the mouse dock near a side edge switches to the vertical layout flush with that edge', () => {
  const { storage, mouseDock, grip } = setupMobileUI();
  grip.dispatch('pointerdown', { pointerId: 1, clientX: 422, clientY: 280 });
  mouseDock.rect = { left: 0, top: 0, width: 78, height: 200 };
  mouseDock.offsetHeight = 200;
  grip.dispatch('pointermove', { pointerId: 1, clientX: 830, clientY: 200 });
  assert.equal(mouseDock.classes.has('dock-vertical'), true);
  assert.equal(mouseDock.classes.has('dock-edge-right'), true);
  assert.equal(mouseDock.props.get('--dock-left'), '805.0px');
  grip.dispatch('pointerup', { pointerId: 1 });
  const saved = JSON.parse(storage.getItem(DOCK_LAYOUT_KEY));
  assert.equal(saved.landscape.mouse.x, 1);
});

test('saved dock spots are restored on the next load and kept inside a smaller viewport', () => {
  const stored = { landscape: { mouse: { x: 0, y: 0.5 }, keyboard: { x: 0.95, y: 0.1 } } };
  const { mouseDock, dockKeyboard } = setupMobileUI({ width: 700, height: 300, stored });
  assert.equal(mouseDock.classes.has('dock-edge-left'), true);
  assert.equal(mouseDock.props.get('--dock-left'), '100.0px');
  assert.equal(dockKeyboard.classes.has('dock-placed'), true);
  assert.equal(dockKeyboard.props.get('--dock-left'), '665.0px');
  assert.equal(dockKeyboard.props.get('--dock-top'), '7.0px');
});

test('portrait and landscape keep separate dock spots', () => {
  const stored = { landscape: { mouse: { x: 0.5, y: 0.5 } } };
  const { mouseDock } = setupMobileUI({ width: 390, height: 844, stored });
  assert.equal(mouseDock.classes.has('dock-placed'), false);
  assert.equal(mouseDock.props.has('--dock-left'), false);
});

test('double-tapping the grip resets every saved dock spot', () => {
  const stored = { landscape: { mouse: { x: 0.3, y: 0.3 }, keyboard: { x: 0.8, y: 0.8 } } };
  const { storage, mouseDock, dockKeyboard, grip } = setupMobileUI({ stored });
  assert.equal(mouseDock.classes.has('dock-placed'), true);
  grip.dispatch('pointerdown', { pointerId: 1, clientX: 10, clientY: 10 });
  grip.dispatch('pointerup', { pointerId: 1 });
  assert.equal(storage.has(DOCK_LAYOUT_KEY), true, 'a single tap must not reset');
  grip.dispatch('pointerdown', { pointerId: 2, clientX: 10, clientY: 10 });
  grip.dispatch('pointerup', { pointerId: 2 });
  assert.equal(storage.has(DOCK_LAYOUT_KEY), false);
  assert.equal(mouseDock.classes.has('dock-placed'), false);
  assert.equal(dockKeyboard.classes.has('dock-placed'), false);
  assert.equal(mouseDock.props.has('--dock-left'), false);
});

test('dragging the keyboard button moves it without opening the keyboard, while a tap still opens it', async () => {
  const { storage, dockKeyboard, keyboardToggles } = setupMobileUI();
  const click = () => dockKeyboard.onclick({ stopPropagation() {} });

  dockKeyboard.dispatch('pointerdown', { pointerId: 4, clientX: 523, clientY: 353 });
  dockKeyboard.dispatch('pointerup', { pointerId: 4 });
  click();
  assert.equal(keyboardToggles(), 1);

  dockKeyboard.dispatch('pointerdown', { pointerId: 5, clientX: 523, clientY: 353 });
  dockKeyboard.dispatch('pointermove', { pointerId: 5, clientX: 60, clientY: 40 });
  assert.equal(dockKeyboard.classes.has('dock-placed'), true);
  dockKeyboard.dispatch('pointerup', { pointerId: 5 });
  click();
  assert.equal(keyboardToggles(), 1, 'the click that ends a drag must not open the keyboard');
  const saved = JSON.parse(storage.getItem(DOCK_LAYOUT_KEY));
  assert.ok(saved.landscape.keyboard.x < 0.1);

  await new Promise((resolve) => setTimeout(resolve, 0));
  click();
  assert.equal(keyboardToggles(), 2);
});
