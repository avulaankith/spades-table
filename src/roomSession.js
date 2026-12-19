const SESSION_KEY = "spades-room-session";

export function readRoomSession(storage, inviteCode = "", spectator = false) {
  if (spectator) return null;
  try {
    const session = JSON.parse(storage.getItem(SESSION_KEY));
    if (!session || typeof session.code !== "string" ||
        typeof session.resumeToken !== "string" || !session.resumeToken ||
        typeof session.isHost !== "boolean") return null;
    // Restore the same room when opening its matching invite URL.
    if (inviteCode && session.code !== inviteCode) return null;
    return session;
  } catch {
    return null;
  }
}

export function saveRoomSession(storage, session) {
  try {
    if (session) storage.setItem(SESSION_KEY, JSON.stringify(session));
    else storage.removeItem(SESSION_KEY);
  } catch {
    // In-memory reconnect still works when browser storage is unavailable.
  }
}
