export function getAlternatingSeatGridPosition(index) {
  const row = Math.floor(index / 2);
  return {
    gridRow: row + 1,
    gridColumn: row % 2 ? 2 - index % 2 : index % 2 + 1
  };
}

export function getGroupTableLayout(count) {
  const endSeats = Math.ceil(count / 4);
  const sideSeats = (count - 2 * endSeats) / 2;
  return { columns: endSeats + 2, rows: sideSeats + 2 };
}

// Clockwise order keeps adjacent seats on opposing teams, including the wraparound.
export function getGroupSeatPosition(index, count) {
  const { columns, rows } = getGroupTableLayout(count);
  const positions = [];
  for (let column = 2; column < columns; column++) positions.push({ gridRow: 1, gridColumn: column });
  for (let row = 2; row < rows; row++) positions.push({ gridRow: row, gridColumn: columns });
  for (let column = columns - 1; column > 1; column--) positions.push({ gridRow: rows, gridColumn: column });
  for (let row = rows - 1; row > 1; row--) positions.push({ gridRow: row, gridColumn: 1 });
  return positions[index];
}
