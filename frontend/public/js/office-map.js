import { GRID } from './config.js';

/** Static layout: desks, leisure spots, solids. Spots carry mutable occupancy (`by`), so each office is an instance. */
export function createOffice() {
  const { W, H } = GRID;
  const grid = Array.from({ length: W }, () => Array(H).fill(0));
  const block = (x, y, w = 1, d = 1) => { for (let i = x; i < x + w; i++) for (let j = y; j < y + d; j++) grid[i][j] = 1; };

  const desks = [];
  [2, 6].forEach((y, r) => [2, 5, 8].forEach((x, i) => { desks.push({ x, y, seat: [x, y + 1], label: 'AB'[r] + (i + 1) }); block(x, y, 2); }));
  block(11, 2, 2, 2); block(12, 6); block(2, 9); block(10, 0, 2); // meeting table, coffee machine, coffee table, bookshelf
  const plants = [[1, 1], [1, 5], [13, 5], [13, 10], [7, 9]];
  plants.forEach(([x, y]) => block(x, y));

  // [x, y, facing dx, facing dy, sits?]: sofa, meeting chairs, coffee machine, corridor, rug edge
  const spots = [[0, 8, 1, 0, 1], [0, 9, 1, 0, 1], [0, 10, 1, 0, 1], [10, 2, 1, 0, 1], [10, 3, 1, 0, 1], [11, 1, 0, 1, 1], [12, 1, 0, 1, 1], [11, 6, 1, 0, 0], [7, 5, 0, -1, 0], [4, 9, 0, -1, 0]]
    .map(([x, y, dx, dy, sit]) => ({ x, y, dx, dy, sit: !!sit, by: null }));

  return {
    W, H, desks, plants, spots,
    door: [7, 0], // employees enter and leave here
    meetingChairs: [[10, 2], [10, 3], [13, 2], [13, 3], [11, 4], [12, 4], [11, 1], [12, 1]],
    isSolid: (x, y) => x < 0 || y < 0 || x >= W || y >= H || grid[x][y] === 1,
  };
}
