import { GRID } from '../config.js';
import { P } from '../iso.js';

const floorColor = (i, j) => (i >= 9 && j >= 1 && j <= 4 ? ['hsl(190,35%,45%)', 'hsl(190,35%,42%)'] // meeting carpet
  : i >= 1 && i <= 3 && j >= 8 ? ['hsl(8,48%,52%)', 'hsl(8,48%,49%)'] // lounge rug
    : ['hsl(34,42%,66%)', 'hsl(34,40%,62%)'])[(i + j) & 1];

/** Vertical quad on the back wall (top: y=0 plane) or left wall (x=0 plane) between a..b and heights z0..z1. */
const wall = (g, top, a, b, z0, z1, fill, stroke) =>
  g.poly(top ? [P(a, 0, z0), P(b, 0, z0), P(b, 0, z1), P(a, 0, z1)] : [P(0, a, z0), P(0, b, z0), P(0, b, z1), P(0, a, z1)], fill, stroke);

/** Floor slab, floor tiles, walls, windows, door, whiteboard. Everything that never needs depth sorting. */
export function drawRoom(g) {
  const { W, H, WALL_H } = GRID;
  g.poly([P(W, 0, 0), P(W, H, 0), P(W, H, -9), P(W, 0, -9)], 'hsl(30,25%,35%)');
  g.poly([P(0, H, 0), P(W, H, 0), P(W, H, -9), P(0, H, -9)], 'hsl(30,25%,42%)');
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) g.poly([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], floorColor(i, j));
  wall(g, 1, 0, W, 0, WALL_H, 'hsl(38,45%,88%)'); wall(g, 0, 0, H, 0, WALL_H, 'hsl(38,38%,80%)');
  wall(g, 1, 0, W, 0, 7, 'hsl(25,30%,55%)'); wall(g, 0, 0, H, 0, 7, 'hsl(25,28%,48%)');
  const win = (top, a, b) => {
    wall(g, top, a, b, 30, 62, 'hsl(200,75%,82%)', '#fff');
    wall(g, top, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, 30, 62, '#fff');
    wall(g, top, a, b, 44, 45, '#fff');
  };
  win(1, 0.8, 2.8); win(1, 3.8, 5.8); win(0, 1, 3); win(0, 4.5, 6.5); win(0, 8, 10);
  wall(g, 1, 7, 8.2, 0, 52, 'hsl(24,50%,38%)', 'hsl(24,50%,28%)'); // door
  wall(g, 1, 12.2, 13.8, 24, 54, '#f7f9fc', '#9aa3b5'); // whiteboard
  wall(g, 1, 12.4, 13.2, 47, 48, '#4c9aff'); wall(g, 1, 12.4, 13.5, 41, 42, '#ff7a59'); wall(g, 1, 12.4, 12.9, 35, 36, '#2ecc71');
  wall(g, 0, 8.4, 9.8, 26, 46, 'hsl(160,45%,60%)', '#fff'); // picture above the sofa
}
