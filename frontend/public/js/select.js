import { $, el } from './dom.js';
import { OfficeStore, parseConnectLink, cleanOffice } from './offices.js';
import { probeOffice } from './api.js';
import { drawSky } from './render/entrance.js';

const store = new OfficeStore();
const STATE = {
  checking: ['#8b90a5', 'Memeriksa…'], online: ['#2ecc71', 'Tersedia'], bad_key: ['#f2b84b', 'Kunci tidak cocok'], origin: ['#f2b84b', 'Alamat frontend ini belum diizinkan'],
  locked: ['#f2b84b', 'Terkunci sementara'], unreachable: ['#e5484d', 'Tidak terjangkau'],
};
const results = new Map(); // office id -> probe result
const dlg = $('officeDlg'), form = $('officeForm');
let editing = null;

/** An https page may not call an http server (the browser blocks it), except localhost. */
const mixedContent = (o) => location.protocol === 'https:' && o.url.startsWith('http:') && !/^http:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(o.url);
async function check(o) {
  results.set(o.id, { state: 'checking' }); render();
  results.set(o.id, mixedContent(o) ? { state: 'unreachable', detail: 'Halaman ini HTTPS, jadi browser memblokir server HTTP. Pakai HTTPS untuk kantor ini.' } : await probeOffice(o));
  render();
}

function card(o) {
  const r = results.get(o.id) ?? { state: 'checking' }, [color, label] = STATE[r.state] ?? STATE.checking, dot = el('i');
  dot.style.background = color;
  const note = r.state === 'online' ? (r.setupRequired ? ' · belum ada akun' : r.authenticated ? ' · sesi aktif di tab ini' : '') : r.detail ? ` · ${r.detail}` : '';
  const enter = el('button', { class: 'primary', text: 'Masuk', onclick: () => { location.href = 'login.html?o=' + encodeURIComponent(o.id); } }); // the guard explains any problem
  return el('article', { class: 'card' },
    el('div', { class: 'icon', 'aria-hidden': 'true', text: '🏢' }),
    el('div', {}, el('h2', { text: o.name }), el('div', { class: 'url', text: o.url })),
    el('div', {}),
    el('div', { class: 'state' }, dot, el('span', { text: label + note })),
    el('div', { class: 'acts' }, enter,
      el('button', { text: 'Periksa lagi', onclick: () => check(o) }),
      el('button', { text: 'Ubah', onclick: () => openDialog(o) }),
      el('button', { class: 'danger', text: 'Hapus', onclick: () => { if (confirm(`Hapus kantor “${o.name}” dari daftar ini? (Server tidak terpengaruh.)`)) { store.remove(o.id); render(); } } })));
}

function render() {
  const list = store.list();
  const empty = el('div', { class: 'empty' }, el('strong', { text: 'Belum ada kantor.' }),
    el('ol', {}, el('li', { text: 'Jalankan backend (folder backend: npm start).' }), el('li', { text: 'Klik taut “Sambungkan” yang tercetak di konsolnya, atau klik Tambah Kantor lalu isi URL dan kunci kantor.' })));
  $('offices').replaceChildren(...(list.length ? list.map(card) : [empty]));
}

// ---- add / edit dialog ---------------------------------------------------------------------------------------------
function openDialog(office = null, prefill = null) {
  editing = office?.id ?? null;
  $('dlgTitle').textContent = office ? 'Ubah Kantor' : 'Tambah Kantor';
  const v = office ?? prefill ?? { name: '', url: 'http://localhost:3000', key: '' };
  $('oName').value = v.name; $('oUrl').value = v.url; $('oKey').value = v.key; $('oKey').type = 'password';
  $('oTest').textContent = ''; $('oErr').textContent = '';
  dlg.showModal();
  (v.key ? $('oSave') : $('oKey')).focus();
}
$('addOffice').addEventListener('click', () => openDialog());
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
    dlg.close(); render(); check(saved);
  } catch (e) { $('oErr').textContent = e.message; }
});

// ---- startup -------------------------------------------------------------------------------------------------------
render();
store.list().forEach(check);
const params = new URLSearchParams(location.search);
const pre = parseConnectLink(location.hash); // "Sambungkan" link printed by the backend: #connect=<name,url,key>
if (location.hash) history.replaceState(null, '', location.pathname + location.search); // the key must not linger in the address bar
if (pre) {
  const known = store.list().find((o) => o.url === pre.url);
  if (known) { $('banner').hidden = false; $('banner').textContent = `Kantor “${known.name}” sudah ada di daftar.`; }
  else openDialog(null, pre);
}
const bad = params.get('err') === 'key' && store.get(params.get('o'));
if (bad) { $('banner').hidden = false; $('banner').textContent = `Kunci untuk “${bad.name}” ditolak server. Perbarui kuncinya (mungkin sudah diganti).`; openDialog(bad); }

// ---- background: the same sky and skyline as the entrance ----------------------------------------------------------
const bg = $('bg'), ctx = bg.getContext('2d'), hour = new Date().getHours(), night = hour >= 18 || hour < 5;
function frame(ms) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = bg.clientWidth, h = bg.clientHeight;
  if (bg.width !== Math.round(w * dpr) || bg.height !== Math.round(h * dpr)) { bg.width = Math.round(w * dpr); bg.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky(ctx, w, h, night, ms / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
