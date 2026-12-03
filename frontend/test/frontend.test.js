import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, STATUSES, BOUNDS } from '../public/js/config.js';
import { Gfx } from '../public/js/iso.js';
import { createOffice } from '../public/js/office-map.js';
import { findPath } from '../public/js/navigation.js';
import { AgentStore } from '../public/js/agent-store.js';
import { createCharacter, updateCharacter } from '../public/js/behavior.js';
import { Camera } from '../public/js/camera.js';
import { buildFurniture } from '../public/js/render/furniture.js';
import { renderFrame, hitTest } from '../public/js/render/scene.js';

function world() {
  const office = createOffice(), store = new AgentStore(), chars = [];
  store.subscribe((ev) => { // same wiring as main.js
    if (ev.type === 'added') { const e = store.get(ev.id); chars.push(createCharacter(e, office.desks[e.desk], LOOKS[e.desk])); }
  });
  return { office, store, chars, env: { office, store, chars } };
}
const hire = (w, desk, status = 'idle') => w.store.add({ id: 'e' + desk, name: 'Karyawan ' + desk, desk, status, task: '—', connected: status !== 'offline', last: { t: Date.now(), msg: status } });
const set = (w, id, status) => w.store.apply({ id, status, task: 't', message: status });
const run = (w, seconds, check) => { for (let i = 0; i < seconds * 30; i++) w.chars.forEach((c) => { updateCharacter(c, 1 / 30, w.env); check?.(c); }); };
const tile = (c) => [Math.floor(c.x), Math.floor(c.y)];
const atSeat = (c) => tile(c)[0] === c.desk.seat[0] && tile(c)[1] === c.desk.seat[1];

test('the door, every seat and every leisure spot are mutually reachable', () => {
  const { office } = world(), targets = [office.door, ...office.desks.map((d) => d.seat), ...office.spots.map((s) => [s.x, s.y])];
  for (const a of targets) for (const b of targets) assert.ok(findPath(office, a[0], a[1], b[0], b[1]), `no path ${a} -> ${b}`);
});

test('nobody is in the office until hired; a hire walks in through the door and sits at the desk', () => {
  const w = world();
  assert.equal(w.chars.length, 0);
  hire(w, 2);
  const c = w.chars[0];
  assert.equal(c.hidden, true);
  run(w, 0.1);
  assert.equal(c.hidden, false); assert.deepEqual(tile(c), w.office.door);
  run(w, 15);
  assert.ok(atSeat(c)); assert.equal(c.pose, 'sit');
});

test('after a task the employee WAITS at the desk (celebrates once, then sits) until the user acts', () => {
  const w = world(); hire(w, 0); run(w, 10);
  const c = w.chars[0];
  set(w, c.id, 'working'); run(w, 3); assert.ok(atSeat(c));
  set(w, c.id, 'completed'); run(w, 0.3);
  assert.ok(c.cel > 0); assert.equal(c.pose, 'stand', 'celebrating');
  run(w, 4); assert.equal(c.pose, 'sit', 'back to the desk, waiting');
  run(w, 120); assert.ok(atSeat(c), 'never wanders off while waiting for the next instruction');
  set(w, c.id, 'error'); run(w, 60); assert.ok(atSeat(c) && c.pose === 'sit', 'error also stays at the desk');
});

test('idle for a long time: strolls around; a new prompt sends them straight back to the desk', () => {
  const w = world(); hire(w, 1); run(w, 10);
  const c = w.chars[0];
  run(w, 70); assert.ok(!atSeat(c), 'idle employee eventually visits the lounge');
  set(w, c.id, 'working'); run(w, 25); assert.ok(atSeat(c)); assert.equal(c.pose, 'sit');
});

test('leave: walks out and disappears; recall: walks back in; remove: character can be dropped', () => {
  const w = world(); hire(w, 3); run(w, 12);
  const c = w.chars[0];
  set(w, c.id, 'offline'); run(w, 25);
  assert.equal(c.hidden, true);
  set(w, c.id, 'idle'); run(w, 0.2); assert.equal(c.hidden, false);
  run(w, 15); assert.ok(atSeat(c));
  w.store.remove(c.id); run(w, 25);
  assert.ok(c.hidden && !w.store.get(c.id), 'main.js splices exactly these');
});

test('characters never enter solid tiles while employees come, go and change status', () => {
  const w = world();
  for (let d = 0; d < 6; d++) hire(w, d);
  for (let round = 0; round < 14; round++) {
    w.chars.forEach((c, i) => set(w, c.id, STATUSES[(round + i * 2) % STATUSES.length]));
    run(w, 5, (c) => { if (!c.hidden) assert.equal(w.office.isSolid(...tile(c)), false, `${c.id} in solid tile at ${c.x.toFixed(2)},${c.y.toFixed(2)}`); });
  }
});

test('store: replaceAll diffs, transcript only appends once loaded', () => {
  const store = new AgentStore(), seen = [];
  store.subscribe((e) => seen.push(e.type + ':' + e.id));
  store.replaceAll([{ id: 'a', status: 'idle' }, { id: 'b', status: 'idle' }]);
  store.replaceAll([{ id: 'b', status: 'working' }, { id: 'c', status: 'idle' }]);
  assert.deepEqual(store.list().map((e) => e.id).sort(), ['b', 'c']);
  assert.ok(seen.includes('removed:a') && seen.includes('added:c'));
  store.appendTranscript('b', { role: 'user', text: 'x' }); assert.equal(store.get('b').transcript, null);
  store.setTranscript('b', []); store.appendTranscript('b', { role: 'user', text: 'x' }); assert.equal(store.get('b').transcript.length, 1);
  store.apply({ id: 'b', status: 'nonsense' }); assert.equal(store.get('b').status, 'working');
});

function stubContext() { // swallows every draw call: enough to catch ReferenceErrors/typos in draw code
  const base = { canvas: { width: 800, height: 600 }, measureText: () => ({ width: 40 }) };
  return new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}

test('renders every status (with captions) without throwing; hidden characters are not drawn or hit', () => {
  const w = world(), g = new Gfx(stubContext()), camera = new Camera(BOUNDS);
  camera.resize(800, 600);
  for (let d = 0; d < 6; d++) hire(w, d);
  const furniture = buildFurniture(w.office, (i) => w.store.list().find((e) => e.desk === i)?.status ?? 'offline');
  for (const status of STATUSES) {
    w.chars.forEach((c) => set(w, c.id, status));
    for (let f = 0; f < 60; f++) {
      w.chars.forEach((c) => updateCharacter(c, 1 / 30, w.env));
      renderFrame({ g, camera, dpr: 1, furniture, chars: w.chars, statusOf: (id) => w.store.get(id).status, captionOf: () => 'Menjalankan: npm test', selectedId: 'e0', t: f / 30 });
    }
  }
  run(w, 30); // last status was 'offline': give everyone time to walk out
  const c = w.chars[2];
  assert.equal(c.hidden, true, 'everyone ended offline and left');
  assert.equal(hitTest(camera, w.chars, (c.x - c.y) * 32 * camera.z + camera.x, ((c.x + c.y) * 16 - 20) * camera.z + camera.y), null);
  set(w, c.id, 'idle'); run(w, 15);
  const sx = (c.x - c.y) * 32 * camera.z + camera.x, sy = ((c.x + c.y) * 16 - 20) * camera.z + camera.y;
  assert.equal(hitTest(camera, w.chars, sx, sy)?.id, c.id);
});

test('camera: fits office, zooms around the cursor, and cannot lose the office', () => {
  const cam = new Camera(BOUNDS); cam.resize(1000, 700);
  const fit = cam.z, [wx, wy] = cam.toWorld(300, 200);
  cam.zoomAt(2, 300, 200);
  const [wx2, wy2] = cam.toWorld(300, 200);
  assert.ok(Math.abs(wx - wx2) < 1e-6 && Math.abs(wy - wy2) < 1e-6 && cam.z > fit);
  cam.moveTo(1e6, 1e6);
  const [cx, cy] = cam.toWorld(500, 350);
  assert.ok(cx <= BOUNDS.x1 + 1 && cy <= BOUNDS.y1 + 1);
  cam.fit(); assert.equal(cam.z, fit);
});
