import { P } from '../iso.js';
import { drawRoom } from './room.js';
import { drawCharacter } from './character.js';

/**
 * Renders one frame. `furniture` comes from buildFurniture(); characters are merged into the same
 * back-to-front list (depth = x + y). statusOf(id) supplies each character's status.
 */
export function renderFrame({ g, camera, dpr, furniture, chars, statusOf, captionOf = () => '', selectedId, t }) {
  const ctx = g.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  camera.apply(ctx, dpr);
  drawRoom(g);
  const items = furniture.concat(chars.filter((c) => !c.hidden).map((c) => ({ z: c.x + c.y + 0.12, f: (gg, tt) => drawCharacter(gg, c, statusOf(c.id), selectedId === c.id, tt, captionOf(c.id)) })));
  items.sort((a, b) => a.z - b.z).forEach((o) => o.f(g, t));
}

/** Topmost character under a screen point (CSS px), or null. */
export function hitTest(camera, chars, mx, my) {
  const [wx, wy] = camera.toWorld(mx, my);
  let best = null;
  for (const c of chars) {
    if (c.hidden) continue;
    const [gx, gy] = P(c.x, c.y);
    if (Math.abs(wx - gx) < 12 && wy > gy - 52 && wy < gy + 6 && (!best || c.x + c.y > best.x + best.y)) best = c;
  }
  return best;
}
