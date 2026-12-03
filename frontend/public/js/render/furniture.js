import { P, shade as C } from '../iso.js';

function drawPlant(g, x, y) {
  g.box(x + 0.28, y + 0.28, 0, 0.44, 0.44, 7, C(14, 55, 45));
  const [cx, cy] = P(x + 0.5, y + 0.5);
  [[0, -16, 8, 'hsl(135,45%,38%)'], [-5, -21, 6, 'hsl(140,48%,45%)'], [5, -20, 6.5, 'hsl(130,45%,42%)'], [0, -26, 5.5, 'hsl(145,50%,50%)']]
    .forEach(([dx, dy, r, f]) => { g.ctx.fillStyle = f; g.dot(cx + dx, cy + dy, r); });
}

/** One workstation. The monitor mirrors the agent's status, so you can read state off the desks too. */
function drawDesk(g, d, status, t) {
  const { ctx } = g, x = d.x, y = d.y, mx = x + 0.3, my = y + 0.32, mw = 0.8, mz = 16;
  g.box(x + 0.05, y + 0.05, 0, 1.9, 0.85, 13, C(27, 42, 48));
  g.box(x + 0.5, y + 0.3, 13, 0.3, 0.2, 3, C(220, 12, 28));
  g.box(mx, my, mz, mw, 0.07, 10, C(220, 10, 22));
  const q = (u, v) => P(mx + u * mw, my + 0.07, mz + v * 10); // point on the monitor's visible face
  const bg = { working: '#0b3a31', thinking: '#102a52', idle: '#2b3252', completed: '#0f4a2c', error: Math.sin(t * 14) > 0 ? '#8c1424' : '#4a0d16', offline: '#0d0f17' }[status] ?? '#0d0f17';
  g.poly([q(0.07, 0.1), q(0.93, 0.1), q(0.93, 0.9), q(0.07, 0.9)], bg);
  ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.strokeStyle = '#5dffc4';
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
  if (status === 'working') for (let k = 0; k < 4; k++) line(q(0.15, 0.8 - k * 0.2), q(0.3 + 0.55 * Math.abs(Math.sin(t * 1.3 + k * 1.9)), 0.8 - k * 0.2));
  else if (status === 'thinking') { ctx.fillStyle = '#8fc0ff'; for (let k = 0; k < 3; k++) { ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * 3 - k)); g.dot(...q(0.3 + k * 0.2, 0.5), 1.3); } ctx.globalAlpha = 1; }
  else if (status === 'completed') { ctx.strokeStyle = '#8affc0'; ctx.beginPath(); ctx.moveTo(...q(0.3, 0.5)); ctx.lineTo(...q(0.45, 0.3)); ctx.lineTo(...q(0.72, 0.75)); ctx.stroke(); }
  else if (status === 'error') { ctx.strokeStyle = '#ffd0d4'; line(q(0.3, 0.3), q(0.7, 0.7)); line(q(0.7, 0.3), q(0.3, 0.7)); }
  else if (status === 'idle') { ctx.strokeStyle = '#5a6490'; line(q(0.2, 0.5), q(0.5, 0.5)); }
  g.box(x + 0.35, y + 0.55, 13, 0.8, 0.25, 1.3, C(220, 8, 82)); // keyboard
  g.box(x + 1.45, y + 0.35, 13, 0.25, 0.25, 4, C(10, 60, 60)); // mug
  g.box(x + 1.1, y + 0.12, 13, 0.3, 0.3, 0.8, C(0, 0, 95)); // papers
}

/**
 * Depth-sorted furniture as [{ z, f(g, t) }]. z is the tile-centre depth (x + y); characters use the
 * same scale, so everything can be merged and sorted back-to-front each frame.
 * deskStatus(i) returns the status shown on desk i's monitor.
 */
export function buildFurniture(office, deskStatus) {
  const objs = [];
  const add = (z, f) => objs.push({ z, f });
  const chair = (x, y, hue) => add(x + y + 0.9, (g) => { g.box(x + 0.4, y + 0.4, 0, 0.2, 0.2, 4, C(0, 0, 25)); g.box(x + 0.18, y + 0.18, 4, 0.64, 0.64, 3, C(hue, 45, 45)); });

  office.desks.forEach((d, i) => { add(d.x + d.y + 1.5, (g, t) => drawDesk(g, d, deskStatus(i), t)); chair(d.seat[0], d.seat[1], 215); });
  office.meetingChairs.forEach(([x, y]) => chair(x, y, 12));
  add(15, (g) => { g.box(11.05, 2.05, 0, 1.9, 1.9, 9, C(28, 40, 52)); g.box(11.5, 2.5, 9, 0.5, 0.4, 0.5, C(0, 0, 95)); }); // meeting table
  [8, 9, 10].forEach((j) => add(j + 1, (g) => { g.box(0.05, j, 0, 0.95, 1, 7, C(8, 48, 46)); g.box(0.05, j, 7, 0.28, 1, 9, C(8, 48, 40)); })); // sofa, one slice per seat
  add(12, (g) => { g.box(2.1, 9.1, 0, 0.8, 0.8, 6, C(25, 35, 45)); g.box(2.4, 9.4, 6, 0.2, 0.2, 2.5, C(0, 0, 92)); }); // coffee table
  add(19, (g) => { g.box(12.2, 6.2, 0, 0.6, 0.6, 15, C(0, 0, 32)); g.box(12.25, 6.25, 15, 0.5, 0.5, 3, C(0, 0, 45)); }); // coffee machine
  office.plants.forEach(([x, y]) => add(x + y + 1, (g) => drawPlant(g, x, y)));
  add(11.5, (g) => { // bookshelf
    g.box(10.05, 0, 0, 1.9, 0.5, 46, C(28, 38, 38));
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) {
      const u = 10.12 + i * 0.2, z = 8 + r * 13;
      g.poly([P(u, 0.5, z), P(u + 0.15, 0.5, z), P(u + 0.15, 0.5, z + 10), P(u, 0.5, z + 10)], `hsl(${(i * 53 + r * 97) % 360},55%,58%)`);
    }
  });
  return objs;
}
