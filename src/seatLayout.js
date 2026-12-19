// Snake order preserves turn order and opposing teams across adjacent grid seats.
export function getSquareSeatPosition(index, columns = 4) {
  const row = Math.floor(index / columns);
  return { gridRow: row + 1, gridColumn: row % 2 ? columns - index % columns : index % columns + 1 };
}
