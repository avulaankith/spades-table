// Snake order preserves turn order and opposing teams across adjacent grid seats.
export function getSquareSeatPosition(index, columns = 4) {
  const row = Math.floor(index / columns);
  return { gridRow: row + 1, gridColumn: row % 2 ? columns - index % columns : index % columns + 1 };
}

export function getTableSeatLayout(count) {
  if (count >= 12) return { width: 940, height: 820 };
  if (count >= 8) return { width: 760, height: 720 };
  if (count >= 6) return { width: 640, height: 540 };
  return { width: 420, height: 540 };
}
export function getTableSeatPosition(index, count) {
  const angle = 2 * Math.PI * index / count - Math.PI / 2;
  return { left: `${50 + Math.cos(angle) * (count <= 4 ? 35 : 42)}%`, top: `${50 + Math.sin(angle) * (count <= 4 ? 34 : 39)}%` };
}
