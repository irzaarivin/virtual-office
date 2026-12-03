import { STATUSES, STATUS_COLOR, STATUS_LABEL } from './config.js';
import { $, el } from './dom.js';
import { openFolderPicker } from './folder-picker.js';
import { renderMarkdown } from './markdown.js';

const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' dtk lalu' : Math.round(s / 60) + ' mnt lalu'; };
const BUSY = new Set(['working', 'thinking']);
const SHORT = { working: 'bekerja', thinking: 'berpikir', idle: 'siap', completed: 'selesai', error: 'error', offline: 'libur' };
const WHO = { user: 'Anda', agent: 'Codex', error: 'Error', system: 'Sistem' };
const MODES = { live: ['#2ecc71', 'Terhubung'], connecting: ['#f2b84b', 'Menyambung…'], reconnecting: ['#f2b84b', 'Menyambung ulang…'], down: ['#ff4d5e', 'Tidak terhubung · mencoba lagi…'] };

/**
 * HUD, "Tambah Karyawan" dialog and the employee panel. The panel IS the session view: one employee = one Codex
 * session with its own history. All dynamic text goes through textContent (task and transcript text are untrusted).
 */
export function createUI({ store, office, client, onSelect, onLogout }) {
  const panel = $('panel'), addBtn = $('add'), dlg = $('addDlg'), form = $('addForm');
  let sel = null, pending = null, refs = null, connected = false, toastTimer = 0;

  const toast = (msg) => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 4500); };
  const guard = (fn) => async () => { try { await fn(); } catch (e) { toast(e.message); } };

  // ---- panel -------------------------------------------------------------------------------------------------
  /** One history line. Codex replies are rendered as formatted text; everything else stays plain. */
  const entry = (t) => (t.role === 'agent'
    ? el('div', { class: 'entry agent' }, el('b', { text: 'Codex' }), renderMarkdown(t.text, { copy: true }),
      el('button', { type: 'button', class: 'link', text: 'Salin balasan', onclick: () => navigator.clipboard?.writeText(t.text) }))
    : el('div', { class: 'entry ' + t.role }, el('b', { text: WHO[t.role] ?? t.role }), el('span', { class: 'plain', text: t.text })));

  function renderLog() {
    const e = sel && store.get(sel);
    if (!refs || !e) return;
    refs.log.replaceChildren(...(e.transcript ?? []).map(entry));
    if (!e.transcript) refs.log.textContent = 'Memuat riwayat…';
    refs.log.scrollTop = refs.log.scrollHeight;
  }

  function build() {
    panel.replaceChildren();
    const e = sel && store.get(sel);
    if (!e) { panel.hidden = true; refs = null; return; }
    panel.hidden = false;
    const ta = el('textarea', { id: 'pin', rows: '3', 'aria-label': 'Perintah untuk Codex' });
    const btn = (text, fn, cls = '', title = '') => el('button', { text, class: cls, title, onclick: guard(fn) });
    const send = btn('Kirim', async () => { const v = ta.value.trim(); if (!v) return; await client.prompt(e.id, v); ta.value = ''; }, 'primary', 'Ctrl+Enter');
    ta.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send.click(); } });
    refs = {
      badge: el('span', { class: 'badge' }), act: el('dd'), task: el('dd'), sess: el('dd'), log: el('div', { class: 'log', role: 'log' }), ta, send,
      stop: btn('Hentikan', () => client.stop(e.id), '', 'Batalkan pekerjaan yang sedang berjalan'),
      newS: btn('Sesi baru', () => client.newSession(e.id), '', 'Lupakan konteks percakapan, mulai sesi Codex baru'),
      leave: btn('Liburkan', () => client.leave(e.id), '', 'Tutup Codex dan keluarkan dari kantor'),
      recall: btn('Panggil kembali', () => client.recall(e.id), 'primary', 'Kembali ke kantor, melanjutkan sesi terakhir'),
      remove: btn('Berhentikan', async () => { if (confirm(`Berhentikan ${e.name}? Karyawan dan sesinya akan dihapus.`)) await client.remove(e.id); }, 'danger'),
    };
    panel.append(
      el('div', { class: 'r' }, el('b', { text: e.name }), el('span', { class: 'tools' },
        el('button', { 'aria-label': 'Perbesar panel', title: 'Perbesar / perkecil', text: '⤢', onclick: () => panel.classList.toggle('wide') }),
        el('button', { 'aria-label': 'Tutup panel', text: '✕', onclick: () => select(null) }))),
      e.role ? el('div', { class: 'lbl', text: e.role }) : '',
      refs.badge,
      el('dl', {}, el('dt', { text: 'Aktivitas' }), refs.act, el('dt', { text: 'Tugas' }), refs.task, el('dt', { text: 'Meja' }), el('dd', { text: office.desks[e.desk]?.label ?? '-' }),
        el('dt', { text: 'Folder' }), el('dd', { text: e.cwd }), el('dt', { text: 'Sesi Codex' }), refs.sess),
      el('div', { class: 'lbl', text: 'Riwayat sesi' }), refs.log, ta,
      el('div', { class: 'row' }, send, refs.stop, refs.recall),
      el('div', { class: 'row' }, refs.newS, refs.leave, refs.remove));
    renderLog(); refresh();
    const id = e.id;
    client.detail(id).then((d) => { if (store.get(id)) store.setTranscript(id, d.transcript); }).catch(() => {});
  }

  function refresh() {
    const e = sel && store.get(sel);
    if (!e || !refs) return;
    const off = e.status === 'offline', busy = BUSY.has(e.status);
    refs.badge.textContent = STATUS_LABEL[e.status]; refs.badge.style.background = STATUS_COLOR[e.status];
    refs.act.textContent = `${e.last.msg} · ${ago(e.last.t)}`; refs.task.textContent = e.task;
    refs.sess.textContent = e.threadId ? `${e.threadId.slice(0, 8)}… (perintah berikutnya melanjutkan sesi ini)` : 'Sesi baru (belum ada percakapan)';
    refs.ta.disabled = off;
    refs.ta.placeholder = off ? 'Sedang libur. Panggil kembali untuk memberi perintah.' : busy ? 'Sedang bekerja… (Hentikan untuk membatalkan)' : `Ketik perintah untuk ${e.name}… (Ctrl+Enter)`;
    refs.send.disabled = off || busy; refs.stop.disabled = !busy; refs.newS.disabled = off || busy; refs.leave.hidden = off; refs.recall.hidden = !off;
  }

  function select(id) {
    pending = null;
    if (id && !store.get(id)) pending = id; // just hired: wait for the server event
    sel = pending ? null : id;
    onSelect?.(sel);
    build();
  }

  // ---- HUD ---------------------------------------------------------------------------------------------------
  function drawHud() {
    const list = store.list(), n = {};
    list.forEach((e) => { if (e.status !== 'offline') n[e.status] = (n[e.status] || 0) + 1; });
    $('chips').replaceChildren(...STATUSES.filter((s) => n[s]).map((s) => { const i = el('i'); i.style.background = STATUS_COLOR[s]; return el('span', {}, i, `${n[s]} ${SHORT[s]}`); }));
    const off = list.filter((e) => e.status === 'offline');
    $('leave').hidden = !off.length;
    $('leaveList').replaceChildren(...off.map((e) => el('button', { text: e.name, onclick: () => select(e.id) })));
    const full = list.length >= client.capacity;
    addBtn.disabled = !connected || full;
    addBtn.title = !connected ? 'Backend belum terhubung' : full ? `Kantor penuh (maksimal ${client.capacity} karyawan)` : '';
    $('empty').hidden = !(connected && !list.length);
  }

  store.subscribe((ev) => {
    if (ev.type === 'added' && ev.id === pending) { select(ev.id); return; }
    if (ev.type === 'removed' && ev.id === sel) select(null);
    if (ev.type === 'added' || ev.type === 'removed') drawHud();
    if (ev.id === sel) { if (ev.type === 'transcript') renderLog(); else refresh(); }
  });

  // ---- "Tambah Karyawan" dialog -------------------------------------------------------------------------------
  $('logout').addEventListener('click', () => onLogout?.());
  addBtn.addEventListener('click', async () => {
    $('addErr').textContent = ''; form.reset(); dlg.showModal(); form.elements.name.focus();
    try {
      const w = await client.workspaces();
      $('folders').replaceChildren(...w.folders.map((f) => el('option', { value: f.value, label: f.label })));
      $('rootHint').textContent = `${w.restrict ? 'Hanya folder di dalam ' + w.roots.join(', ') + '. ' : 'Folder mana saja di komputer ini. '}Nama folder baru dibuat di ${w.roots[0]}.`;
    } catch { /* suggestions are optional */ }
  });
  $('addCancel').addEventListener('click', () => dlg.close());
  $('browse').addEventListener('click', async () => {
    const v = form.elements.cwd.value.trim();
    const chosen = await openFolderPicker(client, { start: /^(~|\/|[A-Za-z]:[\\/])/.test(v) ? v : '' });
    if (chosen) form.elements.cwd.value = chosen;
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ok = $('addOk'); ok.disabled = true; $('addErr').textContent = '';
    try { const e = await client.add(Object.fromEntries(new FormData(form))); dlg.close(); select(e.id); }
    catch (err) { $('addErr').textContent = err.message; }
    finally { ok.disabled = false; }
  });

  return {
    get selectedId() { return sel; },
    select, toast,
    tick() { drawHud(); refresh(); $('who').textContent = client.user ? `Masuk sebagai ${client.user} · ${client.name}` : client.name || ''; },
    setConnection(state, detail = '') {
      const [color, text] = MODES[state] ?? MODES.down, i = el('i');
      i.style.background = color; $('mode').replaceChildren(i, detail || text);
      connected = state === 'live'; drawHud();
    },
  };
}
