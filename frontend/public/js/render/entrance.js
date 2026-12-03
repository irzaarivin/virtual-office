import { P, shade } from '../iso.js';

/** The street in front of the office: facade, glass door, guard post, lamps, a passing car, sky and skyline. */
export const BOUNDS = { x0: -430, x1: 460, y0: -150, y1: 430 };
export const DOOR = { x0: 5, x1: 7, h: 46 };
export const GUARD_HOME = [6, 6.7];
const BX = 13, BY = 5, BH = 100, X0 = -1, X1 = 14, Y1 = 12;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const PAL = {
  day: { wall: 'hsl(214,22%,76%)', wall2: 'hsl(214,22%,64%)', band: 'hsl(214,20%,56%)', roof: 'hsl(214,16%,62%)', glass: 'hsl(200,70%,80%)', frame: '#f4f8fc', walk: ['hsl(40,12%,76%)', 'hsl(40,12%,72%)'], road: 'hsl(220,8%,40%)', curbL: 82, mat: 'hsl(0,45%,42%)', inside: 'hsl(38,60%,80%)', slab: 'hsl(30,15%,45%)' },
  night: { wall: 'hsl(222,20%,30%)', wall2: 'hsl(222,20%,22%)', band: 'hsl(222,22%,17%)', roof: 'hsl(222,16%,20%)', glass: 'hsl(205,40%,22%)', frame: 'hsl(222,15%,46%)', walk: ['hsl(225,10%,30%)', 'hsl(225,10%,27%)'], road: 'hsl(225,12%,15%)', curbL: 42, mat: 'hsl(0,40%,30%)', inside: 'hsl(40,80%,66%)', slab: 'hsl(225,12%,18%)' },
};

const wallY = (g, x0, x1, z0, z1, fill, stroke) => g.poly([P(x0, BY, z0), P(x1, BY, z0), P(x1, BY, z1), P(x0, BY, z1)], fill, stroke);
const wallX = (g, y0, y1, z0, z1, fill, stroke) => g.poly([P(BX, y0, z0), P(BX, y1, z0), P(BX, y1, z1), P(BX, y0, z1)], fill, stroke);
const glow = (ctx, x, y, r, rgba) => { // additive light blob
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gr = ctx.createRadialGradient(x, y, 1, x, y, r);
  gr.addColorStop(0, rgba); gr.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
};
/** Text lying on the facade (plane y = BY), starting at tile x, height z. */
function facadeText(ctx, text, x, z, font, fill) {
  const [sx, sy] = P(x, BY, z);
  ctx.save(); ctx.transform(1, 0.5, 0, 1, sx, sy); ctx.font = font; ctx.fillStyle = fill; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, 0, 0); ctx.restore();
}

function drawGround(g, c) {
  const { ctx } = g;
  g.poly([P(X1, BY, 0), P(X1, Y1, 0), P(X1, Y1, -8), P(X1, BY, -8)], c.slab);
  g.poly([P(X0, Y1, 0), P(X1, Y1, 0), P(X1, Y1, -8), P(X0, Y1, -8)], c.slab);
  g.poly([P(X0, 8.3), P(X1, 8.3), P(X1, Y1), P(X0, Y1)], c.road);
  for (let x = X0 + 0.4; x < X1; x += 2) g.poly([P(x, 10.05), P(x + 1, 10.05), P(x + 1, 10.2), P(x, 10.2)], 'rgba(255,255,255,.55)');
  for (let i = X0; i < X1; i++) for (let j = BY; j < 8; j++) g.poly([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], c.walk[(i + j) & 1]);
  g.box(X0, 8, 0, X1 - X0, 0.3, 3, shade(40, 8, c.curbL));
  g.poly([P(5, 5.15), P(7, 5.15), P(7, 6.25), P(5, 6.25)], c.mat, 'rgba(0,0,0,.25)'); // welcome mat
  ctx.globalAlpha = 1;
}

function drawBuilding(g, s, t, c) {
  const { ctx } = g, night = s.night;
  const lit = (i) => (night ? `hsl(${i % 2 ? 40 : 46},85%,${58 + 5 * Math.sin(t * 2 + i)}%)` : c.glass);
  wallY(g, 0, BX, 0, BH, c.wall); wallX(g, 0, BY, 0, BH, c.wall2);
  g.poly([P(0, 0, BH), P(BX, 0, BH), P(BX, BY, BH), P(0, BY, BH)], c.roof);
  wallY(g, 0, BX, 0, 6, c.band); wallY(g, 0, BX, 92, BH, c.band); wallX(g, 0, BY, 92, BH, c.band);

  const storefront = (a, b, i) => { wallY(g, a, b, 8, 48, lit(i), c.frame); for (let x = a + 0.95; x < b - 0.1; x += 0.95) wallY(g, x - 0.03, x + 0.03, 8, 48, c.frame); };
  storefront(0.5, 4.5, 1); storefront(7.5, 12.5, 2);
  [[0.5, 1.8], [2.0, 3.3], [8.8, 10.1], [10.3, 11.6], [11.8, 12.9]].forEach(([a, b], i) => wallY(g, a, b, 60, 88, lit(i + 3), c.frame));
  [[0.5, 1.7], [2.0, 3.2], [3.5, 4.7]].forEach(([a, b], i) => wallX(g, a, b, 60, 88, lit(i + 8), c.frame));
  [[0.6, 2.3], [2.6, 4.4]].forEach(([a, b], i) => wallX(g, a, b, 8, 48, lit(i + 11), c.frame));

  // entrance: frame, lit interior, two sliding glass panels
  const { x0, x1, h } = DOOR, o = ease(s.door);
  wallY(g, x0 - 0.15, x1 + 0.15, 0, h + 4, c.band);
  wallY(g, x0, x1, 0, h, c.inside);
  for (let k = 0; k < 4; k++) wallY(g, x0 + 0.1, x1 - 0.1, 40 - k * 9, 41 - k * 9, 'rgba(255,255,255,.16)'); // light strips in the lobby
  const half = (x1 - x0) / 2, slide = o * (half - 0.05);
  const panel = (a, b) => { wallY(g, a, b, 0, h - 2, night ? 'rgba(120,170,220,.35)' : 'rgba(170,215,245,.55)', c.frame); wallY(g, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, 14, 30, c.frame); };
  panel(x0 - slide, x0 + half - slide); panel(x0 + half + slide, x1 + slide);
  if (o > 0.02) g.poly([P(x0, BY), P(x1, BY), P(x1 + 1.3, 7.9), P(x0 - 1.3, 7.9)], `rgba(255,222,150,${0.3 * o})`); // light spilling out

  // sign, canopy, camera
  wallY(g, 3.7, 8.3, 56, 74, c.band, c.frame);
  ctx.shadowColor = night ? '#ffcf66' : 'transparent'; ctx.shadowBlur = night ? 8 : 0;
  const label = (s.officeName || 'VIRTUAL OFFICE').toUpperCase().slice(0, 24);
  ctx.font = '700 13px system-ui,sans-serif';
  const px = Math.max(8, Math.min(13, (13 * 140) / Math.max(ctx.measureText(label).width, 1))); // shrink long names to fit the sign
  facadeText(ctx, label, 4.2, 62, `700 ${px.toFixed(1)}px system-ui,sans-serif`, night ? '#ffe9a8' : '#f4f8fc');
  ctx.shadowBlur = 0;
  g.box(4.3, BY, 50, 3.4, 1, 2.5, shade(214, 15, night ? 26 : 80));
  g.box(8.4, BY, 82, 0.45, 0.4, 0.35, shade(0, 0, 18)); // CCTV
  if (Math.sin(t * 4) > 0) { const [lx, ly] = P(8.6, BY + 0.42, 82.2); ctx.fillStyle = '#ff3b3b'; g.dot(lx, ly, 1.1); }
  if (night) { const [cx, cy] = P(6, 5.6, 48); glow(ctx, cx, cy, 50, 'rgba(255,214,140,.5)'); }
}

function planter(g, x, y) {
  g.box(x, y, 0, 0.7, 0.7, 8, shade(14, 40, 40));
  const [cx, cy] = P(x + 0.35, y + 0.35);
  [[0, -17, 9, 'hsl(135,45%,36%)'], [-6, -22, 6.5, 'hsl(140,48%,44%)'], [6, -21, 7, 'hsl(130,45%,40%)'], [0, -28, 6, 'hsl(145,50%,50%)']].forEach(([dx, dy, r, f]) => { g.ctx.fillStyle = f; g.dot(cx + dx, cy + dy, r); });
}
function booth(g, night) {
  const x = 9, y = 5.4;
  g.box(x, y, 0, 1.9, 1.7, 44, shade(214, 14, night ? 30 : 78));
  g.poly([P(x + 0.2, y + 1.7, 16), P(x + 1.7, y + 1.7, 16), P(x + 1.7, y + 1.7, 38), P(x + 0.2, y + 1.7, 38)], night ? 'hsl(40,85%,62%)' : 'hsl(200,60%,78%)', '#f4f8fc'); // window
  g.box(x - 0.2, y - 0.2, 44, 2.3, 2.1, 4, shade(0, 0, night ? 20 : 30)); // roof
  const [sx, sy] = P(x + 0.5, y + 1.7, 8);
  g.ctx.save(); g.ctx.transform(1, 0.5, 0, 1, sx, sy); g.ctx.font = '700 7px system-ui,sans-serif'; g.ctx.fillStyle = night ? '#ffe9a8' : '#1d2236'; g.ctx.fillText('POS SATPAM', 0, 0); g.ctx.restore();
}
function infoBoard(g, night) {
  g.box(2.5, 6.25, 0, 0.1, 0.1, 14, shade(0, 0, 25)); g.box(3.4, 6.25, 0, 0.1, 0.1, 14, shade(0, 0, 25));
  g.box(2.4, 6.2, 14, 1.2, 0.12, 14, shade(45, 70, night ? 40 : 60));
  const [sx, sy] = P(2.47, 6.33, 22);
  g.ctx.save(); g.ctx.transform(1, 0.5, 0, 1, sx, sy); g.ctx.font = '700 5.5px system-ui,sans-serif'; g.ctx.fillStyle = '#1d2236'; g.ctx.fillText('TAMU WAJIB', 0, 0); g.ctx.fillText('LAPOR', 0, 7); g.ctx.restore();
}
function lamp(g, x, y, night) {
  g.box(x, y, 0, 0.14, 0.14, 68, shade(220, 10, night ? 22 : 40));
  g.box(x - 0.2, y - 0.05, 68, 0.55, 0.24, 3, shade(40, 30, night ? 72 : 50));
  if (!night) return;
  const [hx, hy] = P(x + 0.07, y + 0.07, 66), [px, py] = P(x + 0.07, y + 0.07);
  glow(g.ctx, hx, hy, 75, 'rgba(255,214,140,.55)');
  g.ctx.fillStyle = 'rgba(255,214,140,.10)'; g.ctx.beginPath(); g.ctx.ellipse(px, py, 95, 46, 0, 0, 7); g.ctx.fill();
}
function car(g, t, night) {
  const tt = t % 14;
  if (tt > 7) return; // passes every 14 s
  const x = -4 + tt * 2.9, y = 8.75;
  g.box(x, y, 3, 2.3, 1, 7, shade(8, 70, 48));
  g.box(x + 0.5, y + 0.05, 10, 1.2, 0.9, 6, shade(200, 35, night ? 30 : 80));
  g.ctx.fillStyle = '#111';
  [x + 0.35, x + 1.75].forEach((wx) => { const [a, b] = P(wx, y + 1, 3); g.dot(a, b, 3.6); });
  if (night) [0.3, 0.75].forEach((dy) => { const [a, b] = P(x + 2.3, y + dy, 8); glow(g.ctx, a, b, 36, 'rgba(255,240,190,.6)'); });
}

/** Where the guard stands (world px) and where his speech bubble should point to. */
export function guardPos(gd, t) {
  const el = t - gd.since;
  const gx = GUARD_HOME[0] + (gd.mode === 'granted' ? 1.55 * ease((el - 0.25) / 0.7) : 0);
  return { gx, gy: GUARD_HOME[1], el };
}
export function guardAnchor(gd, t) { const { gx, gy } = guardPos(gd, t); const [sx, sy] = P(gx, gy); return [sx, sy - 56]; }

function drawGuard(g, gd, t) {
  const { ctx } = g, { gx, gy, el } = guardPos(gd, t), mode = gd.mode;
  const [sx, sy] = P(gx, gy);
  const walking = mode === 'granted' && el > 0.25 && el < 0.95, bob = walking ? Math.abs(Math.sin(t * 12)) * 1.5 : 0, breathe = Math.sin(t * 2) * 0.5;
  ctx.save(); ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; g.ell(0, 0, 10, 5);
  ctx.lineCap = 'round'; ctx.strokeStyle = '#141a2c'; ctx.lineWidth = 3.8;
  for (const k of [-1, 1]) { const sw = walking ? Math.sin(t * 12) * k * 3 : 0; ctx.beginPath(); ctx.moveTo(k * 2.6, -11); ctx.lineTo(k * 2.6 + sw, 0); ctx.stroke(); }
  const top = -11 - bob - breathe * 0.3, hy = top - 21.5;
  ctx.fillStyle = '#1f3b73'; ctx.beginPath(); ctx.roundRect(-6.2, top - 15, 12.4, 15, 4); ctx.fill(); // uniform
  ctx.fillStyle = '#0d1226'; ctx.fillRect(-6.2, top - 4, 12.4, 2); // belt
  ctx.fillStyle = '#ffd34d'; g.dot(3.4, top - 11, 1.7); // badge
  ctx.fillStyle = '#e8ecf5'; ctx.fillRect(-4.6, top - 11.6, 3.4, 1.5); // name tag
  ctx.fillStyle = '#222'; ctx.fillRect(-6.6, top - 14, 2.4, 4.4); // shoulder radio
  ctx.fillStyle = Math.sin(t * 3) > 0.3 ? '#38e07b' : '#1b3a2a'; g.dot(-5.4, top - 14.6, 0.9);

  const skin = '#d9a47a', shoulderY = top - 13;
  const arm = (x0, y0, x1, y1) => { ctx.strokeStyle = '#1f3b73'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.fillStyle = skin; g.dot(x1, y1, 1.9); };
  if (mode === 'checking') { // clipboard + pen
    arm(-6, shoulderY, -2.5, top - 5);
    ctx.fillStyle = '#8b6b3e'; ctx.fillRect(-6, top - 13, 8.5, 11); ctx.fillStyle = '#fff'; ctx.fillRect(-5, top - 11.6, 6.5, 8.6);
    arm(6, shoulderY, 3.5 + Math.sin(t * 9) * 0.8, top - 6 + Math.sin(t * 9) * 0.5);
  } else if (mode === 'granted') { // sweeping gesture towards the door
    arm(-6, shoulderY, -14, top - 10 + Math.sin(t * 5) * 1.5); arm(6, shoulderY, 7.5, top - 2);
  } else if (mode === 'denied' || mode === 'locked') { // arms crossed
    arm(-6, shoulderY, 5, top - 6); arm(6, shoulderY, -5, top - 7);
  } else if (mode === 'setup') { // shrug
    arm(-6, shoulderY, -11, top - 8 + Math.sin(t * 3) * 0.8); arm(6, shoulderY, 11, top - 8 + Math.sin(t * 3 + 1) * 0.8);
  } else { arm(-6, shoulderY, -7.5, top - 2); arm(6, shoulderY, 7.5, top - 2); }

  const shake = mode === 'denied' && el < 1.6 ? Math.sin(t * 16) * 2 * (1 - el / 1.6) : 0;
  const look = mode === 'idle' ? Math.sin(t * 0.55) * 1.3 : 0, down = mode === 'checking' ? 1.5 : 0;
  ctx.translate(shake + look * 0.4, down);
  ctx.fillStyle = skin; g.dot(0, hy, 6.5);
  ctx.fillStyle = '#17274d'; ctx.beginPath(); ctx.arc(0, hy - 0.5, 6.9, Math.PI, 0); ctx.fill(); // cap
  ctx.beginPath(); ctx.ellipse(0, hy - 1.5, 7.6, 2, 0, 0, 7); ctx.fill(); // brim
  ctx.fillStyle = '#ffd34d'; g.dot(0, hy - 5, 1.4);
  ctx.fillStyle = '#1b1e2d'; g.dot(-2.2 + look, hy + 1, 1); g.dot(2.2 + look, hy + 1, 1);
  ctx.strokeStyle = '#1b1e2d'; ctx.lineWidth = 1; ctx.beginPath();
  if (mode === 'denied' || mode === 'locked') { ctx.moveTo(-3.4, hy - 1.2); ctx.lineTo(-1, hy - 0.2); ctx.moveTo(3.4, hy - 1.2); ctx.lineTo(1, hy - 0.2); ctx.moveTo(-2, hy + 4.2); ctx.lineTo(2, hy + 4.2); } // stern
  else if (mode === 'granted') ctx.arc(0, hy + 2.6, 2.6, 0.15 * Math.PI, 0.85 * Math.PI); // smile
  else { ctx.moveTo(-1.6, hy + 4); ctx.lineTo(1.6, hy + 4); }
  ctx.stroke();
  ctx.restore();
}

/** s = { guard, door (0..1), night, calm, officeName }. Everything animates from t (seconds). */
export function drawEntrance(g, s, t) {
  const c = s.night ? PAL.night : PAL.day;
  drawGround(g, c);
  drawBuilding(g, s, t, c);
  const items = [
    { z: 9.0, f: () => lamp(g, 1.4, 7.4, s.night) }, { z: 9.5, f: () => planter(g, 3.4, 5.45) }, { z: 9.6, f: () => infoBoard(g, s.night) },
    { z: 12.7, f: () => drawGuard(g, s.guard, t) }, { z: 14.4, f: () => planter(g, 8.3, 5.45) }, { z: 16.2, f: () => booth(g, s.night) }, { z: 19.8, f: () => lamp(g, 12.2, 7.4, s.night) },
  ];
  items.sort((a, b) => a.z - b.z).forEach((o) => o.f());
  if (!s.calm) car(g, t, s.night);
}

/** Sky, far ground and skyline in SCREEN space (drawn before the scene transform). */
export function drawSky(ctx, w, h, night, t) {
  const hz = h * 0.5;
  let gr = ctx.createLinearGradient(0, 0, 0, hz);
  (night ? [[0, '#070b1f'], [0.6, '#1b2650'], [1, '#3a3d6e']] : [[0, '#79b8f5'], [0.6, '#bfe0ff'], [1, '#eaf5ff']]).forEach(([p, col]) => gr.addColorStop(p, col));
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, hz);
  ctx.fillStyle = night ? '#10131f' : '#5d6a73'; ctx.fillRect(0, hz, w, h - hz);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (night) {
    for (let i = 0; i < 90; i++) { ctx.globalAlpha = 0.45 + 0.45 * Math.sin(t * 2 + i); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(rnd() * w, rnd() * hz * 0.85, rnd() * 1.1 + 0.3, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    gr = ctx.createRadialGradient(w * 0.84, h * 0.13, 4, w * 0.84, h * 0.13, 70); gr.addColorStop(0, 'rgba(255,250,220,.5)'); gr.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(w * 0.84, h * 0.13, 70, 0, 7); ctx.fill();
    ctx.fillStyle = '#f4f1d8'; ctx.beginPath(); ctx.arc(w * 0.84, h * 0.13, 20, 0, 7); ctx.fill();
  } else {
    gr = ctx.createRadialGradient(w * 0.8, h * 0.14, 6, w * 0.8, h * 0.14, 110); gr.addColorStop(0, 'rgba(255,245,200,.95)'); gr.addColorStop(1, 'rgba(255,245,200,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(w * 0.8, h * 0.14, 110, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) { const cx = ((i * w) / 4 + t * (6 + i * 2)) % (w + 240) - 120, cy = h * (0.08 + rnd() * 0.22); [[0, 0, 46, 16], [-30, 5, 30, 12], [32, 6, 34, 12]].forEach(([dx, dy, rx, ry]) => { ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy, rx, ry, 0, 0, 7); ctx.fill(); }); }
  }
  seed = 21;
  for (let x = -10; x < w; ) { // skyline on the horizon
    const bw = 28 + rnd() * 26, bh = 30 + rnd() * 120;
    ctx.fillStyle = night ? '#0e1430' : '#a9bcd6'; ctx.fillRect(x, hz - bh, bw, bh);
    for (let wy = hz - bh + 8; wy < hz - 8; wy += 12) for (let wx = x + 5; wx < x + bw - 6; wx += 9) { if (rnd() > 0.55) { ctx.fillStyle = night ? 'rgba(255,214,120,.75)' : 'rgba(255,255,255,.35)'; ctx.fillRect(wx, wy, 4, 5); } }
    x += bw + 2 + rnd() * 6;
  }
}
