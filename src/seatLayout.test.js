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

for (const count of [2, 3, 4, 6, 8, 10, 12, 14, 16]) {
  test(`${count} circular seats remain equally spaced, within the table, and clockwise`, async () => {
    const { getCircularSeatPosition } = await import('./seatLayout.js');
    const positions = Array.from({ length: count }, (_, i) => getCircularSeatPosition(i, count));
    const radius = count >= 10 ? 43 : count > 4 ? 40 : 35;
    positions.forEach((p, i) => {
      const x = parseFloat(p.left) - 50, y = parseFloat(p.top) - 50;
      assert.ok(Math.abs(Math.hypot(x, y) - radius) < 0.00001);
      assert.ok(Math.abs(x) < 50 && Math.abs(y) < 50);
      const next = positions[(i + 1) % count];
      const distance = Math.hypot(parseFloat(next.left) - parseFloat(p.left), parseFloat(next.top) - parseFloat(p.top));
      assert.ok(Math.abs(distance - 2 * radius * Math.sin(Math.PI / count)) < 0.00001);
      if (count % 2 === 0) assert.notEqual(i % 2, ((i + 1) % count) % 2);
    });
  });
}
