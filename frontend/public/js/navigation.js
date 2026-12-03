const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Shortest 4-connected path on the office grid (BFS). Returns tiles after the start up to and including
 * the goal, [] when already there, or null when unreachable. `blocked` is a Set of "x,y" (the goal is exempt).
 */
export function findPath(office, sx, sy, gx, gy, blocked) {
  const key = (x, y) => x + ',' + y;
  const prev = new Map([[key(sx, sy), null]]);
  const q = [[sx, sy]];
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h];
    if (x === gx && y === gy) {
      const path = [];
      let n = [x, y];
      while (prev.get(key(n[0], n[1]))) { path.unshift(n); n = prev.get(key(n[0], n[1])); }
      return path;
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (office.isSolid(nx, ny) || prev.has(k) || (blocked?.has(k) && !(nx === gx && ny === gy))) continue;
      prev.set(k, [x, y]);
      q.push([nx, ny]);
    }
  }
  return null;
}
