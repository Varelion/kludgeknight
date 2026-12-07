import type { Key } from '../types/keyboard';

/** Keys within this many pixels of vertical offset are treated as the same physical row. */
const ROW_TOLERANCE_PX = 15;

/**
 * Groups keys into physical rows based on their vertical position, top to bottom.
 *
 * KB.ini gives each key a pixel rectangle rather than a row number, so rows
 * have to be recovered from geometry: keys whose tops are within a key's worth
 * of jitter belong together.
 */
export function groupKeysByRow(keys: Key[]): Key[][] {
  const sorted = [...keys].sort((a, b) => a.rect[1] - b.rect[1]);
  const rows: Key[][] = [];

  for (const key of sorted) {
    const top = key.rect[1];
    const currentRow = rows[rows.length - 1];
    if (currentRow && Math.abs(currentRow[0].rect[1] - top) <= ROW_TOLERANCE_PX) {
      currentRow.push(key);
      continue;
    }

    rows.push([key]);
  }

  return rows;
}
