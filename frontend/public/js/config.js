/** Shared constants. No logic and no DOM access here. */
export const GRID = Object.freeze({ W: 14, H: 11, WALL_H: 74 });
/** Screen-space bounds of the whole office in world pixels (used for camera fit and clamping). */
export const BOUNDS = Object.freeze({ x0: -GRID.H * 32, x1: GRID.W * 32, y0: -GRID.WALL_H - 6, y1: (GRID.W + GRID.H) * 16 + 12 });
export const STATUS_COLOR = Object.freeze({ working: '#2ecc71', thinking: '#4c9aff', idle: '#f2b84b', completed: '#c77dff', error: '#ff4d5e', offline: '#8b90a5' });
export const STATUSES = Object.keys(STATUS_COLOR);
export const STATUS_LABEL = Object.freeze({ working: 'Bekerja', thinking: 'Berpikir', idle: 'Siap · menunggu perintah', completed: 'Selesai · menunggu perintah', error: 'Error', offline: 'Libur' });
/** Character appearances, assigned by agent slot so every agent looks different. */
export const LOOKS = [
  { shirt: '#ff7a59', hair: '#3b2a20', skin: '#f2c9a0', style: 0 },
  { shirt: '#3fa7ff', hair: '#1f1f2e', skin: '#c68e64', style: 2 },
  { shirt: '#9b6bff', hair: '#a8502a', skin: '#f6d3b3', style: 1 },
  { shirt: '#2fbf8a', hair: '#15151c', skin: '#8d5a3b', style: 3 },
  { shirt: '#ffc53d', hair: '#6b3e26', skin: '#f0bf98', style: 1 },
  { shirt: '#ff5fa2', hair: '#d9b13b', skin: '#e9b690', style: 0 },
];
