import { P } from '../iso.js';
import { Gfx } from '../iso.js';
import { LOOKS } from '../config.js';
import { createWorld, createPlayer, stepPlayer, nearbyLot, groundAt, walkTargetFor, createNpcs, stepNpcs, createRng, Y } from './world.js';
import { drawCity, drawCitySky } from './render.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;

/**
 * The playable office district. No DOM in here: input arrives through key()/pointer(), the page reacts through
 * callbacks, and render() only needs a 2D context. That keeps the whole game loop testable in Node.
 *   callbacks: onNear(lot|null), onEnter(office), onBuild()
 */
export class CityGame {
  constructor({ offices = [], startAt = null, night = false, calm = false, look = 0, seed = 20240611, onNear, onEnter, onBuild } = {}) {
    Object.assign(this, { calm, onNear, onEnter, onBuild });
    this.rng = createRng(seed);
    this.keys = new Set();
    this.states = new Map();
    this.k = night ? 1 : 0; this.nightTarget = night ? 1 : 0;
    this.near = null; this.entering = null; this.fade = 0;
    this.w = 800; this.h = 600; this.dpr = 1;
    this.setOffices(offices);
    const lot = (startAt && this.world.lotById(startAt)) || this.world.lots.at(-1);
    const s = this.world.doorStand(lot);
    this.player = { ...createPlayer(s.x, s.y + 0.4), look: look % LOOKS.length, alpha: 1 };
    this.cam = { x: P(this.player.x, this.player.y)[0], y: P(this.player.x, this.player.y)[1] };
    this.npcs = createNpcs(this.world, this.rng, 5);
  }

  // ---- data ------------------------------------------------------------------------------------------------------
  /** Rebuild the street. justAdded = id of an office that was just created: it gets a construction animation. */
  setOffices(offices, { justAdded = null } = {}) {
    this.world = createWorld(offices);
    const keep = new Set();
    for (const lot of this.world.lots) {
      if (lot.kind !== 'office') continue;
      keep.add(lot.id);
      if (!this.states.has(lot.id)) this.states.set(lot.id, { state: 'checking', open: 0, build: lot.id === justAdded ? 0 : 1, scan: 0 });
    }
    for (const id of [...this.states.keys()]) if (!keep.has(id)) this.states.delete(id);
    if (this.npcs) this.npcs.forEach((n) => { n.x = Math.min(n.x, this.world.width - 1); });
    if (this.player) { this.player.x = clamp(this.player.x, this.world.bounds.minX, this.world.bounds.maxX); this.#setNear(null, true); }
  }
  setStatus(id, state) { const s = this.states.get(id); if (s) s.state = state; }
  scan(id) { const s = this.states.get(id); if (s) s.scan = 1; }
  setNight(on) { this.nightTarget = on ? 1 : 0; }
  get night() { return this.nightTarget === 1; }
  cycleLook() { this.player.look = (this.player.look + 1) % LOOKS.length; return this.player.look; }
  setViewport(w, h, dpr = 1) { Object.assign(this, { w, h, dpr }); }

  // ---- input -----------------------------------------------------------------------------------------------------
  key(name, down) { if (down) this.keys.add(name); else this.keys.delete(name); if (down) this.player.target = null; }
  /** Screen point (CSS px) -> walk there; a building walks you to its door. */
  pointer(sx, sy) {
    if (this.entering) return;
    const v = this.view(), g = groundAt((sx - v.ox) / v.z, (sy - v.oy) / v.z);
    this.player.target = walkTargetFor(this.world, g);
  }
  goToLot(lot) { if (!this.entering) this.player.target = this.world.doorStand(lot); }
  interact() { if (this.near && !this.entering) this.enter(this.near); }
  /** Back button (bfcache) restores the page mid-entrance: step out of the doorway again, fully visible. */
  cancelEnter() {
    const e = this.entering;
    if (!e) return;
    this.entering = null; this.fade = 0;
    const s = this.world.doorStand(e.lot);
    Object.assign(this.player, { x: s.x, y: s.y, alpha: 1, moving: false, target: null });
    this.#setNear(e.lot, true);
  }
  enter(lot) {
    if (this.entering) return;
    if (lot.kind === 'vacant') { this.onBuild?.(); return; }
    this.entering = { lot, phase: 'approach', zoom: 0, done: false };
    this.player.target = this.world.doorStand(lot);
  }

  // ---- simulation ------------------------------------------------------------------------------------------------
  #setNear(lot, force = false) { if (force || lot !== this.near) { this.near = lot; this.onNear?.(lot); } }

  update(dt, t = 0) {
    this.k += clamp(this.nightTarget - this.k, -dt * 0.5, dt * 0.5);
    const p = this.player, e = this.entering;
    if (!e) {
      const ax = (this.keys.has('right') ? 1 : 0) - (this.keys.has('left') ? 1 : 0), ay = (this.keys.has('down') ? 1 : 0) - (this.keys.has('up') ? 1 : 0);
      stepPlayer(this.world, p, { x: ax, y: ay }, dt);
      this.#setNear(nearbyLot(this.world, p));
    } else this.#stepEntering(e, dt);
    stepNpcs(this.world, this.npcs, dt, this.rng);
    for (const lot of this.world.lots) {
      const s = this.states.get(lot.id);
      if (!s) continue;
      const want = (this.near === lot || e?.lot === lot) && s.state === 'online' ? 1 : 0;
      s.open += (want - s.open) * Math.min(1, dt * 5);
      if (s.build < 1) s.build = Math.min(1, s.build + dt / 2.4);
      s.scan = Math.max(0, s.scan - dt * 0.8);
    }
    const f = e?.phase === 'zoom' ? ease(e.zoom) : 0, [px, py] = P(p.x, p.y), [dx, dy] = P(e?.lot.door ?? 0, Y.facade, 26);
    const tx = lerp(px, dx, f), ty = lerp(py, dy, f), a = this.calm ? 1 : 1 - Math.exp(-dt * 5);
    this.cam.x += (tx - this.cam.x) * a; this.cam.y += (ty - this.cam.y) * a;
    this.fade = e?.phase === 'zoom' ? ease((e.zoom - 0.35) / 0.65) : 0;
  }

  #stepEntering(e, dt) {
    const p = this.player, s = this.world.doorStand(e.lot);
    if (e.phase === 'approach') {
      stepPlayer(this.world, p, { x: 0, y: 0 }, dt);
      this.#setNear(nearbyLot(this.world, p) ?? e.lot);
      const arrived = Math.abs(p.x - s.x) < 0.2 && Math.abs(p.y - s.y) < 0.25;
      if (arrived || (!p.target && Math.abs(p.x - e.lot.door) < 1.3)) { p.target = null; e.phase = 'walkin'; }
      else if (!p.target) this.entering = null; // gave up (blocked far away)
    } else if (e.phase === 'walkin') {
      p.front = 0; p.fx = 1; p.moving = true;
      p.x += (e.lot.door - p.x) * Math.min(1, dt * 8); p.y -= 2.4 * dt;
      p.alpha = clamp((p.y - 5.3) / 1.2, 0, 1);
      if (p.y <= 5.35) { p.alpha = 0; p.moving = false; e.phase = 'zoom'; }
    } else if (e.phase === 'zoom') {
      e.zoom = Math.min(1, e.zoom + dt / (this.calm ? 0.01 : 1.1));
      if (e.zoom >= 1 && !e.done) { e.done = true; this.onEnter?.(e.lot.office); }
    }
  }

  // ---- camera and drawing ----------------------------------------------------------------------------------------
  view() {
    const e = this.entering, zoomF = e?.phase === 'zoom' ? 1 + 1.6 * ease(e.zoom) : 1;
    const z = clamp(this.h / 430, 0.75, 2.1) * zoomF, ox = this.w / 2 - this.cam.x * z, oy = this.h * 0.62 - this.cam.y * z;
    return { z, ox, oy, x0: -ox / z, x1: (this.w - ox) / z };
  }

  render(ctx, t = 0) {
    this.gfx ??= new Gfx(ctx);
    this.gfx.ctx = ctx;
    const { w, h, dpr } = this, v = this.view(), p = this.player;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawCitySky(ctx, w, h, this.k, t, this.calm);
    ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.ox, dpr * v.oy);
    drawCity(this.gfx, { world: this.world, k: this.k, calm: this.calm, view: v, states: this.states, player: p, npcs: this.npcs, near: this.near, entering: !!this.entering }, t);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,${lerp(20, 10, this.k)},${lerp(0.2, 0.5, this.k)})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  }
}
