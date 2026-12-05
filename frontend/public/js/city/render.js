import { P, shade } from '../iso.js';
import { drawCharacter } from '../render/character.js';
import { LOOKS } from '../config.js';
import { BLD_W, Y, CARS, carX } from './world.js';

/** Drawing for the office district. Everything animates from t; night is a continuous factor k (0 = day, 1 = night). */
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const STATE_COLOR = { online: '#2ecc71', checking: '#8b90a5', bad_key: '#f2b84b', origin: '#f2b84b', locked: '#f2b84b', unreachable: '#e5484d' };
const FY = Y.facade, FH = 22;

export function palette(k) {
  const L = (d, n) => lerp(d, n, k);
  return {
    k,
    wall: (h) => `hsl(${h},${L(26, 22)}%,${L(76, 30)}%)`, wall2: (h) => `hsl(${h},${L(26, 22)}%,${L(62, 22)}%)`,
    roof: (h) => `hsl(${h},16%,${L(60, 20)}%)`, band: (h) => `hsl(${h},${L(24, 24)}%,${L(54, 16)}%)`,
    glassS: L(55, 30), glassL: L(80, 17),
    walk: [`hsl(40,12%,${L(76, 30)}%)`, `hsl(40,12%,${L(72, 27)}%)`], road: `hsl(220,8%,${L(40, 15)}%)`, curbL: L(82, 42),
    grass: `hsl(112,${L(38, 22)}%,${L(46, 18)}%)`, dirt: `hsl(32,${L(28, 18)}%,${L(52, 20)}%)`,
    inside: `hsl(38,${L(60, 80)}%,${L(80, 64)}%)`,
  };
}
const winFill = (pal, f) => `hsl(${lerp(205, 42, f)},${lerp(pal.glassS, 85, f)}%,${lerp(pal.glassL, 62, f)}%)`;
const visible = (sc, x, y, m = 80) => { const sx = (x - y) * 32; return sx > sc.view.x0 - m && sx < sc.view.x1 + m; };

function glow(ctx, x, y, r, rgba) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gr = ctx.createRadialGradient(x, y, 1, x, y, r);
  gr.addColorStop(0, rgba); gr.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
}
function facadeText(ctx, text, x, z, font, fill) { // text lying on the facade plane
  const [sx, sy] = P(x, FY, z);
  ctx.save(); ctx.transform(1, 0.5, 0, 1, sx, sy); ctx.font = font; ctx.fillStyle = fill; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, 0, 0); ctx.restore();
}
const fitFont = (ctx, text, maxPx, base = 12, weight = 700) => { ctx.font = `${weight} ${base}px system-ui,sans-serif`; return Math.max(6, Math.min(base, (base * maxPx) / Math.max(1, ctx.measureText(text).width))); };

// -------------------------------------------------------------------------------------------------------------- sky
const DAY = [[121, 184, 245], [191, 224, 255], [234, 245, 255]], NIGHT = [[7, 11, 31], [27, 38, 80], [58, 61, 110]];
const mix = (a, b, k) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(',')})`;
export function drawCitySky(ctx, w, h, k, t, calm = false) {
  const hz = h * 0.52;
  const gr = ctx.createLinearGradient(0, 0, 0, hz);
  [0, 0.6, 1].forEach((p, i) => gr.addColorStop(p, mix(DAY[i], NIGHT[i], k)));
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, hz);
  ctx.fillStyle = mix([93, 106, 115], [16, 19, 31], k); ctx.fillRect(0, hz, w, h - hz);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (k > 0.04) { // stars and moon
    for (let i = 0; i < 90; i++) { ctx.globalAlpha = k * (0.4 + 0.45 * Math.sin(t * 2 + i)); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(rnd() * w, rnd() * hz * 0.85, rnd() * 1.1 + 0.3, 0, 7); ctx.fill(); }
    ctx.globalAlpha = k; glow(ctx, w * 0.84, h * 0.13, 70, 'rgba(255,250,220,.5)'); ctx.fillStyle = '#f4f1d8'; ctx.beginPath(); ctx.arc(w * 0.84, h * 0.13, 20, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  }
  if (k < 0.96) { // sun and clouds
    ctx.globalAlpha = 1 - k; glow(ctx, w * 0.8, h * 0.14, 110, 'rgba(255,245,200,.95)');
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) { const cx = (((i * w) / 4 + (calm ? 0 : t * (6 + i * 2))) % (w + 240)) - 120, cy = h * (0.08 + rnd() * 0.22); [[0, 0, 46, 16], [-30, 5, 30, 12], [32, 6, 34, 12]].forEach(([dx, dy, rx, ry]) => { ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy, rx, ry, 0, 0, 7); ctx.fill(); }); }
    ctx.globalAlpha = 1;
  }
  seed = 21;
  for (let x = -10; x < w;) { // skyline
    const bw = 28 + rnd() * 26, bh = 30 + rnd() * 120;
    ctx.fillStyle = mix([169, 188, 214], [14, 20, 48], k); ctx.fillRect(x, hz - bh, bw, bh);
    for (let wy = hz - bh + 8; wy < hz - 8; wy += 12) for (let wx = x + 5; wx < x + bw - 6; wx += 9) if (rnd() > 0.55) { ctx.fillStyle = `rgba(255,214,120,${0.75 * k})`; ctx.fillRect(wx, wy, 4, 5); }
    x += bw + 2 + rnd() * 6;
  }
  if (!calm && k < 0.8) { // birds
    ctx.strokeStyle = `rgba(34,48,74,${0.7 * (1 - k)})`; ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const bx = ((t * (34 + i * 6) + i * w * 0.31) % (w + 80)) - 40, by = h * (0.1 + 0.05 * i) + Math.sin(t * 2.5 + i) * 6, f = Math.sin(t * 9 + i * 2) * 3;
      ctx.beginPath(); ctx.moveTo(bx - 7, by + f); ctx.quadraticCurveTo(bx - 3, by - 3, bx, by); ctx.quadraticCurveTo(bx + 3, by - 3, bx + 7, by + f); ctx.stroke();
    }
  }
}

// ------------------------------------------------------------------------------------------------------------ ground
function drawGround(g, sc, pal) {
  const { world } = sc, x0 = -2, x1 = world.width + 2;
  g.poly([P(x1, Y.walkMin - 0.75, 0), P(x1, Y.park1, 0), P(x1, Y.park1, -9), P(x1, Y.walkMin - 0.75, -9)], 'hsl(30,18%,24%)');
  g.poly([P(x0, Y.park1, 0), P(x1, Y.park1, 0), P(x1, Y.park1, -9), P(x0, Y.park1, -9)], 'hsl(30,18%,30%)');
  g.poly([P(x0, Y.road1), P(x1, Y.road1), P(x1, Y.park1), P(x0, Y.park1)], pal.grass);
  g.poly([P(x0, Y.road0), P(x1, Y.road0), P(x1, Y.road1), P(x0, Y.road1)], pal.road);
  for (let x = Math.floor(sc.view.x0 / 32) - 2; x < x1; x += 2) if (x > x0 && visible(sc, x, 10.1)) g.poly([P(x, 10.05), P(x + 1, 10.05), P(x + 1, 10.2), P(x, 10.2)], 'rgba(255,255,255,.55)');
  for (const lot of world.lots) { // zebra crossing next to every other lamp
    if (lot.index % 2 || !visible(sc, lot.x0 + 4.5, 10)) continue;
    for (let s = 0; s < 5; s++) { const a = lot.x0 + 3.9 + s * 0.42; g.poly([P(a, 8.5), P(a + 0.26, 8.5), P(a + 0.26, 11.9), P(a, 11.9)], 'rgba(255,255,255,.5)'); }
  }
  for (let i = x0; i < x1; i++) for (let j = FY; j < Y.curb; j++) if (visible(sc, i, j, 140)) g.poly([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], pal.walk[(i + j) & 1]);
  g.box(x0, Y.curb, 0, x1 - x0, 0.3, 3, shade(40, 8, pal.curbL));
}

// --------------------------------------------------------------------------------------------------------- buildings
function scaffold(g, lot, build, full, t) { // a new office is being built
  const { ctx } = g, x0 = lot.x0, x1 = x0 + BLD_W, H = full * build;
  ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 1.2;
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
  for (let z = 0; z <= H + 22; z += FH) line(P(x0 - 0.1, FY + 0.18, z), P(x1 + 0.1, FY + 0.18, z));
  for (let x = x0; x <= x1 + 0.01; x += 1) line(P(x, FY + 0.18, 0), P(x, FY + 0.18, H + 22));
  for (let z = 0; z < H; z += FH) line(P(x0, FY + 0.18, z), P(x1, FY + 0.18, z + FH));
  g.box(x1 + 0.2, 0.8, 0, 0.3, 0.3, full + 36, shade(45, 90, 48)); // crane mast
  const top = full + 36, sw = Math.sin(t * 1.4) * 0.4;
  line(P(x1 + 0.35, 0.95, top), P(x0 - 0.8, 0.95, top)); line(P(x0 + 0.5 + sw, 0.95, top), P(x0 + 0.5 + sw, 0.95, top - 14)); // jib and hanging hook
  ctx.fillStyle = '#ffd34d';
  for (let i = 0; i < 5; i++) { const [sx, sy] = P(x0 + ((t * 2.4 + i * 0.9) % BLD_W), FY + 0.25, H + 2 + ((i * 7) % 5)); ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 14 + i); g.dot(sx, sy, 1.4); }
  ctx.globalAlpha = 1;
}

function beaconColor(bs) { return STATE_COLOR[bs.state] ?? STATE_COLOR.checking; }

function drawOffice(g, lot, bs, sc, t, pal) {
  const { ctx } = g, k = pal.k, x0 = lot.x0, x1 = x0 + BLD_W, F = lot.floors, full = F * FH + 12, h = lot.hue;
  const build = ease(bs.build), H = full * build, dead = bs.state === 'unreachable';
  const wy = (a, b, z0, z1, f, s) => g.poly([P(a, FY, z0), P(b, FY, z0), P(b, FY, z1), P(a, FY, z1)], f, s);
  const wx = (y0, y1, z0, z1, f, s) => g.poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], f, s);
  wy(x0, x1, 0, H, pal.wall(h)); wx(0, FY, 0, H, pal.wall2(h));
  g.poly([P(x0, 0, H), P(x1, 0, H), P(x1, FY, H), P(x0, FY, H)], pal.roof(h));
  if (build < 1) { scaffold(g, lot, build, full, t); return; }

  wy(x0, x1, 0, 5, pal.band(h)); for (let f = 1; f <= F; f++) wy(x0, x1, f * FH - 1.5, f * FH + 0.5, pal.band(h));
  const lit = (f, i) => (dead ? 0 : k * (((lot.hash >>> (f * 3 + i)) & 1) ? 1 : 0.3) * (0.9 + 0.1 * Math.sin(t * 2 + f + i)));
  for (let f = 1; f < F; f++) {
    const z0 = f * FH + 5, z1 = z0 + 12;
    for (let i = 0; i < 3; i++) { const a = x0 + 0.35 + i * 1.25; wy(a, a + 0.95, z0, z1, winFill(pal, lit(f, i)), 'rgba(255,255,255,.55)'); }
    for (let i = 0; i < 2; i++) { const a = 0.6 + i * 1.8; wx(a, a + 1.2, z0, z1, winFill(pal, lit(f, i + 3)), 'rgba(255,255,255,.35)'); }
  }
  const store = (a, b, n) => { wy(a, b, 6, 40, winFill(pal, dead ? 0 : k * 0.85), 'rgba(255,255,255,.6)'); for (let x = a + (b - a) / 2; x < b - 0.1; x += (b - a) / 2) wy(x - 0.03, x + 0.03, 6, 40, 'rgba(255,255,255,.6)'); };
  store(x0 + 0.25, x0 + 1.3); store(x0 + 2.7, x0 + 3.75);

  // door: lobby behind two sliding glass panels
  const dx0 = x0 + 1.4, dx1 = x0 + 2.6, open = dead ? 0 : ease(bs.open), slide = open * 0.55;
  wy(dx0 - 0.1, dx1 + 0.1, 0, 41, pal.band(h));
  wy(dx0, dx1, 0, 38, dead ? 'hsl(220,15%,12%)' : pal.inside);
  const panel = (a, b) => wy(a, b, 0, 36, k > 0.3 ? 'rgba(120,170,220,.35)' : 'rgba(170,215,245,.55)', '#f4f8fc');
  panel(dx0 - slide, dx0 + 0.6 - slide); panel(dx0 + 0.6 + slide, dx1 + slide);
  if (bs.state === 'online' && open > 0.02) g.poly([P(dx0, FY), P(dx1, FY), P(dx1 + 1.2, 7.4), P(dx0 - 1.2, 7.4)], `rgba(255,222,150,${0.28 * open})`);

  // awning and sign
  const aw = (BLD_W - 0.4) / 6;
  for (let i = 0; i < 6; i++) { const a = x0 + 0.2 + i * aw; g.poly([P(a, FY, 46), P(a + aw, FY, 46), P(a + aw, FY + 0.95, 38), P(a, FY + 0.95, 38)], i % 2 ? `hsl(${h},70%,${lerp(50, 34, k)}%)` : `rgba(255,255,255,${lerp(0.92, 0.7, k)})`); }
  wy(x0 + 0.3, x1 - 0.3, 52, 70, pal.band(h), 'rgba(255,255,255,.5)');
  const name = (lot.office?.name ?? '').toUpperCase().slice(0, 22), px = fitFont(ctx, name, (BLD_W - 0.9) * 31);
  ctx.shadowColor = `hsl(${h},95%,70%)`; ctx.shadowBlur = 10 * k;
  facadeText(ctx, name, x0 + 0.45, 57, `700 ${px.toFixed(1)}px system-ui,sans-serif`, k > 0.3 ? `hsl(${h},95%,${lerp(90, 78, k)}%)` : '#fff');
  ctx.shadowBlur = 0;

  // status shown on the building itself
  const [cx, cy] = P(lot.door, FY, 20);
  if (bs.state === 'unreachable') { wy(lot.door - 0.5, lot.door + 0.5, 22, 32, '#e5484d', '#fff'); facadeText(ctx, 'TUTUP', lot.door - 0.42, 24.5, '700 6.5px system-ui,sans-serif', '#fff'); }
  if (bs.state === 'bad_key' || bs.state === 'locked') { // padlock
    ctx.fillStyle = '#f2b84b'; ctx.beginPath(); ctx.roundRect(cx - 5, cy - 3, 10, 9, 2); ctx.fill();
    ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy - 3, 3.4, Math.PI, 0); ctx.stroke(); ctx.fillStyle = '#7a5200'; g.dot(cx, cy + 1.5, 1.2);
  }
  if (bs.state === 'origin') for (const cxx of [lot.door - 1.0, lot.door + 1.0]) { // traffic cones: this frontend is not allowed in yet
    const [ax, ay] = P(cxx, 6.4); g.poly([[ax - 4, ay], [ax + 4, ay], [ax, ay - 12]], '#ff8a1f'); g.poly([[ax - 2.2, ay - 5], [ax + 2.2, ay - 5], [ax + 1.4, ay - 8], [ax - 1.4, ay - 8]], '#fff');
  }
  if (bs.state === 'checking') wy(x0, x1, (t * 38) % full, ((t * 38) % full) + 4, 'rgba(120,200,255,.35)'); // scanning light
  if (bs.scan > 0) wy(x0, x1, ((1 - bs.scan) * full), ((1 - bs.scan) * full) + 5, `rgba(120,255,200,${0.5 * bs.scan})`);

  // roof
  const rc = beaconColor(bs), blink = bs.state === 'unreachable' ? Math.sin(t * 3) > 0.4 : bs.state === 'online' ? 0.6 + 0.4 * Math.sin(t * 5) : Math.sin(t * 8) > 0;
  g.box(x0 + 0.45, 2.3, H, 0.16, 0.16, 36, shade(220, 10, lerp(45, 25, k)));
  const [bx, by] = P(x0 + 0.53, 2.38, H + 37);
  ctx.fillStyle = rc; ctx.globalAlpha = blink ? 1 : 0.25; g.dot(bx, by, 2.6); ctx.globalAlpha = 1; if (blink) glow(ctx, bx, by, 16, rc + 'aa');
  const rx = x0 + 2.4;
  if (lot.roof === 0) { g.box(rx, 1.6, H, 0.9, 0.9, 14, shade(25, 40, lerp(45, 28, k))); const [tx, ty] = P(rx + 0.45, 2.05, H + 14); ctx.fillStyle = `hsl(25,40%,${lerp(55, 35, k)}%)`; ctx.beginPath(); ctx.ellipse(tx, ty, 16, 8, 0, 0, 7); ctx.fill(); }
  else if (lot.roof === 1) for (let i = 0; i < 3; i++) g.poly([P(x0 + 1 + i * 0.9, 1.2, H + 2), P(x0 + 1.8 + i * 0.9, 1.2, H + 2), P(x0 + 1.8 + i * 0.9, 2.4, H + 9), P(x0 + 1 + i * 0.9, 2.4, H + 9)], `hsl(215,60%,${lerp(40, 24, k)}%)`, '#cfd8e8');
  else if (lot.roof === 2) { g.poly([P(x0 + 0.9, 0.8, H + 0.5), P(x1 - 0.5, 0.8, H + 0.5), P(x1 - 0.5, 4.2, H + 0.5), P(x0 + 0.9, 4.2, H + 0.5)], `hsl(115,40%,${lerp(40, 22, k)}%)`); for (let i = 0; i < 4; i++) { const [tx, ty] = P(x0 + 1.2 + i * 0.7, 2 + (i % 2) * 1.3, H + 1); ctx.fillStyle = `hsl(125,45%,${lerp(34, 22, k)}%)`; g.dot(tx, ty - 5, 5); } }
  else if (lot.roof === 3) { const [hx, hy] = P(x0 + 2.1, 2.7, H); ctx.strokeStyle = `rgba(255,255,255,${lerp(0.9, 0.6, k)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(hx, hy, 24, 12, 0, 0, 7); ctx.stroke(); ctx.font = '700 11px system-ui'; ctx.fillStyle = ctx.strokeStyle; ctx.textAlign = 'center'; ctx.fillText('H', hx, hy + 4); ctx.textAlign = 'left'; }
  else for (let i = 0; i < 2; i++) g.box(x0 + 1.3 + i * 1.1, 1.4 + i * 0.8, H, 0.8, 0.7, 7, shade(210, 8, lerp(60, 30, k)));
  const [fx, fy] = P(x1 - 0.4, 0.7, H);
  ctx.strokeStyle = '#8a93a6'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 26); ctx.stroke(); // flag with the office initial
  const wave = Math.sin(t * 3 + lot.index) * 2.5; ctx.fillStyle = `hsl(${h},75%,${lerp(52, 42, k)}%)`; ctx.beginPath(); ctx.moveTo(fx, fy - 26); ctx.quadraticCurveTo(fx + 8, fy - 27 + wave, fx + 15, fy - 24 + wave); ctx.lineTo(fx + 15, fy - 15 + wave); ctx.quadraticCurveTo(fx + 8, fy - 17 + wave, fx, fy - 15); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '700 7px system-ui'; ctx.fillText((lot.office?.name ?? '?').slice(0, 1).toUpperCase(), fx + 5, fy - 18 + wave * 0.6);
  if (sc.near === lot && !sc.entering) { const [ax, ay] = P(lot.door, FY, 78 + Math.sin(t * 5) * 3); g.poly([[ax - 7, ay - 10], [ax + 7, ay - 10], [ax, ay]], `hsl(${h},90%,${lerp(55, 70, k)}%)`, '#fff'); } // bouncing "here" arrow
}

function drawVacant(g, lot, sc, t, pal) {
  const { ctx } = g, k = pal.k, x0 = lot.x0, x1 = x0 + BLD_W;
  g.poly([P(x0 - 0.2, 0.6), P(x1 + 0.2, 0.6), P(x1 + 0.2, FY), P(x0 - 0.2, FY)], pal.dirt);
  const post = shade(30, 10, lerp(40, 22, k));
  for (let x = x0 - 0.2; x <= x1 + 0.21; x += 0.8) { if (Math.abs(x - lot.door) < 0.85) continue; g.box(x, FY - 0.15, 0, 0.1, 0.1, 15, post); } // fence with an open gate
  ctx.strokeStyle = `hsl(30,10%,${lerp(55, 30, k)}%)`; ctx.lineWidth = 1.4;
  for (const z of [6, 12]) for (const [a, b] of [[x0 - 0.2, lot.door - 0.85], [lot.door + 0.85, x1 + 0.2]]) { ctx.beginPath(); ctx.moveTo(...P(a, FY - 0.1, z)); ctx.lineTo(...P(b, FY - 0.1, z)); ctx.stroke(); }
  g.box(x0 + 0.3, 1.2, 0, 0.8, 0.8, 9, shade(30, 50, lerp(45, 28, k))); g.box(x1 - 1.1, 1.8, 0, 0.7, 0.7, 12, shade(205, 20, lerp(50, 30, k)));
  g.box(lot.door - 1.6, 4.1, 0, 0.12, 0.12, 30, post); g.box(lot.door + 1.5, 4.1, 0, 0.12, 0.12, 30, post);
  g.poly([P(lot.door - 1.7, 4.1, 30), P(lot.door + 1.7, 4.1, 30), P(lot.door + 1.7, 4.1, 52), P(lot.door - 1.7, 4.1, 52)], `hsl(200,60%,${lerp(30, 20, k)}%)`, '#fff');
  const [sx, sy] = P(lot.door - 1.6, 4.1, 40);
  ctx.save(); ctx.transform(1, 0.5, 0, 1, sx, sy); ctx.fillStyle = '#fff'; ctx.font = '700 8px system-ui,sans-serif'; ctx.fillText('LAHAN KOSONG', 6, -3); ctx.font = '500 6.5px system-ui,sans-serif'; ctx.fillText('Bangun kantor baru', 6, 6); ctx.restore();
  const [hx, hy] = P(lot.door, 3.2, 74 + Math.sin(t * 2) * 4), pulse = 0.75 + 0.25 * Math.sin(t * 3); // glowing "+" hologram
  glow(ctx, hx, hy, 34, `rgba(80,220,255,${0.5 * pulse})`);
  ctx.strokeStyle = `rgba(150,240,255,${pulse})`; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(hx, hy, 13, 0, 7); ctx.moveTo(hx - 6, hy); ctx.lineTo(hx + 6, hy); ctx.moveTo(hx, hy - 6); ctx.lineTo(hx, hy + 6); ctx.stroke();
  if (sc.near === lot && !sc.entering) { const [ax, ay] = P(lot.door, FY, 56 + Math.sin(t * 5) * 3); g.poly([[ax - 7, ay - 10], [ax + 7, ay - 10], [ax, ay]], '#7ee8ff', '#fff'); }
}

// ------------------------------------------------------------------------------------------------------------- props
function planter(g, x, y, t, pal) {
  g.box(x - 0.3, y - 0.3, 0, 0.6, 0.6, 8, shade(14, 40, lerp(40, 24, pal.k)));
  const [cx, cy] = P(x, y), sw = Math.sin(t * 1.5 + x) * 1.2;
  [[0, -16, 8, 'hsl(135,45%,36%)'], [-5, -21, 6, 'hsl(140,48%,44%)'], [5, -20, 6.5, 'hsl(130,45%,40%)']].forEach(([dx, dy, r, f]) => { g.ctx.fillStyle = f; g.dot(cx + dx + sw * (-dy / 20), cy + dy, r); });
}
function lamp(g, x, y, pal) {
  g.box(x - 0.07, y - 0.07, 0, 0.14, 0.14, 68, shade(220, 10, lerp(40, 22, pal.k)));
  g.box(x - 0.27, y - 0.12, 68, 0.55, 0.24, 3, shade(40, 30, lerp(50, 72, pal.k)));
  if (pal.k < 0.08) return;
  const [hx, hy] = P(x, y, 66), [px, py] = P(x, y);
  glow(g.ctx, hx, hy, 75, `rgba(255,214,140,${0.55 * pal.k})`);
  g.ctx.fillStyle = `rgba(255,214,140,${0.1 * pal.k})`; g.ctx.beginPath(); g.ctx.ellipse(px, py, 95, 46, 0, 0, 7); g.ctx.fill();
}
function tree(g, x, y, t, pal) {
  g.box(x - 0.12, y - 0.12, 0, 0.24, 0.24, 16, shade(25, 40, lerp(32, 18, pal.k)));
  const [cx, cy] = P(x, y), sw = Math.sin(t * 1.2 + x * 1.7) * 2;
  [[0, -32, 15, 112], [-9, -24, 11, 120], [9, -25, 12, 105]].forEach(([dx, dy, r, hh]) => { g.ctx.fillStyle = `hsl(${hh},${lerp(45, 28, pal.k)}%,${lerp(36, 17, pal.k)}%)`; g.dot(cx + dx + sw * (-dy / 30), cy + dy, r); });
}
function car(g, x, y, c, pal, calm) {
  const hue = c.hue, k = pal.k;
  g.box(x, y, 3, 2.3, 1, 7, shade(hue, 70, lerp(48, 30, k)));
  g.box(x + 0.5, y + 0.05, 10, 1.2, 0.9, 6, shade(200, 35, lerp(80, 30, k)));
  g.ctx.fillStyle = '#111'; [x + 0.35, x + 1.75].forEach((wx) => { const [a, b] = P(wx, y + 1, 3); g.dot(a, b, 3.6); });
  if (k > 0.2) { // night: headlights in front, tail lights behind
    const front = c.dir > 0 ? x + 2.3 : x, col = c.dir > 0 ? `rgba(255,240,190,${0.65 * k})` : `rgba(255,60,60,${0.55 * k})`;
    if (c.dir > 0) [0.3, 0.75].forEach((dy) => { const [a, b] = P(front, y + dy, 8); glow(g.ctx, a, b, 36, col); });
    else [0.3, 0.75].forEach((dy) => { const [a, b] = P(x + 2.3, y + dy, 8); glow(g.ctx, a, b, 18, col); });
  }
}

const asChar = (o, look, pose, label, seed) => ({ x: o.x, y: o.y, fx: o.fx ?? 1, front: o.front ?? 1, pose, goal: null, alpha: o.alpha ?? 1, seed, cel: 0, short: label, ...LOOKS[look % LOOKS.length] });

/**
 * scene = { world, k, calm, view:{x0,x1}, states: Map(id -> {state, open, build, scan}), player:{x,y,fx,front,moving,alpha,look},
 *           npcs, near, entering }.   Call after setting the canvas transform for the world.
 */
export function drawCity(g, sc, t) {
  const pal = palette(sc.k), { world } = sc;
  drawGround(g, sc, pal);
  for (const lot of world.lots) { // buildings first (they are behind everything on the street), left to right
    const sx0 = (lot.x0 - FY) * 32, sx1 = (lot.x0 + BLD_W) * 32;
    if (sx1 < sc.view.x0 - 80 || sx0 > sc.view.x1 + 80) continue;
    if (lot.kind === 'vacant') drawVacant(g, lot, sc, t, pal);
    else drawOffice(g, lot, sc.states.get(lot.id) ?? { state: 'checking', open: 0, build: 1, scan: 0 }, sc, t, pal);
  }
  const items = [];
  for (const o of world.obstacles) if (visible(sc, o.x, o.y)) items.push({ z: o.x + o.y, f: () => (o.kind === 'lamp' ? lamp(g, o.x, o.y, pal) : planter(g, o.x, o.y, t, pal)) });
  for (let x = Math.floor(sc.view.x0 / 32 / 2) * 2 - 6; x < world.width + 3; x += 2.6) { // park trees across the road
    const tx = x + ((Math.floor(x * 7) % 5) - 2) * 0.2, ty = 13.2;
    if (visible(sc, tx, ty, 120)) items.push({ z: tx + ty, f: () => tree(g, tx, ty, t, pal) });
  }
  sc.npcs.forEach((n, i) => { if (visible(sc, n.x, n.y)) items.push({ z: n.x + n.y + 0.12, f: () => drawCharacter(g, asChar({ ...n, fx: n.dir, front: n.dir > 0 ? 1 : 0 }, n.look + 1, n.walking ? 'walk' : 'stand', '', i * 1.9), 'idle', false, t, '', { noLabel: true }) }); });
  const p = sc.player;
  items.push({ z: p.x + p.y + 0.12, f: () => drawCharacter(g, asChar(p, p.look, p.moving ? 'walk' : 'stand', 'Anda', 0.5), 'idle', false, t, '') });
  if (!sc.calm) for (const c of CARS) { const cx = carX(world, c, t); if (visible(sc, cx, c.y, 200)) items.push({ z: cx + c.y + 1.2, f: () => car(g, cx, c.y, c, pal, sc.calm) }); }
  items.sort((a, b) => a.z - b.z).forEach((o) => o.f());
}
