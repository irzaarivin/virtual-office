import { BOUNDS, LOOKS } from './config.js';
import { Gfx } from './iso.js';
import { createOffice } from './office-map.js';
import { AgentStore } from './agent-store.js';
import { OfficeStore } from './offices.js';
import { createApi } from './api.js';
import { createClient } from './client.js';
import { createCharacter, updateCharacter } from './behavior.js';
import { Camera } from './camera.js';
import { bindCanvasInput } from './input.js';
import { buildFurniture } from './render/furniture.js';
import { renderFrame, hitTest } from './render/scene.js';
import { createBubbles } from './bubbles.js';
import { createUI } from './ui.js';

// Which office (backend) are we in? ?o=<id> from the picker; without a session we go back to the guard.
const offices = new OfficeStore();
const params = new URLSearchParams(location.search);
const site = offices.get(params.get('o'));
if (!site) location.replace('index.html');
else if (!offices.getSession(site.id)) location.replace('login.html?o=' + encodeURIComponent(site.id));
else start(site);

function start(site) {
  document.title = `${site.name} · Virtual Office`;
  const canvas = document.getElementById('c');
  const g = new Gfx(canvas.getContext('2d'));
  const office = createOffice();
  const store = new AgentStore();
  const chars = []; // one per employee; created when an employee appears, removed after walking out

  const toLogin = () => location.replace('login.html?o=' + encodeURIComponent(site.id));
  const onAuthLost = (e) => {
    if (e.code === 'bad_key') location.replace(`index.html?o=${encodeURIComponent(site.id)}&err=key`);
    else { offices.clearSession(site.id); toLogin(); }
  };
  const api = createApi({ office: site, getToken: () => offices.getSession(site.id)?.token });
  let ui;
  const client = createClient(store, { api, office: site, onState: (s) => ui.setConnection(s), onAuthLost });
  const onLogout = async () => { await client.logout(); client.close(); offices.clearSession(site.id); toLogin(); };
  ui = createUI({ store, office, client, onSelect: () => {}, onLogout });

  // Characters follow the roster. They never decide status: behavior.js reads it from the store.
  store.subscribe((ev) => {
    if (ev.type !== 'added' || chars.some((c) => c.id === ev.id)) return;
    const e = store.get(ev.id), desk = office.desks[e.desk];
    if (desk) chars.push(createCharacter(e, desk, LOOKS[e.desk % LOOKS.length]));
  });

  const statusOf = (id) => store.get(id)?.status ?? 'offline';
  const captionOf = (id) => {
    const e = store.get(id);
    if (!e || e.status === 'offline') return '';
    return e.status === 'idle' ? 'Menunggu perintah' : e.status === 'completed' ? 'Selesai · menunggu perintah' : e.last.msg;
  };
  const furniture = buildFurniture(office, (i) => store.list().find((e) => e.desk === i)?.status ?? 'offline');
  const env = { office, chars, store };

  const camera = new Camera(BOUNDS);
  let dpr = 1;
  const resize = () => { dpr = Math.min(2, devicePixelRatio || 1); const w = canvas.clientWidth, h = canvas.clientHeight; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); camera.resize(w, h); };
  new ResizeObserver(resize).observe(canvas);
  resize();

  const bubbles = createBubbles({ layer: document.getElementById('bubbles'), store, chars, camera, onOpen: (id) => ui.select(id) });
  bindCanvasInput(canvas, camera, { onTap: (mx, my) => ui.select(hitTest(camera, chars, mx, my)?.id ?? null) });
  const zoomCentre = (f) => camera.zoomAt(f, camera.cw / 2, camera.ch / 2);
  document.getElementById('zi').onclick = () => zoomCentre(1.25);
  document.getElementById('zo').onclick = () => zoomCentre(0.8);
  document.getElementById('zr').onclick = () => camera.fit();
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'Escape') ui.select(null); else if (e.key === '+' || e.key === '=') zoomCentre(1.25); else if (e.key === '-') zoomCentre(0.8); else if (e.key === '0') camera.fit();
  });

  // Connect (and keep trying while the office is unreachable). The office stays empty until someone is hired.
  ui.setConnection('connecting');
  (async () => {
    for (;;) {
      try { await client.connect(); return; }
      catch (e) { if (e.code === 'no_session' || e.code === 'bad_key') return; ui.setConnection('down', e.message); await new Promise((r) => setTimeout(r, 3000)); }
    }
  })();
  setInterval(() => ui.tick(), 500);

  let last = 0;
  function frame(ms) {
    const t = ms / 1000, dt = Math.min(0.05, t - (last || t));
    last = t;
    chars.forEach((c) => updateCharacter(c, dt, env));
    for (let i = chars.length - 1; i >= 0; i--) if (chars[i].hidden && !store.get(chars[i].id)) chars.splice(i, 1); // removed employee has left
    renderFrame({ g, camera, dpr, furniture, chars, statusOf, captionOf, selectedId: ui.selectedId, t });
    bubbles.update();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
