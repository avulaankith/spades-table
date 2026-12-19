export function createInviteLink(baseUrl, roomCode, spectator = false) {
  const url = new URL(baseUrl);
  url.search = "";
  url.hash = "";
  url.searchParams.set("room", roomCode);
  url.searchParams.set("spectator", spectator === true ? "1" : "0");
  return url.href;
}
