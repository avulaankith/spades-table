import assert from "node:assert/strict";
import test from "node:test";
import { getAlternatingSeatGridPosition } from "./seatLayout.js";

test("side-by-side table seats always belong to opposing teams", () => {
  for (const count of [4, 6, 8, 10, 12, 14, 16]) {
    const positions = Array.from({ length: count }, (_, index) => ({
      ...getAlternatingSeatGridPosition(index),
      teamIndex: index % 2
    }));

    for (const [index, seat] of positions.entries()) {
      for (const neighbor of positions.slice(index + 1)) {
        const distance = Math.abs(seat.gridRow - neighbor.gridRow) +
          Math.abs(seat.gridColumn - neighbor.gridColumn);
        if (distance === 1) assert.notEqual(seat.teamIndex, neighbor.teamIndex);
      }
    }
  }
});

for (const count of [6, 8, 10, 12, 14, 16]) {
  test(`${count} players occupy unique perimeter seats in alternating team order`, async () => {
    const { getGroupSeatPosition, getGroupTableLayout } = await import("./seatLayout.js");
    const { columns, rows } = getGroupTableLayout(count);
    const seats = Array.from({ length: count }, (_, i) => getGroupSeatPosition(i, count));
    assert.equal(new Set(seats.map(p => `${p.gridRow},${p.gridColumn}`)).size, count);
    seats.forEach((seat, i) => {
      assert.ok(seat.gridRow >= 1 && seat.gridRow <= rows);
      assert.ok(seat.gridColumn >= 1 && seat.gridColumn <= columns);
      assert.ok(seat.gridRow === 1 || seat.gridRow === rows || seat.gridColumn === 1 || seat.gridColumn === columns);
      const next = seats[(i + 1) % count];
      assert.equal(Math.max(Math.abs(seat.gridRow - next.gridRow), Math.abs(seat.gridColumn - next.gridColumn)), 1);
      assert.notEqual(i % 2, ((i + 1) % count) % 2);
      seats.forEach((other, j) => {
        if (Math.abs(seat.gridRow - other.gridRow) + Math.abs(seat.gridColumn - other.gridColumn) === 1) assert.notEqual(i % 2, j % 2);
      });
    });
  });
}
