/**
 * The office district: one long street. Every saved office is a building on the north side, followed by a vacant lot
 * ("build a new office"). This module is pure logic (layout, collision, movement, NPCs): no DOM, no canvas.
 * Units are tiles; x runs along the street, y runs from the buildings (0) towards the road.
 */
export const LOT_W = 5, BLD_W = 4, MARGIN = 3;
export const Y = { facade: 5, walkMin: 5.75, walkMax: 7.4, curb: 8, road0: 8.4, road1: 12, park1: 14.5 };
const R = 0.24, SPEED = 3.6; // player radius (tiles) and speed (tiles/s)

export const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export function createRng(seed) { // mulberry32: small, seedable, good enough for ambience
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function makeLot(kind, index, office) {
  const x0 = 2 + index * LOT_W, h = hash(office?.id ?? 'vacant');
  return { kind, index, id: office?.id ?? 'vacant', office, x0, door: x0 + BLD_W / 2, floors: 3 + (h % 4), hue: h % 360, roof: (h >> 8) % 5, hash: h };
}

export function createWorld(offices) {
  const lots = [...offices.map((o, i) => makeLot('office', i, o)), makeLot('vacant', offices.length, null)];
  const width = lots.at(-1).x0 + BLD_W + MARGIN + 1;
  const obstacles = [{ kind: 'lamp', x: 1.0, y: 7.9, r: 0.22 }];
  for (const lot of lots) {
    obstacles.push({ kind: 'lamp', x: lot.x0 + BLD_W + 0.5, y: 7.9, r: 0.22 }); // on the kerb: never in the walking lane
    obstacles.push({ kind: 'planter', x: lot.door - 1.55, y: 5.95, r: 0.32 }, { kind: 'planter', x: lot.door + 1.55, y: 5.95, r: 0.32 });
  }
  return {
    lots, width, obstacles,
    bounds: { minX: 0.8, maxX: width - 0.8, minY: Y.walkMin, maxY: Y.walkMax },
    lotById: (id) => lots.find((l) => l.id === id) ?? null,
    /** Where to stand to use a lot's door (always walkable). */
    doorStand: (lot) => ({ x: lot.door, y: 6.55 }),
  };
}

export function blockedAt(world, x, y) {
  const b = world.bounds;
  if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return true;
  for (const o of world.obstacles) { const dx = x - o.x, dy = y - o.y, rr = o.r + R; if (dx * dx + dy * dy < rr * rr) return true; }
  return false;
}

/** Push a wanted position out of every obstacle (so you slide AROUND lamps and planters), then keep it inside the bounds. null = squeezed. */
function resolve(world, x, y) {
  const b = world.bounds;
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const o of world.obstacles) {
      let dx = x - o.x, dy = y - o.y;
      const rr = o.r + R;
      if (dx * dx + dy * dy >= rr * rr) continue;
      if (Math.abs(dy) < 0.03) dy = 0.03; // a head-on hit slides towards the street instead of sticking
      const d = Math.hypot(dx, dy);
      x = o.x + (dx / d) * (rr + 1e-4); y = o.y + (dy / d) * (rr + 1e-4); pushed = true; // tiny margin: rounding must not leave us 'inside'
    }
    x = Math.min(b.maxX, Math.max(b.minX, x)); y = Math.min(b.maxY, Math.max(b.minY, y));
    if (!pushed) break;
  }
  return blockedAt(world, x, y) ? null : { x, y };
}

export function createPlayer(x, y) { return { x, y, fx: 1, front: 1, moving: false, target: null, stuck: 0 }; }

/** input = { x, y } along the world axes (-1..1). With no input the player heads for p.target (click / tap to walk). Slides along obstacles. */
export function stepPlayer(world, p, input, dt) {
  let ix = input.x, iy = input.y;
  if (!ix && !iy && p.target) {
    const dx = p.target.x - p.x, dy = p.target.y - p.y, d = Math.hypot(dx, dy);
    if (d < 0.12) p.target = null; else { ix = dx / d; iy = dy / d; }
  }
  p.moving = false;
  const len = Math.hypot(ix, iy);
  if (!len) { p.stuck = 0; return; }
  ix /= len; iy /= len;
  const step = SPEED * dt, from = { x: p.x, y: p.y };
  const to = resolve(world, p.x + ix * step, p.y + iy * step) ?? { x: p.x, y: p.y };
  p.x = to.x; p.y = to.y;
  const moved = Math.hypot(p.x - from.x, p.y - from.y);
  p.moving = moved > step * 0.2;
  p.fx = Math.sign(ix - iy) || p.fx; p.front = ix + iy > 0 ? 1 : 0;
  if (p.target) { p.stuck = moved < step * 0.2 ? p.stuck + dt : 0; if (p.stuck > 0.35) { p.target = null; p.stuck = 0; } } // gave up: blocked
}

/** The lot whose door the player is standing in front of, or null. */
export function nearbyLot(world, p) {
  if (p.y > 7.25) return null;
  return world.lots.find((l) => Math.abs(p.x - l.door) < 1.3) ?? null;
}

/** Screen -> ground. (wx, wy) are world pixels (iso projection with z = 0). */
export function groundAt(wx, wy) { return { x: (wx / 32 + wy / 16) / 2, y: (wy / 16 - wx / 32) / 2 }; }

/** A click on the ground (tile coords) -> where to walk. Clicking a building walks to its door. */
export function walkTargetFor(world, g) {
  if (g.y < Y.facade + 0.4) { // on or behind a building
    const lot = world.lots.find((l) => g.x >= l.x0 - 0.4 && g.x <= l.x0 + BLD_W + 0.4);
    if (lot) return world.doorStand(lot);
  }
  return { x: Math.min(world.bounds.maxX, Math.max(world.bounds.minX, g.x)), y: Math.min(world.bounds.maxY, Math.max(world.bounds.minY, g.y)) };
}

// ----------------------------------------------------------------------------------------------- pedestrians & traffic
export function createNpcs(world, rng, count = 5) {
  return Array.from({ length: count }, () => ({ x: 1 + rng() * (world.width - 2), y: 6.6 + rng() * 0.4, dir: rng() < 0.5 ? 1 : -1, speed: 0.8 + rng() * 0.8, pause: rng() * 2, look: Math.floor(rng() * 6), walking: true }));
}
export function stepNpcs(world, npcs, dt, rng) {
  for (const n of npcs) {
    if (n.pause > 0) { n.pause -= dt; n.walking = false; continue; }
    n.walking = true; n.x += n.dir * n.speed * dt;
    if (n.x < 1 || n.x > world.width - 1) { n.dir *= -1; n.x = Math.min(world.width - 1, Math.max(1, n.x)); n.pause = 0.5 + rng() * 2; }
    else if (rng() < dt * 0.12) n.pause = 1 + rng() * 2.5; // stops to look around now and then
  }
}
/** Cars loop along the road; position is a pure function of time so it needs no state. */
export const CARS = [
  { y: 9.1, dir: 1, speed: 3.8, phase: 0, hue: 8 }, { y: 9.1, dir: 1, speed: 3.8, phase: 17, hue: 48 },
  { y: 11.0, dir: -1, speed: 3.1, phase: 6, hue: 210 }, { y: 11.0, dir: -1, speed: 3.1, phase: 21, hue: 150 },
];
export function carX(world, car, t) {
  const span = world.width + 12, travel = ((t + car.phase) * car.speed) % span;
  return car.dir > 0 ? -6 + travel : world.width + 6 - travel;
}
