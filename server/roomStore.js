import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { promises as fs } from "node:fs";
import { dirname } from "node:path";

// Use a mounted persistent disk in production. The file includes private hands
// and reconnect tokens and must never be served as a public asset.
export function createRoomStore(path) {
  return {
    load() {
      try {
        const rooms = JSON.parse(readFileSync(path, "utf8"));
        if (!Array.isArray(rooms)) throw new Error("Invalid room checkpoint");
        return rooms;
      } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
      }
    },
    async saveAsync(rooms) {
      await fs.mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const temporary = `${path}.tmp`;
      await fs.writeFile(temporary, JSON.stringify(rooms), { mode: 0o600 });
      await fs.rename(temporary, path);
    },
    save(rooms) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const temporary = `${path}.tmp`;
      writeFileSync(temporary, JSON.stringify(rooms), { mode: 0o600 });
      renameSync(temporary, path);
    }
  };
}
