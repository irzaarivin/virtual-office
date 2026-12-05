import { $, el } from './dom.js';
import { OfficeStore, parseConnectLink, cleanOffice } from './offices.js';
import { probeOffice } from './api.js';
import { CityGame } from './city/game.js';

/** The office picker is a small playable district: walk to a building's door and enter. Everything here is page wiring; the game itself is city/game.js. */
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const store = new OfficeStore();
const STATE = {
  checking: ['#8b90a5', 'Memeriksa…'], online: ['#2ecc71', 'Buka'], bad_key: ['#f2b84b', 'Kunci tidak cocok'], origin: ['#f2b84b', 'Alamat frontend ini belum diizinkan'],
  locked: ['#f2b84b', 'Terkunci sementara'], unreachable: ['#e5484d', 'Tutup (tidak terjangkau)'],
};
const results = new Map(); // office id -> probe result
const dlg = $('officeDlg'), form = $('officeForm'), canvas = $('city');
let editing = null;

const hour = new Date().getHours(), savedNight = ls.get('vo.night');
const game = new CityGame({
  offices: store.list(), startAt: ls.get('vo.last'), look: Number(ls.get('vo.avatar')) || 0,
  night: savedNight == null ? hour >= 18 || hour < 5 : savedNight === '1',
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  onNear: () => { renderDock(); renderChips(); },
  onEnter: (o) => { ls.set('vo.last', o.id); location.href = 'login.html?o=' + encodeURIComponent(o.id); },
  onBuild: () => openDialog(),
});
const lotOf = (o) => game.world.lotById(o.id);
const stateOf = (o) => results.get(o.id) ?? { state: 'checking' };
/** An https page may not call an http server (the browser blocks it), except localhost. */
const mixedContent = (o) => location.protocol === 'https:' && o.url.startsWith('http:') && !/^http:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(o.url);

async function check(o) {
  results.set(o.id, { state: 'checking' }); game.setStatus(o.id, 'checking'); game.scan(o.id); refresh();
  const r = mixedContent(o) ? { state: 'unreachable', detail: 'Halaman ini HTTPS, jadi browser memblokir server HTTP. Pakai HTTPS untuk kantor ini.' } : await probeOffice(o);
  results.set(o.id, r); game.setStatus(o.id, r.state); refresh();
}
const refresh = () => { renderDock(); renderChips(); };

// ---- the dock: what you can do in front of a door -------------------------------------------------------------------
function renderDock() {
  const lot = game.near, dock = $('dock');
  if (!lot || game.entering) { dock.hidden = true; $('live').textContent = ''; return; }
  dock.hidden = false;
  if (lot.kind === 'vacant') {
    dock.replaceChildren(el('h2', { text: 'Lahan kosong' }), el('p', { class: 'sub', text: 'Bangun kantor baru: sambungkan satu server backend.' }),
      el('div', { class: 'acts' }, el('button', { class: 'primary', onclick: () => game.enter(lot) }, '＋ Bangun kantor', el('kbd', { text: 'E' }))));
    $('live').textContent = 'Di depan lahan kosong. Tekan E untuk membangun kantor baru.';
    return;
  }
  const o = lot.office, r = stateOf(o), [color, label] = STATE[r.state] ?? STATE.checking, dot = el('i');
  dot.style.background = color;
  const note = r.state === 'online' ? (r.setupRequired ? ' · belum ada akun' : r.authenticated ? ' · sesi aktif di tab ini' : '') : r.detail ? ` · ${r.detail}` : '';
  dock.replaceChildren(el('h2', { text: o.name }), el('div', { class: 'url', text: o.url }), el('div', { class: 'state' }, dot, el('span', { text: label + note })),
    el('div', { class: 'acts' },
      el('button', { class: 'primary', onclick: () => game.enter(lot) }, 'Masuk', el('kbd', { text: 'E' })),
      el('button', { text: 'Periksa', title: 'Periksa lagi apakah kantor ini buka', onclick: () => check(o) }),
      el('button', { text: 'Ubah', onclick: () => openDialog(o) }),
      el('button', { class: 'danger', text: 'Hapus', onclick: () => { if (confirm(`Hapus kantor “${o.name}” dari daftar ini? (Server tidak terpengaruh.)`)) removeOffice(o); } })));
  $('live').textContent = `Di depan ${o.name}: ${label}. Tekan E untuk masuk.`;
}

// ---- chips: fast travel and the accessible list ----------------------------------------------------------------------
function renderChips() {
  const list = store.list();
  $('chips').replaceChildren(...list.map((o) => {
    const dot = el('i'); dot.style.background = (STATE[stateOf(o).state] ?? STATE.checking)[0];
    const b = el('button', { class: 'chip', title: `Jalan ke ${o.name}`, onclick: () => { game.goToLot(lotOf(o)); canvas.focus({ preventScroll: true }); } }, dot, o.name);
    b.setAttribute('aria-current', String(game.near?.id === o.id));
    return b;
  }), (() => { const b = el('button', { class: 'chip add', text: '＋ Kantor baru', onclick: () => { game.goToLot(game.world.lots.at(-1)); canvas.focus({ preventScroll: true }); } }); b.setAttribute('aria-current', String(game.near?.kind === 'vacant')); return b; })());
}

function removeOffice(o) {
  store.remove(o.id); results.delete(o.id);
  game.setOffices(store.list()); refresh();
}

// ---- add / edit dialog ---------------------------------------------------------------------------------------------
function openDialog(office = null, prefill = null) {
  editing = office?.id ?? null;
  $('dlgTitle').textContent = office ? 'Ubah Kantor' : 'Tambah Kantor';
  const v = office ?? prefill ?? { name: '', url: 'http://localhost:3000', key: '' };
  $('oName').value = v.name; $('oUrl').value = v.url; $('oKey').value = v.key; $('oKey').type = 'password';
  $('oTest').textContent = ''; $('oErr').textContent = '';
  Object.keys(held).forEach((k) => game.key(k, false)); // do not keep walking while typing
  dlg.showModal();
  (v.key ? $('oSave') : $('oKey')).focus();
}
$('oCancel').addEventListener('click', () => dlg.close());
$('oToggle').addEventListener('click', () => { const k = $('oKey'); k.type = k.type === 'password' ? 'text' : 'password'; });
$('oProbe').addEventListener('click', async () => {
  $('oErr').textContent = '';
  try {
    const o = { id: 'test', ...cleanOffice(Object.fromEntries(new FormData(form))) };
    $('oTest').textContent = 'Menguji…';
    const r = await probeOffice(o);
    $('oTest').textContent = r.state === 'online' ? `✓ Tersambung ke “${r.name}”${r.setupRequired ? ' (belum ada akun: buat dengan npm run user)' : ''}` : `✗ ${STATE[r.state][1]}. ${r.detail ?? ''}`;
  } catch (e) { $('oTest').textContent = ''; $('oErr').textContent = e.message; }
});
form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  try {
    const data = Object.fromEntries(new FormData(form));
    const saved = editing ? store.update(editing, data) : store.add(data);
    dlg.close();
    game.setOffices(store.list(), { justAdded: editing ? null : saved.id }); // a new office is constructed in front of you
    if (!editing) game.goToLot(lotOf(saved));
    refresh(); check(saved);
  } catch (e) { $('oErr').textContent = e.message; }
});

// ---- controls ----------------------------------------------------------------------------------------------------------
const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };
const held = { left: 1, right: 1, up: 1, down: 1 };
const typing = () => dlg.open || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
addEventListener('keydown', (e) => {
  if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = KEYS[e.key];
  if (k) { game.key(k, true); e.preventDefault(); }
  else if (e.key === 'e' || e.key === 'E') game.interact();
  else if ((e.key === 'Enter' || e.key === ' ') && [document.body, canvas].includes(document.activeElement)) { game.interact(); e.preventDefault(); }
});
addEventListener('keyup', (e) => { const k = KEYS[e.key]; if (k) game.key(k, false); });
addEventListener('blur', () => Object.keys(held).forEach((k) => game.key(k, false)));

const rel = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
let down = false;
canvas.addEventListener('pointerdown', (e) => { canvas.focus({ preventScroll: true }); down = true; canvas.setPointerCapture?.(e.pointerId); game.pointer(...rel(e)); }); // click or tap = walk there; hold to keep steering
canvas.addEventListener('pointermove', (e) => { if (down) game.pointer(...rel(e)); });
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { down = false; });

addEventListener('pageshow', (e) => { if (e.persisted) { game.cancelEnter(); $('fade').style.opacity = '0'; } }); // coming back with the Back button
const dayBtn = $('btnDay'), setDayIcon = () => { dayBtn.textContent = game.night ? '☀️' : '🌙'; };
dayBtn.addEventListener('click', () => { game.setNight(!game.night); ls.set('vo.night', game.night ? '1' : '0'); setDayIcon(); });
$('btnLook').addEventListener('click', () => ls.set('vo.avatar', String(game.cycleLook())));
setDayIcon();
$('hint').textContent = matchMedia('(pointer: coarse)').matches ? 'Ketuk jalan atau gedung untuk berjalan · pintu terbuka saat Anda dekat' : '← ↑ → ↓ atau W A S D untuk berjalan · E untuk masuk · klik jalan atau gedung untuk berjalan ke sana';

// ---- startup -------------------------------------------------------------------------------------------------------------
const params = new URLSearchParams(location.search);
renderChips(); store.list().forEach(check);
const pre = parseConnectLink(location.hash); // "Sambungkan" link printed by the backend: #connect=<name,url,key>
if (location.hash) history.replaceState(null, '', location.pathname + location.search); // the key must not linger in the address bar
const banner = (text) => { $('banner').hidden = false; $('banner').textContent = text; setTimeout(() => { $('banner').hidden = true; }, 12000); };
if (pre) {
  const known = store.list().find((o) => o.url === pre.url);
  if (known) { banner(`Kantor “${known.name}” sudah ada di jalan ini.`); game.goToLot(lotOf(known)); } else openDialog(null, pre);
}
const bad = params.get('err') === 'key' && store.get(params.get('o'));
if (bad) { banner(`Kunci untuk “${bad.name}” ditolak server. Perbarui kuncinya (mungkin sudah diganti).`); openDialog(bad); }

const resize = () => { const dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); game.setViewport(w, h, dpr); };
new ResizeObserver(resize).observe(canvas); resize();
const ctx = canvas.getContext('2d');
let last = 0;
function frame(ms) {
  const t = ms / 1000, dt = Math.min(0.05, t - (last || t));
  last = t;
  game.update(dt, t); game.render(ctx, t);
  $('fade').style.opacity = String(game.fade);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
