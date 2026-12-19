export const DOCK_LAYOUT_KEY = 'tailremote.dockLayout';
export const DOCK_MOVE_THRESHOLD = 8;
export const DOCK_EDGE_ZONE = 0.18;

const DOCKS = new Set(['mouse', 'keyboard']);
const ORIENTATIONS = new Set(['portrait', 'landscape']);

export function viewportOrientation(width, height) {
  return width > height ? 'landscape' : 'portrait';
}

function validSpot(spot) {
  return Boolean(spot) && Number.isFinite(spot.x) && Number.isFinite(spot.y);
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

export function parseDockLayout(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw || '{}');
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const layout = {};
  for (const orientation of ORIENTATIONS) {
    const docks = parsed[orientation];
    if (!docks || typeof docks !== 'object') continue;
    for (const dock of DOCKS) {
      const spot = docks[dock];
      if (!validSpot(spot)) continue;
      layout[orientation] ??= {};
      layout[orientation][dock] = { x: clamp01(spot.x), y: clamp01(spot.y) };
    }
  }
  return layout;
}

export function readDockLayout(storage) {
  try {
    return parseDockLayout(storage?.getItem(DOCK_LAYOUT_KEY));
  } catch {
    return {};
  }
}

export function writeDockLayout(storage, layout) {
  try {
    if (layout && Object.keys(layout).length) storage?.setItem(DOCK_LAYOUT_KEY, JSON.stringify(layout));
    else storage?.removeItem(DOCK_LAYOUT_KEY);
  } catch {}
}

export function dockSpot(layout, orientation, dock) {
  const spot = layout?.[orientation]?.[dock];
  return validSpot(spot) ? { x: clamp01(spot.x), y: clamp01(spot.y) } : null;
}

export function withDockSpot(layout, orientation, dock, spot) {
  const next = { ...layout };
  const docks = { ...(next[orientation] || {}) };
  if (validSpot(spot)) {
    docks[dock] = { x: Math.round(clamp01(spot.x) * 1e4) / 1e4, y: Math.round(clamp01(spot.y) * 1e4) / 1e4 };
  } else {
    delete docks[dock];
  }
  if (Object.keys(docks).length) next[orientation] = docks;
  else delete next[orientation];
  return next;
}

export function dockEdge(x) {
  if (!Number.isFinite(x)) return null;
  if (x <= DOCK_EDGE_ZONE) return 'left';
  if (x >= 1 - DOCK_EDGE_ZONE) return 'right';
  return null;
}

export function clampDockCenter(cx, cy, width, height, viewWidth, viewHeight) {
  const halfW = Math.min(width, viewWidth) / 2;
  const halfH = Math.min(height, viewHeight) / 2;
  return {
    x: Math.min(viewWidth - halfW, Math.max(halfW, cx)),
    y: Math.min(viewHeight - halfH, Math.max(halfH, cy)),
  };
}
