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
    "", "ROUND BY ROUND (bid · sets won · bags · score change)",
    ...rounds.flatMap(round => [
      `Round ${round.roundNumber} · ${round.cards} ${round.cards === 1 ? "card" : "cards"}`,
      ...round.entries.map(entry =>
        `  ${entry.name}: bid ${roundBidLabel(entry)}, ${entry.tricks ?? "—"} sets won, bags ${roundBagLabel(entry)}; score ${entry.previousScore ?? entry.score - entry.points} → ${entry.score} (${entry.points > 0 ? "+" : ""}${entry.points} points)`
      )
    ]),
    ...(!rounds.length ? ["No recorded rounds."] : [])
  ].join("\n");
}

const escapeXml = (value) => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[char]));

function roundBidLabel(entry) {
  if (entry.bid == null) return "—";
  if (entry.bid === 0) return entry.blindNil ? "Blind Nil" : "Nil";
  return `${entry.bid}${entry.blindNil ? " + Blind Nil" : ""}`;
}

function roundBagLabel(entry) {
  if (entry.bagsAdded == null) return `— added · ${entry.bags == null ? "— left" : `${entry.bags} left`}`;
  return `+${entry.bagsAdded} added${entry.bagsRemoved ? ` · ${entry.bagsRemoved} penalized` : ""} · ${entry.bags ?? "—"} left`;
}

function wrapText(value, maxLength) {
  const words = String(value).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && `${line} ${word}`.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function scorecardSvg(game) {
  const { ranked, rounds, note, winners } = scorecardData(game);
  const hasScores = rounds.length || ranked.some(entry => entry.score !== 0 || entry.bags !== 0);
  const width = 1200;
  const content = [];
  const text = (x, y, value, size = 20, color = "#edf2e8", weight = 400, anchor = "start") =>
    content.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${escapeXml(value)}</text>`);
  const rect = (x, y, w, h, fill, radius = 0, stroke = "none") =>
    content.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" stroke="${stroke}"/>`);
  const line = (x1, y1, x2, y2, color = "#33403b", strokeWidth = 1) =>
    content.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${strokeWidth}"/>`);

  text(64, 72, "♠  SPADES TABLE", 23, "#b6d59c", 700);
  text(64, 132, "FINAL SCORECARD", 48, "#f2f1e9", 700);
  text(66, 171, note, 19, "#bac8be");
  rect(770, 44, 370, 140, "#233a30", 18, "#46604f");
  text(800, 82, hasScores ? winners.length > 1 ? "SHARED VICTORY" : "WINNER" : "NO SCORES YET", 15, "#b6d59c", 700);
  if (hasScores && winners.length === 1) {
    wrapText(winners[0].name, 24).slice(0, 2).forEach((name, index) => text(800, 124 + index * 27, name, 25, "#f2f1e9", 700));
  } else {
    text(800, 126, hasScores ? `Tied at ${winners[0]?.score ?? 0} points` : "Complete a round to begin", 21, "#f2f1e9", 600);
  }

  let y = 232;
  text(64, y + 25, "FINAL STANDINGS", 22, "#d9bd7a", 700);
  y += 40;
  rect(60, y, 1080, 42, "#202b28", 8);
  text(84, y + 27, "PLACE", 14, "#aeb8af", 700);
  text(150, y + 27, "PLAYER / TEAM", 14, "#aeb8af", 700);
  text(760, y + 27, "SCORE", 14, "#aeb8af", 700);
  text(1030, y + 27, "BAGS", 14, "#aeb8af", 700);
  y += 42;
  ranked.forEach((entry, index) => {
    const memberLines = entry.members ? wrapText(entry.members, 58) : [];
    const rowHeight = Math.max(68, 51 + memberLines.length * 22);
    const isWinner = hasScores && entry.score === winners[0]?.score;
    rect(60, y, 1080, rowHeight, isWinner ? "#20342a" : index % 2 ? "#151e1b" : "#18221f", 8, "#2c3934");
    content.push(`<circle cx="101" cy="${y + rowHeight / 2}" r="16" fill="${isWinner ? "#d9bd7a" : "#26312d"}"/>`);
    text(101, y + rowHeight / 2 + 6, String(1 + ranked.filter(other => other.score > entry.score).length), 18, isWinner ? "#172019" : "#bac8be", 700, "middle");
    text(150, y + 29, entry.name, 22, isWinner ? "#f2e0ad" : "#edf2e8", 700);
    memberLines.forEach((memberLine, lineIndex) => text(150, y + 52 + lineIndex * 21, memberLine, 15, "#bac8be"));
    text(760, y + rowHeight / 2 + 8, `${entry.score} pts`, 23, isWinner ? "#b6d59c" : "#edf2e8", 700);
    text(1030, y + rowHeight / 2 + 8, String(entry.bags), 21, "#bac8be", 600);
    y += rowHeight + 6;
  });

  y += 24;
  text(64, y + 25, "ROUND BY ROUND", 22, "#d9bd7a", 700);
  text(1138, y + 24, "BID · SETS WON · BAGS · SCORE CHANGE", 14, "#aeb8af", 600, "end");
  y += 38;
  rect(60, y, 1080, 38, "#202b28", 8);
  text(80, y + 25, "ROUND / PLAYER", 13, "#aeb8af", 700);
  text(520, y + 25, "BID", 13, "#aeb8af", 700);
  text(640, y + 25, "SETS WON", 13, "#aeb8af", 700);
  text(760, y + 25, "BAGS · ADD / PEN / LEFT", 11, "#aeb8af", 700);
  text(1120, y + 25, "CHANGE · BEFORE → AFTER", 13, "#aeb8af", 700, "end");
  y += 38;

  if (rounds.length) {
    for (const round of rounds) {
      const roundHeight = 40 + round.entries.length * 40;
      rect(60, y, 1080, roundHeight, "#151e1b", 9, "#2c3934");
      rect(60, y, 1080, 40, "#233a30", 9);
      text(80, y + 26, `ROUND ${round.roundNumber}`, 17, "#d9bd7a", 700);
      text(1120, y + 26, `${round.cards} ${round.cards === 1 ? "card" : "cards"}`, 15, "#bac8be", 500, "end");
      y += 40;
      round.entries.forEach((entry, index) => {
        if (index) line(72, y, 1128, y, "#2a3531");
        const scoreColor = entry.points < 0 ? "#e78b82" : "#b6d59c";
        const previousScore = entry.previousScore ?? entry.score - entry.points;
        const scoreChange = `${entry.points > 0 ? "+" : ""}${entry.points} pts · ${previousScore} → ${entry.score}`;
        text(80, y + 26, entry.name, 17, "#edf2e8", 500);
        const bagSummary = entry.bagsAdded == null
          ? `— / — / ${entry.bags ?? "—"}`
          : `+${entry.bagsAdded} / ${entry.bagsRemoved ?? 0} / ${entry.bags ?? "—"}`;
        text(520, y + 26, roundBidLabel(entry), 15, "#edf2e8", 500);
        text(640, y + 26, entry.tricks == null ? "—" : String(entry.tricks), 15, "#edf2e8", 500);
        text(760, y + 26, bagSummary, 14, "#bac8be", 500);
        text(1120, y + 26, scoreChange, 16, scoreColor, 700, "end");
        y += 40;
      });
      y += 12;
    }
  } else {
    text(80, y + 27, "No completed rounds yet.", 17, "#bac8be");
    y += 48;
  }

  const height = y + 68;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<defs><linearGradient id="header" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#21352c"/><stop offset="1" stop-color="#111e1a"/></linearGradient></defs>`,
    `<rect width="${width}" height="${height}" fill="#111717"/>`,
    `<rect width="${width}" height="210" fill="url(#header)"/>`,
    `<circle cx="1110" cy="12" r="220" fill="#b6d59c" opacity=".035"/>`,
    `<rect x="22" y="22" width="${width - 44}" height="${height - 44}" rx="24" fill="none" stroke="#33403b"/>`,
    ...content,
    `<line x1="60" y1="${height - 52}" x2="1140" y2="${height - 52}" stroke="#33403b"/>`,
    `<text x="60" y="${height - 25}" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="600" letter-spacing="2" fill="#7f8e83">SPADES TABLE · GOOD CARDS. GOOD COMPANY.</text>`,
    "</svg>"
  ].join("");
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
