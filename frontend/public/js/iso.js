/** Isometric projection and drawing primitives. Tile = 64x32 px. */
export const P = (x, y, z = 0) => [(x - y) * 32, (x + y) * 16 - z];
/** [top, left, right] face colours for a base HSL colour. */
export const shade = (h, s, l) => [`hsl(${h},${s}%,${l + 8}%)`, `hsl(${h},${s}%,${l}%)`, `hsl(${h},${s}%,${l - 10}%)`];

export class Gfx {
  constructor(ctx) { this.ctx = ctx; }
  poly(pts, fill, stroke) {
    const c = this.ctx;
    c.beginPath();
    pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
    c.closePath();
    c.fillStyle = fill; c.fill();
    c.strokeStyle = stroke || fill; c.lineWidth = stroke ? 1 : 0.6; c.stroke(); // same-colour stroke hides AA seams
  }
  /** Iso box at tile coords (x,y), height offset z, size w x d x h. */
  box(x, y, z, w, d, h, c) {
    this.poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], c[0]);
    this.poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], c[1]);
    this.poly([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], c[2]);
  }
  ell(x, y, a, b) { this.ctx.beginPath(); this.ctx.ellipse(x, y, a, b, 0, 0, 7); this.ctx.fill(); }
  dot(x, y, r) { this.ctx.beginPath(); this.ctx.arc(x, y, r, 0, 7); this.ctx.fill(); }
}
