import { STATUS_COLOR } from '../config.js';
import { P } from '../iso.js';

/** Draws one character plus its name pill and status bubble. `status` comes from the AgentStore. */
export function drawCharacter(g, c, status, selected, t, caption = '', opts = {}) {
  const { ctx } = g, s = status, sit = c.pose === 'sit', mv = c.pose === 'walk';
  let x = c.x, y = c.y;
  if (sit) { x += c.goal.dx * 0.1; y += c.goal.dy * 0.1; }
  const [gx, gy] = P(x, y), f = c.fx, hb = sit ? 8 : 10, ph = t * 11 + c.seed;
  const cel = s === 'completed' && c.cel > 0, jump = cel ? Math.abs(Math.sin(t * 9)) * 7 : 0;
  const bob = mv ? Math.abs(Math.sin(ph)) * 1.6 : Math.sin(t * 2 + c.seed) * 0.5;

  ctx.save(); ctx.translate(gx, gy); ctx.globalAlpha = c.alpha;
  ctx.fillStyle = 'rgba(0,0,0,.22)'; g.ell(0, 0, 9 - jump * 0.3, 4.5 - jump * 0.15);
  if (selected || s === 'error') {
    ctx.strokeStyle = s === 'error' ? `rgba(255,77,94,${0.5 + 0.4 * Math.sin(t * 8)})` : '#fff';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 13, 6.5, 0, 0, 7); ctx.stroke();
  }
  ctx.translate(s === 'error' ? Math.sin(t * 35) * 1.2 : 0, -jump);
  ctx.lineCap = 'round'; ctx.strokeStyle = '#2c3350'; ctx.lineWidth = 3.4;
  for (const k of [-1, 1]) { // legs
    const sw = mv ? Math.sin(ph) * k * 3.5 : 0;
    ctx.beginPath(); ctx.moveTo(k * 2.5, -hb);
    if (sit) { ctx.lineTo(k * 2.5 + f * 4, -hb + 3); ctx.lineTo(k * 2.5 + f * 4, -1); } else ctx.lineTo(k * 2.5 + sw, 0);
    ctx.stroke();
  }
  const sy = -hb - 11 - bob, hy = -hb - 19 - bob;
  ctx.fillStyle = c.shirt; ctx.beginPath(); ctx.roundRect(-5.5, -hb - 13 - bob, 11, 13, 4); ctx.fill();
  ctx.strokeStyle = c.shirt; ctx.lineWidth = 3.2;
  for (const k of [-1, 1]) { // arms: pose depends on status
    let hx = k * 7, hy2 = sy + 9;
    if (mv) { hx = k * 6.5; hy2 = sy + 8 + Math.sin(ph) * k * 2; }
    else if (cel) { hx = k * 8; hy2 = sy - 9 + Math.sin(t * 14 + k) * 2; }
    else if (s === 'error') { hx = k * 5; hy2 = hy - 1; }
    else if (s === 'thinking' && k === f) { hx = f * 3; hy2 = hy + 6; }
    else if (s === 'working' && sit) { hx = k * 4; hy2 = sy + 6 + Math.sin(t * 20 + k * 2) * 1.5; }
    ctx.beginPath(); ctx.moveTo(k * 5.5, sy); ctx.lineTo(hx, hy2); ctx.stroke();
    ctx.fillStyle = c.skin; g.dot(hx, hy2, 1.9);
  }
  if (c.style === 1) { ctx.fillStyle = c.hair; ctx.beginPath(); ctx.roundRect(-7, hy - 1, 14, c.front ? 9 : 12, 4); ctx.fill(); }
  ctx.fillStyle = c.skin; g.dot(0, hy, 6.5);
  ctx.fillStyle = c.style === 2 ? c.shirt : c.hair; ctx.beginPath(); ctx.arc(0, hy, 6.9, c.front ? Math.PI : 0, c.front ? 0 : 7); ctx.fill();
  if (c.style === 2 && c.front) g.ell(f * 4.5, hy - 1.5, 4.5, 1.5);
  if (c.style === 3) { ctx.fillStyle = c.hair; g.dot(0, hy - 8, 3); }
  if (c.front) { ctx.fillStyle = '#1b1e2d'; g.dot(f * 2.2 - 1.8, hy + 0.8, 1); g.dot(f * 2.2 + 1.8, hy + 0.8, 1); }
  ctx.restore();

  if (opts.noLabel) return; // pedestrians: just the body
  ctx.save(); ctx.translate(gx, gy); ctx.globalAlpha = c.alpha < 1 ? 0.75 : 1;
  ctx.font = '600 8.5px system-ui,sans-serif'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(c.short).width + 18; // name pill with status dot
  ctx.fillStyle = selected ? '#fff' : 'rgba(18,22,40,.84)'; ctx.beginPath(); ctx.roundRect(-w / 2, -52, w, 13, 6.5); ctx.fill();
  ctx.fillStyle = STATUS_COLOR[s] ?? '#8b90a5'; g.dot(-w / 2 + 7, -45.5, 2.8);
  ctx.fillStyle = selected ? '#111' : '#fff'; ctx.fillText(c.short, -w / 2 + 13, -45);
  ctx.globalAlpha = 1;
  if (caption) { // live activity caption: what this employee is doing right now
    ctx.font = '500 7.5px system-ui,sans-serif';
    const txt = caption.length > 30 ? caption.slice(0, 29) + '…' : caption, cw = ctx.measureText(txt).width + 12;
    ctx.fillStyle = 'rgba(18,22,40,.72)'; ctx.beginPath(); ctx.roundRect(-cw / 2, -66, cw, 11, 5.5); ctx.fill();
    ctx.fillStyle = '#e6e9f5'; ctx.textAlign = 'center'; ctx.fillText(txt, 0, -60.5);
  }
  const by = -84;
  if (s === 'thinking') {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-13, by - 7, 26, 14, 7); ctx.fill(); g.dot(-3, by + 10, 1.8);
    ctx.fillStyle = '#4c9aff'; for (let k = 0; k < 3; k++) { ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * 4 - k * 1.2)); g.dot(-6 + k * 6, by, 2); }
  } else if (s === 'error') {
    const p = 1 + Math.sin(t * 8) * 0.12;
    ctx.fillStyle = '#ff4d5e'; g.dot(0, by, 8 * p);
    ctx.fillStyle = '#fff'; ctx.font = '700 11px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', 0, by + 0.5);
  } else if (cel) { // confetti while celebrating; the reply itself is the HTML speech bubble (bubbles.js)
    ctx.fillStyle = '#ffd34d'; for (let k = 0; k < 6; k++) { const an = t * 3 + k * 1.05; g.dot(Math.cos(an) * 17, by + Math.sin(an) * 9, 1.8); }
  }
  ctx.restore();
}
