export function reconnectDelay(attempt, random = Math.random) {
  return Math.min(30_000, 1000 * 2 ** Math.min(Math.max(0, attempt), 5)) + Math.floor(random() * 500);
}
