function bagResult(previousBags, bagsAdded) {
  // Older saved games kept cumulative bags after charging their penalties.
  // Retain only their remainder so those penalties are not charged twice.
  const pendingBags = previousBags % 5 + bagsAdded;
  const bagsRemoved = Math.floor(pendingBags / 5) * 5;
  return { bags: pendingBags % 5, pendingBags, bagsAdded, bagsRemoved, bagPenalty: bagsRemoved * 10 };
}

function individualRoundResult(player) {
  const bagsAdded = player.bid === 0 && !player.blindNil
    ? player.tricks
    : player.bid > 0 ? Math.max(0, player.tricks - player.bid) : 0;
  const result = bagResult(player.bags, bagsAdded);
  if (player.bid === null) return { ...result, points: null };
  if (player.bid === 0) {
    const nilPoints = player.blindNil ? (player.tricks === 0 ? 200 : -200) : 0;
    return { ...result, points: nilPoints - result.bagPenalty };
  }
  const contractPoints = player.tricks < player.bid ? -player.bid * 10 : player.bid * 10;
  return { ...result, points: contractPoints - result.bagPenalty };
}

function teamRoundResult(team, members) {
  const contractPlayers = members.filter((player) => player.bid !== 0);
  const bid = contractPlayers.reduce((total, player) => total + (player.bid || 0), 0);
  const tricks = contractPlayers.reduce((total, player) => total + player.tricks, 0);
  const nilPlayers = members.filter((player) => player.bid === 0);
  const nilTricks = nilPlayers.reduce((total, player) => total + player.tricks, 0);
  const nilPoints = members.reduce((total, player) =>
    total + (player.bid === 0 && player.blindNil
      ? (player.tricks === 0 ? 1 : -1) * 200
      : 0), 0
  );
  let contractPoints = 0;
  let contractOvertricks = 0;
  if (bid > 0 && tricks >= bid) {
    contractOvertricks = tricks - bid;
    contractPoints = bid * 10;
  } else if (bid > 0) {
    contractPoints = -bid * 10;
  }
  const result = bagResult(team.bags, nilTricks + contractOvertricks);
  return { ...result, points: contractPoints + nilPoints - result.bagPenalty };
}

export function scoreIndividualRound(players) {
  return players.map((player) => {
    const result = individualRoundResult(player);
    return {
      ...player,
      score: player.score + result.points,
      bags: result.bags,
      roundPoints: result.points
    };
  });
}

export function scoreTeamRound(players, teams) {
  const scoredTeams = teams.map((team, teamIndex) => {
    const members = players.filter((player) => player.teamIndex === teamIndex);
    const result = teamRoundResult(team, members);
    return { ...team, bags: result.bags, score: team.score + result.points };
  });
  return { players, teams: scoredTeams };
}

export function completeRound(game) {
  if (game.phase !== "trickComplete") return game;
  const scored = game.teams.length
    ? scoreTeamRound(game.players, game.teams)
    : { players: scoreIndividualRound(game.players), teams: game.teams };
  const results = game.teams.length
    ? game.teams.map((team, index) => teamRoundResult(team, game.players.filter(player => player.teamIndex === index)))
    : game.players.map(individualRoundResult);
  const before = game.teams.length ? game.teams : game.players;
  const after = game.teams.length ? scored.teams : scored.players;
  const round = {
    roundNumber: game.roundIndex,
    cards: game.roundCards,
    entries: after.map((entry, index) => ({
      name: entry.name,
      previousScore: before[index].score,
      points: entry.score - before[index].score,
      score: entry.score,
      bagsAdded: results[index].bagsAdded,
      bagsRemoved: results[index].bagsRemoved,
      bags: entry.bags
    }))
  };
  return { ...game, ...scored, phase: "roundEnd", scoreHistory: [...(game.scoreHistory ?? []), round] };
}

export function renameGamePlayer(game, index, name) {
  const cleanName = typeof name === "string" ? name.trim().slice(0, 18) : "";
  if (!game?.players[index] || !cleanName) return game;
  return {
    ...game,
    players: game.players.map((player, i) => i === index ? { ...player, name: cleanName } : player),
    firstTurnName: game.firstPlayer === index ? cleanName : game.firstTurnName,
    scoreHistory: game.scoreHistory?.map((round) => ({ ...round,
      entries: round.entries?.map((entry, i) => !game.teams?.length && i === index ? { ...entry, name: cleanName } : entry)
    })),
    trickHistory: game.trickHistory?.map((trick) => ({ ...trick,
      winnerName: trick.winnerIndex === index ? cleanName : trick.winnerName,
      cards: trick.cards?.map((entry) => entry.playerIndex === index ? { ...entry, playerName: cleanName } : entry)
    }))
  };
}

export function canPlay(card, player, trick, leadSuit) {
  if (trick.length === 0 || !leadSuit) return true;
  const hasLeadSuit = player.hand.some((held) => held.suit === leadSuit);
  return !hasLeadSuit || card.suit === leadSuit;
}

export function computerAction(game, index) {
  if (game.phase === "bidding" && game.bidIndex === index) {
    const estimate = game.players[index].hand.filter((card) => card.suit === "♠" || card.value >= 10).length;
    return { type: "bid", bid: Math.min(estimate, getMaxBidForPlayer(game, index)) };
  }
  if (game.phase === "playing" && game.turn === index) {
    const player = game.players[index];
    const card = player.hand.filter((held) => canPlay(held, player, game.trick, game.leadSuit))
      .sort((a, b) => a.value - b.value)[0];
    return card ? { type: "playCard", cardId: card.id } : null;
  }
  return null;
}

export function winningPlayer(trick, leadSuit) {
  const strength = ({ card }) => [
    card.suit === "♠" ? 1 : 0,
    card.suit === leadSuit ? 1 : 0,
    card.value
  ];
  return trick.reduce((winner, entry) => {
    const currentStrength = strength(entry);
    const winnerStrength = strength(winner);
    const comparison = currentStrength.findIndex((value, i) => value !== winnerStrength[i]);
    return comparison < 0 || currentStrength[comparison] > winnerStrength[comparison]
      ? entry
      : winner;
  }).playerIndex;
}

export function createTrickHistoryEntry(trick, leadSuit, players, roundNumber, setNumber) {
  const winnerIndex = winningPlayer(trick, leadSuit);
  return {
    roundNumber,
    setNumber,
    winnerIndex,
    winnerName: players[winnerIndex].name,
    cards: trick.map(({ playerIndex, card }) => ({
      playerIndex,
      playerName: players[playerIndex].name,
      card
    }))
  };
}

export function getMaxBidForPlayer(game, playerIndex) {
  const player = game.players[playerIndex];
  if (!player || !game.teams.length || player.teamIndex === null) return game.roundCards;
  const teamBid = game.players.reduce((total, member, index) =>
    index !== playerIndex && member.teamIndex === player.teamIndex
      ? total + (member.bid || 0)
      : total, 0
  );
  return Math.max(0, game.roundCards - teamBid);
}

export function getScoreEntries(game) {
  const isComplete = game.phase === "roundEnd" || game.phase === "gameEnd";
  if (!game.teams.length) {
    return game.players.map((player, index) => {
      const currentRound = isComplete ? null : individualRoundResult(player);
      return {
        name: player.name,
        bid: player.bid === null ? "—" : player.bid,
        tricks: player.tricks,
        bags: currentRound?.pendingBags ?? player.bags % 5,
        score: player.score,
        liveScore: player.score,
        active: game.phase === "playing" && index === game.turn || game.phase === "bidding" && index === game.bidIndex,
        members: [player.name]
      };
    });
  }
  return game.teams.map((team, teamIndex) => {
    const members = game.players.filter((player) => player.teamIndex === teamIndex);
    const submitted = members.filter((player) => player.bid !== null);
    const allBidsSubmitted = submitted.length === members.length;
    const currentRound = !isComplete && allBidsSubmitted ? teamRoundResult(team, members) : null;
    return {
      name: team.name,
      bid: allBidsSubmitted ? submitted.reduce((total, player) => total + (player.bid || 0), 0) : "—",
      tricks: members.reduce((total, player) => total + player.tricks, 0),
      setsWon: team.setsWon ?? 0,
      bags: currentRound?.pendingBags ?? team.bags % 5,
      score: team.score,
      liveScore: team.score,
      active: members.some((player) =>
        game.phase === "playing" && game.players.indexOf(player) === game.turn ||
        game.phase === "bidding" && game.players.indexOf(player) === game.bidIndex
      ),
      members: members.map((player) => player.name)
    };
  });
}
