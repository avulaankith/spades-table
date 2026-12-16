export function scorecardData(game) {
  const entries = (game.teams.length ? game.teams : game.players).map((entry, index) => ({
    name: entry.name, score: entry.score, bags: entry.bags % 5, index,
    members: game.teams.length ? game.players.filter(player => player.teamIndex === index).map(player => player.name).join(" · ") : ""
  }));
  const ranked = [...entries].sort((a, b) => b.score - a.score);
  const rounds = game.scoreHistory ?? [];
  return { entries, ranked, rounds, winners: ranked.filter(entry => entry.score === ranked[0]?.score),
    note: game.endedEarly ? "Finished early · completed rounds only" : "Final scores · completed rounds only" };
}

export function scorecardText(game) {
  const { ranked, rounds, note } = scorecardData(game);
  return ["♠ SPADES TABLE — FINAL SCORECARD", note, "",
    ...ranked.map((entry) => `${entry.name}: ${entry.score} points · ${entry.bags} bags${entry.members ? ` (${entry.members})` : ""}`),
    "", "ROUND BY ROUND (change → total)",
    ...rounds.map(round => `Round ${round.roundNumber}: ${round.entries.map(entry => `${entry.name} ${entry.points > 0 ? "+" : ""}${entry.points} → ${entry.score}`).join(" | ")}`),
    ...(!rounds.length ? ["No recorded rounds."] : [])
  ].join("\n");
}

const escapeXml = (value) => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[char]));

export function scorecardSvg(game) {
  const { ranked, rounds, note } = scorecardData(game);
  // Use stacked round blocks so even a fourteen-player game stays readable.
  const height = 290 + ranked.length * 84 + rounds.reduce((sum, round) => sum + 70 + round.entries.length * 38, 0);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${height}" viewBox="0 0 1000 ${height}"><rect width="1000" height="${height}" fill="#111e1a"/>`];
  const text = (x, y, value, size = 24, color = "#edf2e8") => parts.push(`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" fill="${color}">${escapeXml(value)}</text>`);
  text(50, 70, "♠ SPADES TABLE", 36, "#d9bd7a");
  text(50, 118, "FINAL SCORECARD", 28);
  text(50, 158, note, 20, "#bac8be");
  let y = 215;
  ranked.forEach((entry, index) => {
    text(50, y, `${1 + ranked.filter(other => other.score > entry.score).length}. ${entry.name}`, 28, index === 0 ? "#d9bd7a" : "#edf2e8");
    text(610, y, `${entry.score} pts · ${entry.bags} bags`, 26);
    if (entry.members) entry.members.match(/.{1,85}/g).forEach((line, i) => text(50, y + 24 + i * 22, line, 18, "#bac8be"));
    y += 84;
  });
  text(50, y, "ROUND BY ROUND · change → total", 25, "#d9bd7a");
  y += 45;
  for (const round of rounds) {
    text(50, y, `ROUND ${round.roundNumber} · ${round.cards} cards`, 22, "#d9bd7a");
    y += 38;
    for (const entry of round.entries) {
      text(65, y, entry.name, 22);
      text(490, y, `${entry.points > 0 ? "+" : ""}${entry.points} → ${entry.score} pts · ${entry.bags % 5} bags`, 22);
      y += 38;
    }
    y += 32;
  }
  if (!rounds.length) text(50, y, "No recorded rounds.", 22, "#bac8be");
  parts.push("</svg>");
  return parts.join("");
}

export async function scorecardImage(game) {
  const url = URL.createObjectURL(new Blob([scorecardSvg(game)], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 12000 / image.naturalHeight);
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Image export failed");
    return new File([blob], "spades-scorecard.png", { type: "image/png" });
  } finally { URL.revokeObjectURL(url); }
}
