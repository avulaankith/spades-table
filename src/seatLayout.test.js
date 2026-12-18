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
