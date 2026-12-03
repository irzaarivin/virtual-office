import { el } from './dom.js';

/**
 * Folder browser. The page cannot learn real paths from the browser's own file dialog, so this walks the
 * HOST's folders through GET /api/fs. Resolves to the chosen absolute path, or null when cancelled.
 */
export function openFolderPicker(client, { start = '' } = {}) {
  return new Promise((resolve) => {
    let cur = null, picked = null, showHidden = false;
    const pathEl = el('code', { class: 'fs-path' }), note = el('p', { class: 'fs-note', role: 'alert' }), list = el('ul', { class: 'fs-list' }), quick = el('div', { class: 'row' });
    const hiddenBox = el('input', { type: 'checkbox' });
    const pick = el('button', { type: 'button', class: 'primary', text: 'Pilih folder ini' });
    const dlg = el('dialog', { class: 'picker', 'aria-label': 'Pilih folder kerja' },
      el('h2', { text: 'Pilih folder kerja' }), pathEl, quick, list, note,
      el('label', { class: 'fs-hid' }, hiddenBox, ' tampilkan folder tersembunyi'),
      el('div', { class: 'row' }, el('button', { type: 'button', text: 'Batal', onclick: () => dlg.close() }), pick));

    const row = (icon, label, p) => el('li', {}, el('button', { type: 'button', class: 'fs-row', text: `${icon} ${label}`, onclick: () => load(p) }));
    function render() {
      pathEl.textContent = cur.path;
      quick.replaceChildren(el('button', { type: 'button', text: '🏠 Home', onclick: () => load(cur.home) }),
        ...cur.roots.slice(0, 1).map((r) => el('button', { type: 'button', text: '📁 Workspaces', title: r, onclick: () => load(r) })));
      const rows = [];
      if (cur.parent) rows.push(row('⬆', '.. (naik satu tingkat)', cur.parent));
      for (const e of cur.entries) if (showHidden || !e.hidden) rows.push(row('📁', e.name, e.path));
      list.replaceChildren(...rows);
      if (!rows.length) list.append(el('li', { class: 'fs-empty', text: '(tidak ada sub-folder)' }));
      pick.disabled = !cur.selectable.ok;
      note.textContent = cur.selectable.ok ? (cur.truncated ? 'Daftar dipotong: hanya 500 folder pertama.' : '') : cur.selectable.reason;
      list.scrollTop = 0;
    }
    async function load(p) {
      try { cur = await client.fs(p); render(); }
      catch (e) { if (!cur && p) return load(''); note.textContent = e.message; } // bad start path: fall back to home
    }
    pick.addEventListener('click', () => { picked = cur.path; dlg.close(); });
    hiddenBox.addEventListener('change', () => { showHidden = hiddenBox.checked; if (cur) render(); });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(picked); });
    document.body.append(dlg);
    dlg.showModal();
    load(start);
  });
}
