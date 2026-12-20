export function usesIndividualTeamBids(game) {
  return Boolean(game?.teams?.length && [4, 6].includes(game.players.length));
}

export function isTeamBlindBidAvailable(game, playerIndex) {
  if (!usesIndividualTeamBids(game)) return true;
  const team = game.teams[game.players[playerIndex].teamIndex];
  return team.bid == null;
}

export function hasTeamBlindBid(game, teamIndex) {
  const team = game.teams[teamIndex];
  return usesIndividualTeamBids(game) && team.blindBid && Number.isInteger(team.bidSubmittedBy);
}

function bagResult(previousBags, bagsAdded) {
  // Older saved games kept cumulative bags after charging their penalties.
  // Retain only their remainder so those penalties are not charged twice.
  const pendingBags = previousBags % 5 + bagsAdded;
  const bagsRemoved = Math.floor(pendingBags / 5) * 5;
  return { bags: pendingBags % 5, pendingBags, bagsAdded, bagsRemoved, bagPenalty: bagsRemoved * 10 };
}

function individualRoundResult(player) {
  const bagsAdded = player.bid === null ? 0 : Math.max(0, player.tricks - player.bid);
  const result = bagResult(player.bags, bagsAdded);
  if (player.bid === null) return { ...result, points: null };
  const contractPoints = player.tricks < player.bid ? -player.bid * 10 : player.bid * 10;
  const scoredContractPoints = player.blindBid && player.tricks >= player.bid
    ? contractPoints * 2
    : contractPoints;
  return { ...result, points: scoredContractPoints - result.bagPenalty };
}

function teamRoundResult(team, members) {
  const bid = team.bid ?? members.reduce((total, player) => total + (player.bid || 0), 0);
  const tricks = members.reduce((total, player) => total + player.tricks, 0);
  let contractPoints = 0;
  const contractOvertricks = Math.max(0, tricks - bid);
  if (bid > 0 && tricks >= bid) {
    contractPoints = team.blindBidTotal !== undefined
      ? (bid + team.blindBidTotal) * 10
      : bid * 10 * ((team.blindBid || members.some(player => player.blindBid)) ? 2 : 1);
  } else if (bid > 0) {
    contractPoints = -bid * 10;
  }
  const result = bagResult(team.bags, contractOvertricks);
  return { ...result, points: contractPoints - result.bagPenalty };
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
  const roundBidsAndTricks = game.teams.length
    ? game.teams.map((team, teamIndex) => {
      const members = game.players.filter(player => player.teamIndex === teamIndex);
      return {
        bid: team.bid ?? members.reduce((total, player) => total + (player.bid || 0), 0),
        tricks: members.reduce((total, player) => total + player.tricks, 0),
        ...(team.blindBidTotal !== undefined ? { blindBidTotal: team.blindBidTotal } : {}),
        blindBid: Boolean(team.blindBid || members.some(player => player.blindBid))
      };
    })
    : game.players.map(player => ({
      bid: player.bid,
      tricks: player.tricks,
      blindBid: Boolean(player.blindBid)
    }));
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
      ...roundBidsAndTricks[index],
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
    const minimumBid = 1;
    return { type: "bid", bid: Math.max(minimumBid, Math.min(estimate, getMaxBidForPlayer(game, index))) };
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

export function getRoundPlayedSets(game) {
  const completedSets = (game.trickHistory ?? [])
    .filter(entry => entry.roundNumber === game.roundIndex)
    .map(entry => ({ ...entry, inProgress: false }));
  const currentSetRecorded = completedSets.some(entry => entry.setNumber === game.trickNumber);
  if (game.trick?.length && !currentSetRecorded) {
    completedSets.push({
      roundNumber: game.roundIndex,
      setNumber: game.trickNumber,
      winnerName: null,
      inProgress: true,
      cards: game.trick.map(({ playerIndex, card }) => ({
        playerIndex,
        playerName: game.players[playerIndex].name,
        card
      }))
    });
  }
  return completedSets.sort((first, second) => first.setNumber - second.setNumber);
}

export function getMaxBidForPlayer(game, playerIndex) {
  const player = game.players[playerIndex];
  if (!player || !game.teams.length || player.teamIndex === null) return game.roundCards;
  return game.roundCards;
}

export function isBlindBidAllowed(game) {
  if (game.blindBidEnabled === false) return false;
  const fromCards = game.blindBidFromCards ?? game.startingCards ?? 1;
  const throughCards = game.blindBidThroughCards ?? game.maxCards ?? game.roundCards;
  return game.roundCards >= fromCards && game.roundCards <= throughCards;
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
        setsWon: player.setsWon ?? 0,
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
    const teamBidSubmitted = team.bid !== undefined ? team.bid !== null : allBidsSubmitted;
    const currentRound = !isComplete && teamBidSubmitted ? teamRoundResult(team, members) : null;
    return {
      name: team.name,
    bid: team.bid !== undefined
      ? team.bid === null ? "—" : team.bid
      : allBidsSubmitted ? submitted.reduce((total, player) => total + (player.bid || 0), 0) : "—",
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

export function getBidHelp(game, playerIndex) {
  if (!game?.bidHelpEnabled || !["bidding", "playing"].includes(game.phase)) return [];
  const player = game.players[playerIndex];
  if (!player) return [];

  const teamMode = game.teams.length > 0;
  const ownEntry = teamMode ? game.teams[player.teamIndex] : player;
  const opponentEntries = teamMode
    ? game.teams.filter((_, index) => index !== player.teamIndex)
    : game.players.filter((_, index) => index !== playerIndex);
  const ownScore = ownEntry?.score ?? 0;
  const opponentScore = Math.max(...opponentEntries.map(entry => entry.score), ownScore);
  const pointsToTie = Math.max(0, opponentScore - ownScore);
  const pointsToLead = Math.max(0, opponentScore - ownScore + 1);
  const contractToTie = Math.ceil(pointsToTie / 10);
  const contractToLead = Math.ceil(pointsToLead / 10);
  const teamCommittedBid = usesIndividualTeamBids(game) ? (ownEntry?.bid ?? 0) - (player.bid ?? 0) : 0;
  const currentContractBid = teamMode
    ? ownEntry?.bid ?? game.players.filter(member => member.teamIndex === player.teamIndex)
      .reduce((total, member) => total + (member.bid || 0), 0)
    : player.bid || 0;
  const subject = teamMode ? ownEntry?.name : player.name;
  const pointsSource = teamMode ? "team contract" : "contract";
  const tips = [];

  if (game.phase === "bidding") {
    const bidToTie = Math.max(0, contractToTie - teamCommittedBid);
    const bidToLead = Math.max(0, contractToLead - teamCommittedBid);
    if (bidToTie > getMaxBidForPlayer(game, playerIndex)) {
      tips.push(`${subject} cannot catch the current score with this round's contract alone.`);
    } else {
      tips.push(`${subject} needs a made bid of ${bidToTie} more ${bidToTie === 1 ? "set" : "sets"} to tie, or ${bidToLead} to lead, before bag penalties.`);
    }
  } else {
    const requiredContract = contractToTie;
    tips.push(currentContractBid >= requiredContract
      ? `Making ${subject}'s current ${currentContractBid}-set contract is enough to tie the current score.`
      : `A made ${requiredContract}-set contract is needed to tie the current score; ${subject} currently bid ${currentContractBid}.`);
  }

  const opponentsWithBids = opponentEntries.map(entry => {
    if (teamMode) {
      const teamIndex = game.teams.indexOf(entry);
      const members = game.players.filter(member => member.teamIndex === teamIndex);
      if (entry.bid === null && members.some(member => member.bid === null)) return null;
      return {
        name: entry.name,
        bid: entry.bid ?? members.reduce((total, member) => total + (member.bid || 0), 0),
        tricks: members.reduce((total, member) => total + member.tricks, 0)
      };
    }
    return { name: entry.name, bid: entry.bid, tricks: entry.tricks };
  }).filter(opponent => opponent && opponent.bid > 0);

  if (game.phase === "playing") {
    const closestContracts = opponentsWithBids
      .filter(opponent => opponent.tricks < opponent.bid)
      .sort((first, second) => (first.bid - first.tricks) - (second.bid - second.tricks))
      .slice(0, 3);
    for (const opponent of closestContracts) {
      const remaining = opponent.bid - opponent.tricks;
      tips.push(`Set ${opponent.name} by holding them below ${opponent.bid} sets; they need ${remaining} more to make their bid.`);
    }
  }

  return tips.map(tip => `${tip} (${pointsSource} estimate; bags are tracked separately.)`);
}

export function applyBid(current, bid, blindBid = false, requestedPlayer = null) {
  if (!current || current.phase !== "bidding" || !Number.isInteger(bid) ||
      bid < 0 ||
      requestedPlayer !== null && current.bidIndex !== requestedPlayer) return current;
  if (blindBid && (!isBlindBidAllowed(current) || !isTeamBlindBidAvailable(current, current.bidIndex))) return current;
  if (bid > getMaxBidForPlayer(current, current.bidIndex)) return current;
  const next = structuredClone(current);
  const player = next.players[next.bidIndex];
  const individualTeamBids = usesIndividualTeamBids(next);
  if (individualTeamBids && hasTeamBlindBid(next, player.teamIndex)) return current;
  if (next.teams.length && !individualTeamBids) {
    const team = next.teams[player.teamIndex];
    if (team.bid !== null && team.bid !== undefined) return current;
    team.bid = bid;
    team.blindBid = blindBid;
    team.bidSubmittedBy = next.bidIndex;
  } else {
    if (player.bid !== null) return current;
    player.bid = bid;
    player.blindBid = blindBid;
    if (individualTeamBids) {
      const team = next.teams[player.teamIndex];
      const members = next.players.filter(member => member.teamIndex === player.teamIndex);
      team.bid = members.reduce((total, member) => total + (member.bid ?? 0), 0);
      team.blindBidTotal = members.reduce((total, member) => total + (member.blindBid ? member.bid : 0), 0);
      team.blindBid = members.some(member => member.blindBid);
      if (blindBid) team.bidSubmittedBy = next.bidIndex;
    }
  }
  next.bidReveal = false;
  next.bidRevealedTeamIndex = null;
  const hasSubmitted = index => next.teams.length && !individualTeamBids
    ? next.teams[next.players[index].teamIndex].bid != null
    : next.players[index].bid !== null ||
      individualTeamBids && hasTeamBlindBid(next, next.players[index].teamIndex);
  const allBidsSubmitted = next.players.every((_, index) => hasSubmitted(index));
  if (allBidsSubmitted) {
    next.phase = "playing";
    next.turn = (next.dealer + 1) % next.players.length;
  } else {
    let nextBidder = (next.bidIndex + 1) % next.players.length;
    while (hasSubmitted(nextBidder)) {
      nextBidder = (nextBidder + 1) % next.players.length;
    }
    next.bidIndex = nextBidder;
  }
  return next;
}

export function applyPlayCard(current, cardId, requestedPlayer = null) {
  if (!current || current.phase !== "playing" || requestedPlayer !== null && current.turn !== requestedPlayer) return current;
  const next = structuredClone(current);
  const player = next.players[next.turn];
  const index = player.hand.findIndex((card) => card.id === cardId);
  if (index < 0 || !canPlay(player.hand[index], player, next.trick, next.leadSuit)) return current;
  const [card] = player.hand.splice(index, 1);
  if (next.trick.length === 0) next.leadSuit = card.suit;
  next.trick.push({ playerIndex: next.turn, card });
  if (next.trick.length === next.players.length) {
    const historyEntry = createTrickHistoryEntry(
      next.trick,
      next.leadSuit,
      next.players,
      next.roundIndex,
      next.trickNumber
    );
    const winner = historyEntry.winnerIndex;
    next.trickHistory = [...(next.trickHistory ?? []), historyEntry];
    next.players[winner].tricks += 1;
    next.players[winner].setsWon = (next.players[winner].setsWon ?? 0) + 1;
    const winnerTeamIndex = next.players[winner].teamIndex;
    if (winnerTeamIndex !== null) {
      next.teams[winnerTeamIndex].setsWon = (next.teams[winnerTeamIndex].setsWon ?? 0) + 1;
    }
    next.lastWinner = winner;
    next.phase = "trickComplete";
  } else {
    next.turn = (next.turn + 1) % next.players.length;
  }
  return next;
}
