/** Pan/zoom camera. Keeps the office from being dragged out of view and zooms around the cursor. */
export class Camera {
  x = 0; y = 0; z = 1; home = true; cw = 0; ch = 0; fitZoom = 1;
  constructor(bounds) { this.b = bounds; }
  #calc() { const b = this.b; this.fitZoom = Math.min(this.cw / (b.x1 - b.x0 + 80), this.ch / (b.y1 - b.y0 + 80)); }
  resize(cw, ch) {
    this.cw = cw; this.ch = ch;
    if (!cw || !ch) return;
    this.#calc();
    if (this.home) this.fit(); else this.#clamp();
  }
  fit() {
    const b = this.b;
    this.z = this.fitZoom;
    this.x = this.cw / 2 - (b.x0 + b.x1) / 2 * this.z;
    this.y = this.ch / 2 - (b.y0 + b.y1) / 2 * this.z;
    this.home = true;
  }
  moveTo(x, y) { this.x = x; this.y = y; this.home = false; this.#clamp(); }
  zoomAt(factor, mx, my) {
    const nz = Math.min(this.fitZoom * 5, Math.max(this.fitZoom * 0.6, this.z * factor));
    const [wx, wy] = this.toWorld(mx, my);
    this.z = nz; this.x = mx - wx * nz; this.y = my - wy * nz;
    this.home = false; this.#clamp();
  }
  toWorld(mx, my) { return [(mx - this.x) / this.z, (my - this.y) / this.z]; }
  apply(ctx, dpr) { ctx.setTransform(dpr * this.z, 0, 0, dpr * this.z, dpr * this.x, dpr * this.y); }
  #clamp() { // the viewport centre must stay inside the office bounds
    const b = this.b;
    const vx = Math.min(b.x1, Math.max(b.x0, (this.cw / 2 - this.x) / this.z));
    const vy = Math.min(b.y1, Math.max(b.y0, (this.ch / 2 - this.y) / this.z));
    this.x = this.cw / 2 - vx * this.z; this.y = this.ch / 2 - vy * this.z;
  }
}
