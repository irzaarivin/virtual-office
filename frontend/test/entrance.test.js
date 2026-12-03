import test from 'node:test';
import assert from 'node:assert/strict';
import { Gfx } from '../public/js/iso.js';
import { Guard, LINES, greeting, mmss } from '../public/js/guard.js';
import { drawEntrance, drawSky, guardAnchor, guardPos, GUARD_HOME } from '../public/js/render/entrance.js';

// Canvas stand-in: every call is a no-op, and calls return a no-op object (so gradients/measureText work).
const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop });
function stubContext() {
  const base = { canvas: { width: 900, height: 600 }, measureText: () => ({ width: 40 }) };
  return new Proxy(base, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
}

test('guard speaks with a typewriter, can be interrupted, and countdown text is instant', () => {
  const g = new Guard();
  g.say('Halo dunia');
  assert.equal(g.text, '');
  g.update(0.1); assert.ok(g.text.length > 0 && g.text.length < 10);
  g.update(1); assert.equal(g.text, 'Halo dunia');
  g.say('Baru'); assert.equal(g.text, '');
  g.set(LINES.locked(272)); assert.equal(g.text, 'Terlalu banyak percobaan. Silakan tunggu 4:32.');
  g.setMode('denied', 5); assert.equal(g.since, 5);
  g.setMode('denied', 9); assert.equal(g.since, 5, 'same mode keeps its start time');
});

test('greeting follows the clock; mm:ss pads seconds', () => {
  assert.deepEqual([3, 4, 10, 11, 14, 15, 17, 18, 23].map(greeting), ['Selamat malam', 'Selamat pagi', 'Selamat pagi', 'Selamat siang', 'Selamat siang', 'Selamat sore', 'Selamat sore', 'Selamat malam', 'Selamat malam']);
  assert.equal(mmss(5), '0:05'); assert.equal(mmss(300), '5:00');
  assert.match(LINES.welcome(20), /ID dan kata sandi/);
});

test('guard steps aside only when access is granted, and his bubble anchor follows him', () => {
  const g = new Guard(); g.setMode('idle', 0);
  assert.equal(guardPos(g, 10).gx, GUARD_HOME[0]);
  const [ax0] = guardAnchor(g, 10);
  g.setMode('granted', 20);
  assert.equal(guardPos(g, 20.1).gx, GUARD_HOME[0], 'not yet');
  assert.ok(guardPos(g, 21.5).gx > GUARD_HOME[0] + 1.5, 'made room for the visitor');
  assert.ok(guardAnchor(g, 21.5)[0] > ax0);
  g.setMode('denied', 30);
  assert.equal(guardPos(g, 31).gx, GUARD_HOME[0], 'denied: holds the door');
});

test('the entrance renders in day and night, in every guard pose, with the door closed, opening and open', () => {
  const g = new Gfx(stubContext());
  for (const night of [false, true]) for (const mode of ['idle', 'checking', 'granted', 'denied', 'locked', 'setup']) for (const door of [0, 0.5, 1]) for (const calm of [false, true]) {
    const guard = new Guard(); guard.setMode(mode, 0);
    for (const t of [0.2, 1.3, 3, 6.9, 7.5, 13]) { drawEntrance(g, { guard, door, night, calm }, t); drawSky(g.ctx, 900, 600, night, t); }
  }
});
