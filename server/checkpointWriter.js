// Keep only the newest pending snapshot and serialize writes to the atomic store.
export function createCheckpointWriter(write, { delayMs = 100, onError = console.error } = {}) {
  let pending = null;
  let timer = null;
  let running = null;
  async function flush() {
    clearTimeout(timer); timer = null;
    if (running) { await running; return flush(); }
    if (pending === null) return;
    running = (async () => {
      while (pending !== null) {
        const snapshot = pending;
        pending = null;
        try { await write(snapshot); }
        catch (error) { if (pending === null) pending = snapshot; throw error; }
      }
    })();
    try { await running; } finally { running = null; }
  }
  return {
    save(snapshot) {
      pending = snapshot;
      if (!timer && !running) {
        timer = setTimeout(() => { timer = null; void flush().catch(onError); }, delayMs);
        timer.unref?.();
      }
    },
    flush
  };
}
