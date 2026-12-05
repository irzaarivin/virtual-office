import test from 'node:test';
import assert from 'node:assert/strict';
import { P } from '../public/js/iso.js';
import { createWorld, blockedAt, createPlayer, stepPlayer, nearbyLot, groundAt, walkTargetFor, createNpcs, stepNpcs, createRng, carX, CARS, LOT_W, Y, hash } from '../public/js/city/world.js';
import { CityGame } from '../public/js/city/game.js';

const offices = (n) => Array.from({ length: n }, (_, i) => ({ id: 'id' + i, name: 'Kantor ' + i, url: `http://s${i}.dev`, key: 'vok_12345678' }));
const run = (game, seconds, t0 = 0) => { for (let i = 0; i < seconds * 60; i++) game.update(1 / 60, t0 + i / 60); };

test('layout: one lot per office plus a vacant lot at the end; doors are centred; the world covers everything', () => {
  const w = createWorld(offices(3));
  assert.deepEqual(w.lots.map((l) => l.kind), ['office', 'office', 'office', 'vacant']);
  assert.deepEqual(w.lots.map((l) => l.x0), [2, 2 + LOT_W, 2 + 2 * LOT_W, 2 + 3 * LOT_W]);
  for (const l of w.lots) { assert.equal(l.door, l.x0 + 2); assert.ok(l.floors >= 3 && l.floors <= 6); assert.ok(l.door < w.bounds.maxX); }
  assert.ok(w.width > w.lots.at(-1).x0 + 4);
  assert.equal(createWorld([]).lots.length, 1, 'no offices: just the vacant lot');
  assert.equal(createWorld(offices(3)).lots[1].hue, w.lots[1].hue, 'a building keeps its look between rebuilds');
  assert.notEqual(hash('a'), hash('b'));
});

test('every door stand is walkable, and obstacles never block a door', () => {
  for (const n of [0, 1, 4, 12]) { const w = createWorld(offices(n)); for (const l of w.lots) { const s = w.doorStand(l); assert.equal(blockedAt(w, s.x, s.y), false, `${n} offices, lot ${l.index}`); } }
});

test('movement: stays on the sidewalk, cannot walk into buildings or the road, slides along obstacles', () => {
  const w = createWorld(offices(2)), p = createPlayer(5, 6.5);
  for (let i = 0; i < 200; i++) stepPlayer(w, p, { x: 0, y: -1 }, 1 / 60); // straight at the buildings
  assert.ok(p.y >= Y.walkMin - 1e-6, `stopped at the building line, y=${p.y}`);
  for (let i = 0; i < 300; i++) stepPlayer(w, p, { x: 0, y: 1 }, 1 / 60);
  assert.ok(p.y <= Y.walkMax + 1e-6, 'stopped at the kerb');
  for (let i = 0; i < 600; i++) stepPlayer(w, p, { x: 1, y: 0 }, 1 / 60); // along the street, past lamps and planters
  assert.ok(p.x > 12 && p.x <= w.bounds.maxX + 1e-6, 'walked down the street');
  const q = createPlayer(2.0, 6.5); for (let i = 0; i < 400; i++) stepPlayer(w, q, { x: -1, y: 0 }, 1 / 60); assert.ok(q.x >= w.bounds.minX - 1e-6);
  const pl = w.obstacles.find((o) => o.kind === 'planter'), r = createPlayer(pl.x - 1.2, pl.y + 0.08);
  for (let i = 0; i < 180; i++) stepPlayer(w, r, { x: 1, y: 0 }, 1 / 60);
  assert.ok(r.x > pl.x + 0.4, 'slides around the planter instead of sticking to it');
  const head = createPlayer(pl.x - 1.2, pl.y); for (let i = 0; i < 180; i++) stepPlayer(w, head, { x: 1, y: 0 }, 1 / 60);
  assert.ok(head.x > pl.x + 0.4, 'even a perfectly head-on hit gets around');
  for (const o of w.obstacles) { assert.ok(Math.hypot(r.x - o.x, r.y - o.y) >= o.r + 0.24 - 1e-6); assert.ok(Math.hypot(head.x - o.x, head.y - o.y) >= o.r + 0.24 - 1e-6); }
});

test('click to walk: reaches the target, gives up when blocked; diagonal speed is not faster', () => {
  const w = createWorld(offices(3)), p = createPlayer(3, 6.5);
  p.target = { x: 13, y: 6.9 };
  for (let i = 0; i < 600 && p.target; i++) stepPlayer(w, p, { x: 0, y: 0 }, 1 / 60);
  assert.equal(p.target, null); assert.ok(Math.hypot(p.x - 13, p.y - 6.9) < 0.2);
  const b = createPlayer(3, 6.5); b.target = { x: 3, y: 3 }; // inside a building
  for (let i = 0; i < 120; i++) stepPlayer(w, b, { x: 0, y: 0 }, 1 / 60);
  assert.equal(b.target, null, 'a blocked walk is abandoned');
  const s = createPlayer(5, 6.7), d = createPlayer(5, 6.7);
  for (let i = 0; i < 20; i++) { stepPlayer(w, s, { x: 1, y: 0 }, 1 / 60); stepPlayer(w, d, { x: 1, y: 1 }, 1 / 60); }
  assert.ok(Math.hypot(d.x - 5, d.y - 6.7) <= Math.hypot(s.x - 5, s.y - 6.7) + 1e-6, 'normalised diagonal input');
});

test('door zones, screen <-> ground mapping, and clicking a building walks to its door', () => {
  const w = createWorld(offices(3));
  assert.equal(nearbyLot(w, { x: w.lots[1].door + 0.9, y: 6.5 }), w.lots[1]);
  assert.equal(nearbyLot(w, { x: w.lots[1].door + 2.0, y: 6.5 }), null);
  assert.equal(nearbyLot(w, { x: w.lots[1].door, y: 7.35 }), null, 'at the kerb you are not at the door');
  for (const [x, y] of [[0, 0], [5.5, 6.25], [20, 3], [13.7, 7.1]]) { const [sx, sy] = P(x, y, 0), g = groundAt(sx, sy); assert.ok(Math.abs(g.x - x) < 1e-9 && Math.abs(g.y - y) < 1e-9); }
  assert.deepEqual(walkTargetFor(w, { x: w.lots[2].x0 + 1, y: 2 }), w.doorStand(w.lots[2]));
  const t = walkTargetFor(w, { x: 9, y: 20 }); assert.ok(t.y <= Y.walkMax && t.y >= Y.walkMin);
});

test('pedestrians stay on the street and traffic is a pure function of time', () => {
  const w = createWorld(offices(4)), rng = createRng(1), npcs = createNpcs(w, rng, 8);
  for (let i = 0; i < 60 * 60; i++) stepNpcs(w, npcs, 1 / 60, rng);
  for (const n of npcs) assert.ok(n.x >= 1 - 1e-6 && n.x <= w.width - 1 + 1e-6 && n.y >= 6.5 && n.y <= 7.05 /* free of planters and lamps */);
  assert.ok(npcs.some((n) => n.walking), 'somebody is walking');
  const a = createRng(5), b = createRng(5); assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  for (const c of CARS) for (const t of [0, 3.3, 11, 40, 123]) { const x = carX(w, c, t); assert.ok(x >= -6.001 && x <= w.width + 6.001); assert.equal(carX(w, c, t), carX(w, c, t)); }
});

test('game: walk the street with the keys, the door opens only for an ONLINE office, E enters after the walk-in', () => {
  const entered = [], nears = [];
  const g = new CityGame({ offices: offices(3), startAt: 'id0', onNear: (l) => nears.push(l?.id ?? null), onEnter: (o) => entered.push(o.id) });
  g.setStatus('id0', 'online'); g.setStatus('id1', 'unreachable'); g.setStatus('id2', 'bad_key');
  run(g, 0.5); assert.equal(g.near?.id, 'id0');
  assert.ok(g.states.get('id0').open > 0.8, 'online door slides open when you stand in front of it');
  g.key('right', true); run(g, 1.6); g.key('right', false);
  assert.equal(g.near?.id, 'id1'); run(g, 0.5);
  assert.ok(g.states.get('id1').open < 0.01, 'a closed (unreachable) office never opens its door');
  g.interact(); run(g, 4);
  assert.deepEqual(entered, ['id1'], 'you can still go in: the guard explains the problem');
  assert.ok(g.fade > 0.9 && g.player.alpha === 0, 'faded out through the door');
  assert.ok(nears.includes('id0') && nears.includes('id1'));
});

test('game: full enter sequence for an online office, and the keys are ignored while walking in', () => {
  const entered = [], g = new CityGame({ offices: offices(2), startAt: 'id1', onEnter: (o) => entered.push(o.id) });
  g.setStatus('id1', 'online'); run(g, 0.2);
  g.goToLot(g.world.lots[0]); run(g, 2.5); assert.equal(g.near?.id, 'id0');
  g.enter(g.near); g.key('left', true); run(g, 0.05);
  const x = g.player.x; run(g, 0.2); assert.ok(Math.abs(g.player.x - x) < 1.5, 'input is ignored during the sequence');
  run(g, 3); assert.deepEqual(entered, ['id0']); run(g, 2); assert.deepEqual(entered, ['id0'], 'onEnter fires exactly once');
});

test('game: coming back (Back button) after entering restores a visible player and a clear screen', () => {
  const g = new CityGame({ offices: offices(2), startAt: 'id0', onEnter() {} }); g.setStatus('id0', 'online'); run(g, 0.3);
  g.interact(); run(g, 4);
  assert.ok(g.fade > 0.9 && g.player.alpha === 0 && g.entering);
  g.cancelEnter();
  assert.equal(g.entering, null); assert.equal(g.fade, 0); assert.equal(g.player.alpha, 1);
  assert.equal(g.near?.id, 'id0'); g.key('right', true); run(g, 0.5); assert.ok(g.player.moving || g.player.x > 4, 'controls work again');
  g.cancelEnter(); // harmless when nothing is happening
});

test('game: the vacant lot opens the builder; a new office is constructed over ~2.4 s; deleting shifts the street', () => {
  let builds = 0;
  const g = new CityGame({ offices: offices(1), onBuild: () => builds++ });
  assert.equal(g.near?.kind ?? 'vacant', 'vacant'); run(g, 0.2);
  assert.equal(g.near.kind, 'vacant'); g.interact(); assert.equal(builds, 1); assert.equal(g.entering, null, 'no walk-in for a vacant lot');
  const list = [...offices(1), { id: 'neu', name: 'Baru', url: 'http://n.dev', key: 'vok_12345678' }];
  g.setOffices(list, { justAdded: 'neu' });
  assert.equal(g.states.get('neu').build, 0); run(g, 1.2); const mid = g.states.get('neu').build; assert.ok(mid > 0.3 && mid < 0.8);
  run(g, 1.5); assert.equal(g.states.get('neu').build, 1);
  assert.equal(g.states.get('id0').build, 1, 'existing offices are never re-built');
  g.setOffices(offices(1)); assert.equal(g.states.has('neu'), false); assert.equal(g.world.lots.length, 2);
});

test('game: day/night fades smoothly, avatar cycles, pointer clicks map onto the ground', () => {
  const g = new CityGame({ offices: offices(2), night: false }); g.setViewport(900, 600, 1);
  g.setNight(true); run(g, 0.5); assert.ok(g.k > 0.1 && g.k < 0.5); run(g, 2.5); assert.equal(g.k, 1);
  assert.equal(g.cycleLook(), 1);
  const v = g.view(), [px, py] = P(g.player.x, g.player.y);
  g.pointer(px * v.z + v.ox + 64 * v.z, py * v.z + v.oy); // a bit to the right of the player on screen
  assert.ok(g.player.target && g.player.target.x > g.player.x - 0.01 !== undefined);
  g.player.target = null; g.pointer(v.ox + (g.world.lots[0].door - 5) * 32 * v.z, v.oy + (g.world.lots[0].door + 5) * 16 * v.z - 60 * v.z);
  assert.ok(g.player.target, 'clicking above the street sets a walking target');
});

// ---- drawing ---------------------------------------------------------------------------------------------------
const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop });
const stub = () => new Proxy({ canvas: { width: 900, height: 600 }, measureText: () => ({ width: 40 }) }, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });

test('renders every state, day and night, doors, construction, 0 to 12 offices, without throwing, and fast enough', () => {
  const states = ['online', 'checking', 'bad_key', 'origin', 'locked', 'unreachable'];
  for (const n of [0, 1, 3, 12]) for (const night of [false, true]) for (const calm of [false, true]) {
    const g = new CityGame({ offices: offices(n), night, calm, startAt: n ? 'id0' : null }); g.setViewport(1000, 640, 2);
    const ctx = stub();
    for (let f = 0; f < 6; f++) {
      g.world.lots.forEach((l, i) => l.kind === 'office' && g.setStatus(l.id, states[(i + f) % states.length]));
      if (n) { g.states.get('id0').build = f / 5; g.states.get('id0').scan = 0.5; }
      g.key(f % 2 ? 'right' : 'left', true); g.update(0.1, f); g.render(ctx, f * 0.7); g.key('right', false); g.key('left', false);
    }
  }
  const g = new CityGame({ offices: offices(12), night: true }), ctx = stub(); g.setViewport(1200, 700, 1);
  g.states.forEach((s) => { s.state = 'online'; });
  const t0 = Date.now(); for (let i = 0; i < 120; i++) { g.update(1 / 60, i / 60); g.render(ctx, i / 60); } assert.ok(Date.now() - t0 < 4000, 'drawing logic is not pathological');
});
