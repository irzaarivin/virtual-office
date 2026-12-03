import { findPath } from './navigation.js';

const pick = (a) => a[Math.random() * a.length | 0];
const SPEED = 2.3; // tiles per second
const IDLE_WANDER_AFTER = 30; // seconds of waiting at the desk before an idle employee strolls around
const shortName = (n) => (n.length > 14 ? n.slice(0, 13) + '…' : n);

/**
 * Character = view-model of one employee. It never decides business status: it reads the AgentStore and
 * turns status changes into movement and poses. A character starts hidden at the door; it walks in when the
 * employee is present and walks out (and hides) when the employee is on leave or removed.
 */
export function createCharacter(emp, desk, look) {
  return {
    id: emp.id, index: emp.desk, name: emp.name, short: shortName(emp.name), ...look, desk,
    x: 0, y: 0, path: [], goal: null, arr: false, fdx: 0, fdy: 1, fx: 1, front: 1, pose: 'stand',
    alpha: 0, hidden: true, seed: emp.desk * 1.7, wait: 0, cel: 0, idle: IDLE_WANDER_AFTER, ps: null, spot: null,
  };
}

const tileKey = (o) => Math.floor(o.x) + ',' + Math.floor(o.y);
const visible = (chars, c) => chars.filter((o) => o !== c && !o.hidden);

function plan(c, env) {
  const g = c.goal, fx = Math.floor(c.x), fy = Math.floor(c.y);
  const blocked = new Set(visible(env.chars, c).filter((o) => !o.path.length).map(tileKey)); // stand-still characters are obstacles
  return findPath(env.office, fx, fy, g.x, g.y, blocked) || findPath(env.office, fx, fy, g.x, g.y) || [];
}
function go(c, goal, env) { c.goal = goal; c.path = plan(c, env); c.arr = !c.path.length; c.wait = 0; }
const atDesk = (c) => c.arr && c.goal && c.goal.x === c.desk.seat[0] && c.goal.y === c.desk.seat[1];
function goDesk(c, env) { if (!atDesk(c)) { const [x, y] = c.desk.seat; go(c, { x, y, dx: 0, dy: -1, sit: true }, env); } }
function wander(c, env) {
  const free = env.office.spots.filter((s) => !s.by);
  if (!free.length) return;
  const s = pick(free);
  if (c.spot) c.spot.by = null;
  s.by = c.id; c.spot = s;
  go(c, s, env);
}
function spawn(c, env) { // appear at the door
  const [dx, dy] = env.office.door;
  Object.assign(c, { x: dx + 0.5, y: dy + 0.5, alpha: 0, hidden: false, path: [], goal: null, arr: false, fdx: 0, fdy: 1, pose: 'stand' });
}

function onStatus(c, s, env) {
  if (c.spot) { c.spot.by = null; c.spot = null; }
  c.cel = 0;
  if (s === 'offline') { // on leave, or removed: walk out through the door
    if (!c.hidden) { const [x, y] = env.office.door; go(c, { x, y, dx: 0, dy: -1, sit: false }, env); }
    return;
  }
  if (c.hidden) spawn(c, env);
  if (s === 'completed') c.cel = 2.8; // short celebration, then back to waiting at the desk
  if (s === 'idle') c.idle = IDLE_WANDER_AFTER;
  goDesk(c, env); // every other status: the desk is home
}

/** env = { office, chars, store }. Call once per frame with dt in seconds. */
export function updateCharacter(c, dt, env) {
  const e = env.store.get(c.id), s = e ? e.status : 'offline';
  if (c.ps !== s) { c.ps = s; onStatus(c, s, env); }
  if (c.hidden) return;
  c.cel = Math.max(0, c.cel - dt);
  c.pose = 'stand';

  if (c.path.length) {
    const n = c.path[0], dx = n[0] + 0.5 - c.x, dy = n[1] + 0.5 - c.y, d = Math.hypot(dx, dy);
    if (visible(env.chars, c).some((o) => !o.path.length && tileKey(o) === n[0] + ',' + n[1])) {
      c.wait += dt; // someone is standing in the way: wait, then re-plan around them
      if (c.wait > 0.7) { c.path = plan(c, env); c.wait = 0; }
    } else {
      c.wait = 0;
      const step = SPEED * dt;
      c.fdx = dx; c.fdy = dy;
      if (d <= step) { c.x = n[0] + 0.5; c.y = n[1] + 0.5; c.path.shift(); } else { c.x += dx / d * step; c.y += dy / d * step; }
      c.pose = 'walk';
    }
  } else if (c.goal && !c.arr) c.arr = true;

  if (c.pose !== 'walk' && c.arr && c.goal) {
    c.fdx = c.goal.dx; c.fdy = c.goal.dy;
    if (c.goal.sit && !(s === 'completed' && c.cel > 0)) c.pose = 'sit';
  }
  c.front = (c.fdx + c.fdy) > 0 ? 1 : 0; // facing the camera?
  c.fx = Math.sign(c.fdx - c.fdy) || 1;

  const leaving = s === 'offline' && c.arr;
  c.alpha += ((leaving ? 0 : 1) - c.alpha) * Math.min(1, dt * 3);
  if (leaving && c.alpha < 0.04) { c.hidden = true; c.alpha = 0; }

  if (s === 'idle' && c.arr && !c.path.length) { // waiting for orders; after a while, stroll around
    c.idle -= dt;
    if (c.idle <= 0) { wander(c, env); c.idle = 6 + Math.random() * 7; }
  }
}
