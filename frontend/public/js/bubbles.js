import { el } from './dom.js';
import { renderMarkdown } from './markdown.js';
import { P } from './iso.js';

/**
 * Speech bubbles above the characters: the employee "tells" you Codex's last answer (or the error). They are HTML, not
 * canvas, so text stays crisp, selectable and formatted, and they follow the character through pan and zoom.
 * Shown while the employee waits (status completed / error); a new prompt removes the bubble.
 */
export function createBubbles({ layer, store, chars, camera, onOpen }) {
  const bubbles = new Map();
  const content = (e) => (e.status === 'completed' && e.lastReply ? { key: 'r' + e.lastReply.t, text: e.lastReply.text, error: false }
    : e.status === 'error' ? { key: 'e' + e.last.t, text: '⚠️ ' + e.last.msg, error: true } : null);

  function make(id) {
    const b = { id, key: '', open: false, dismissed: false, body: el('div', { class: 'bubble-body' }) };
    const tool = (text, label, fn) => el('button', { type: 'button', title: label, 'aria-label': label, text, onclick: (ev) => { ev.stopPropagation(); fn(); } });
    b.root = el('div', { class: 'bubble', role: 'group' }, el('div', { class: 'bubble-tools' }, tool('⤢', 'Buka di panel', () => onOpen?.(id)), tool('✕', 'Tutup balasan', () => { b.dismissed = true; })), b.body);
    b.root.addEventListener('click', (ev) => { if (ev.target.closest('a,button')) return; b.open = !b.open; b.root.classList.toggle('open', b.open); }); // click = expand / collapse
    layer.append(b.root);
    bubbles.set(id, b);
    return b;
  }

  return {
    update() {
      const live = new Set();
      for (const c of chars) {
        const e = store.get(c.id), t = e && !c.hidden ? content(e) : null;
        if (!t) continue;
        live.add(c.id);
        const b = bubbles.get(c.id) ?? make(c.id);
        if (b.key !== t.key) { // new reply: re-render, collapse, un-dismiss
          Object.assign(b, { key: t.key, dismissed: false, open: false });
          b.root.classList.remove('open'); b.root.classList.toggle('err', t.error);
          b.body.replaceChildren(renderMarkdown(t.text));
        }
        b.root.hidden = b.dismissed;
        if (b.dismissed) continue;
        const [gx, gy] = P(c.x, c.y), half = b.root.offsetWidth / 2;
        const minX = half + 6, maxX = Math.max(minX, layer.clientWidth - half - 6); // never an inverted range on narrow screens
        b.root.style.left = Math.min(maxX, Math.max(minX, gx * camera.z + camera.x)) + 'px';
        b.root.style.top = Math.max(b.root.offsetHeight + 4, (gy - 74) * camera.z + camera.y) + 'px'; // above the name pill and caption
        b.root.style.opacity = String(c.alpha);
        b.root.style.zIndex = b.open ? '60' : String(10 + Math.round(c.y * 2)); // nearer characters in front; an open bubble on top
      }
      for (const [id, b] of bubbles) if (!live.has(id)) { b.root.remove(); bubbles.delete(id); }
    },
  };
}
