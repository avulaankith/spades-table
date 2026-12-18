export function getAlternatingSeatGridPosition(index) {
  const row = Math.floor(index / 2);
  return {
    gridRow: row + 1,
    gridColumn: row % 2 ? 2 - index % 2 : index % 2 + 1
  };
}
