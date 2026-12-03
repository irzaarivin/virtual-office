import { Gfx } from './iso.js';
import { BOUNDS, drawEntrance, drawSky, guardAnchor } from './render/entrance.js';
import { Guard, LINES } from './guard.js';
import { OfficeStore } from './offices.js';
import { createApi } from './api.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene'), ctx = canvas.getContext('2d'), g = new Gfx(ctx);
const form = $('loginForm'), say = $('say'), sayText = $('sayText'), live = $('sayLive'), msg = $('msg'), go = $('go'), fade = $('fade');

// Which office are we standing in front of?
const offices = new OfficeStore();
const params = new URLSearchParams(location.search);
const site = offices.get(params.get('o'));
if (!site) location.replace('index.html');
const api = site && createApi({ office: site, getToken: () => offices.getSession(site.id)?.token });
const toOffice = () => location.replace('office.html?o=' + encodeURIComponent(site.id));
if (site) { document.title = `Masuk · ${site.name}`; $('officeName').textContent = site.name; }

const hour = new Date().getHours();
const night = params.get('time') === 'night' ? true : params.get('time') === 'day' ? false : hour >= 18 || hour < 5; // evening scene after dark
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const guard = new Guard();
const scene = { guard, door: 0, night, calm: reduced, officeName: site?.name };
let doorTarget = 0, enter = 0, entering = false, lockTimer = 0, retryTimer = 0, dpr = 1;
const now = () => performance.now() / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const speak = (text) => { guard.say(text); live.textContent = text; };
const setBusy = (b) => { go.disabled = b; form.elements.username.disabled = b; form.elements.password.disabled = b; };

// ---- what the guard does ---------------------------------------------------------------------------------------
function denied() {
  guard.setMode('denied', now());
  speak(LINES.denied); msg.textContent = 'ID atau kata sandi tidak cocok.';
  form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
  form.elements.password.value = ''; setBusy(false); form.elements.password.focus();
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => { if (guard.mode === 'denied') { guard.setMode('idle', now()); speak(LINES.retry); } }, 3500);
}
function locked(seconds) {
  const end = Date.now() + seconds * 1000;
  guard.setMode('locked', now()); setBusy(true); msg.textContent = '';
  clearInterval(lockTimer);
  const tick = () => {
    const left = Math.ceil((end - Date.now()) / 1000);
    if (left <= 0) { clearInterval(lockTimer); setBusy(false); guard.setMode('idle', now()); speak(LINES.retry); form.elements.password.focus(); return; }
    guard.set(LINES.locked(left)); if (left % 15 === 0 || left === seconds) live.textContent = LINES.locked(left);
  };
  tick(); lockTimer = setInterval(tick, 1000);
}
function granted(user) {
  guard.setMode('granted', now()); doorTarget = 1; speak(LINES.granted(user)); msg.textContent = '';
  setTimeout(() => { entering = true; fade.classList.add('on'); }, reduced ? 500 : 2000); // walk through the door, fade out
  setTimeout(toOffice, reduced ? 900 : 3400);
}
/** Problems that are about the OFFICE (not the person): wrong key, unreachable, frontend not allowed. */
function officeProblem(e) {
  guard.setMode('setup', now());
  speak(e.code === 'bad_key' ? LINES.badKey : e.code === 'bad_origin' ? LINES.origin : LINES.offline);
  msg.textContent = e.message; setBusy(e.code !== 'unreachable'); // unreachable may be temporary: let them retry
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (entering || go.disabled) return;
  const username = form.elements.username.value.trim(), password = form.elements.password.value;
  msg.textContent = ''; clearTimeout(retryTimer); setBusy(true);
  guard.setMode('checking', now()); speak(LINES.checking);
  try {
    const [data] = await Promise.all([api.request('POST', '/auth/login', { username, password }), sleep(reduced ? 200 : 1100)]);
    offices.setSession(site.id, { token: data.token, username: data.username });
    granted(data.username);
  } catch (e) {
    await sleep(reduced ? 0 : 600);
    if (e.status === 429 || e.data?.retryAfter) locked(e.data?.retryAfter || 60);
    else if (e.code === 'bad_credentials' || (e.status === 401 && !e.code)) denied();
    else officeProblem(e);
  }
});

$('toggle').addEventListener('click', () => {
  const p = form.elements.password, show = p.type === 'password';
  p.type = show ? 'text' : 'password'; $('toggle').setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
});

if (site) (async function init() {
  try {
    const s = await api.request('GET', '/auth/status');
    if (s.authenticated) { toOffice(); return; } // the badge from this tab is still valid
    if (s.setupRequired) { guard.setMode('setup', now()); speak(LINES.setup); setBusy(true); return; }
    if (s.name) $('officeName').textContent = s.name;
  } catch (e) { officeProblem(e); return; }
  speak(LINES.welcome(hour, site.name)); form.elements.username.focus();
})();

// ---- drawing ---------------------------------------------------------------------------------------------------
const ease = (x) => x * x * (3 - 2 * x);
function layout() {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = form.getBoundingClientRect(), wide = w >= 900;
  const availW = wide ? Math.max(300, r.left - 24) : w, availH = wide ? h : Math.max(240, r.top - 8);
  const bw = BOUNDS.x1 - BOUNDS.x0, bh = BOUNDS.y1 - BOUNDS.y0;
  const z = Math.min(availW / (bw + 40), availH / (bh + 30));
  return { w, h, z, x: availW / 2 - (BOUNDS.x0 + BOUNDS.x1) / 2 * z, y: availH / 2 - (BOUNDS.y0 + BOUNDS.y1) / 2 * z };
}

let last = 0;
function frame(ms) {
  const t = ms / 1000, dt = Math.min(0.05, t - (last || t));
  last = t;
  scene.door += (doorTarget - scene.door) * Math.min(1, dt * 3.2);
  if (entering) enter = Math.min(1, enter + dt / (reduced ? 0.4 : 1.4));
  guard.update(dt);

  dpr = Math.min(2, devicePixelRatio || 1);
  const L = layout();
  if (canvas.width !== Math.round(L.w * dpr) || canvas.height !== Math.round(L.h * dpr)) { canvas.width = Math.round(L.w * dpr); canvas.height = Math.round(L.h * dpr); }
  const e = ease(enter), z = L.z * (1 + 1.8 * e);
  const vx = L.x + (L.w / 2 - 32 * z - L.x) * e, vy = L.y + (L.h / 2 - 152 * z - L.y) * e; // zoom into the doorway
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky(ctx, L.w, L.h, night, t);
  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * vx, dpr * vy);
  drawEntrance(g, scene, t);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vg = ctx.createRadialGradient(L.w / 2, L.h / 2, Math.min(L.w, L.h) * 0.35, L.w / 2, L.h / 2, Math.max(L.w, L.h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, night ? 'rgba(0,0,10,.5)' : 'rgba(0,0,20,.22)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, L.w, L.h);

  say.hidden = !guard.text || entering; // speech bubble follows the guard's head
  if (!say.hidden) {
    sayText.textContent = guard.text;
    const [ax, ay] = guardAnchor(guard, t), half = say.offsetWidth / 2;
    say.style.left = Math.min(L.w - half - 8, Math.max(half + 8, ax * z + vx)) + 'px';
    say.style.top = Math.max(say.offsetHeight + 8, ay * z + vy - 6) + 'px';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
