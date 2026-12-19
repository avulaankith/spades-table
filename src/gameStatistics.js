export function getGameStatistics(game) {
  const entities = game.teams.length ? game.teams : game.players;
  return entities.map((entity, index) => {
    const entries = (game.scoreHistory ?? []).map(round => round.entries[index]).filter(Boolean);
    const contracts = entries.filter(entry => Number.isFinite(entry.bid) && entry.bid > 0 && Number.isFinite(entry.tricks));
    const made = contracts.filter(entry => entry.tricks >= entry.bid).length;
    const blind = contracts.filter(entry => entry.blindBid);
    return {
      index, name: entity.name, score: entity.score ?? 0, wins: entity.setsWon ?? 0,
      bags: (entity.bags ?? 0) % 5, made, missed: contracts.length - made,
      contracts: contracts.length, blindMade: blind.filter(entry => entry.tricks >= entry.bid).length,
      blindContracts: blind.length, penalties: entries.reduce((sum, entry) => sum + (entry.bagsRemoved ?? 0) * 10, 0)
    };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
}
