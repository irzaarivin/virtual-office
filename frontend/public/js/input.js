/** Pointer input: drag to pan, wheel / pinch to zoom, tap to select. DOM only; no scene knowledge. */
export function bindCanvasInput(cv, cam, { onTap }) {
  const pts = new Map();
  let drag = null, lastD = 0;
  const rel = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pinchDist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };

  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, rel(e));
    if (pts.size === 1) drag = { start: rel(e), cx: cam.x, cy: cam.y, moved: false };
    else { drag = null; lastD = pinchDist(); }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = rel(e);
    pts.set(e.pointerId, p);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = pinchDist();
      if (lastD) cam.zoomAt(d / lastD, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      lastD = d;
    } else if (drag) {
      const dx = p[0] - drag.start[0], dy = p[1] - drag.start[1];
      if (Math.hypot(dx, dy) > 4) { drag.moved = true; cv.style.cursor = 'grabbing'; }
      if (drag.moved) cam.moveTo(drag.cx + dx, drag.cy + dy);
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (drag && !drag.moved && pts.size === 0 && e.type === 'pointerup') onTap(p[0], p[1]);
    drag = null; lastD = 0; cv.style.cursor = 'grab';
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoomAt(Math.exp(-e.deltaY * 0.0015), ...rel(e)); }, { passive: false });
}
