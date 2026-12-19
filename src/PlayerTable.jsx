import { useEffect, useRef } from 'react';
import { usesIndividualTeamBids } from './gameLogic.js';
import { getTrickStatus } from './trickStatus.js';
import { getSquareSeatPosition } from './seatLayout.js';
const suitNames = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' };

export default function PlayerTable({ game, room }) {
  const seatsRef = useRef(null);
  const activeSeatRef = useRef(null);
  const status = getTrickStatus(game);
  const plays = new Map(game.trick.map((play, index) => [play.playerIndex, { ...play, order: index + 1 }]));
  const bidding = game.phase === 'bidding';
  const turn = bidding ? game.bidIndex : game.phase === 'playing' ? game.turn : null;
  const group = game.players.length > 4;
  const individualBids = usesIndividualTeamBids(game);
  useEffect(() => {
    const area = seatsRef.current, seat = activeSeatRef.current;
    if (!group || !area || !seat) return;
    const top = seat.offsetTop, bottom = top + seat.offsetHeight;
    if (top < area.scrollTop) area.scrollTop = top;
    else if (bottom > area.scrollTop + area.clientHeight) area.scrollTop = bottom - area.clientHeight;
  }, [turn, group]);
  return <section className={`simple-felt-table${group ? ' simple-group-table' : ''}`} aria-label="Game table">
    {!group && <div className="simple-table-center" aria-hidden="true"><span>♠</span><small>{bidding ? 'Place your bids' : `${game.trick.length} / ${game.players.length} played`}</small></div>}
    <div ref={seatsRef} className="simple-table-seats" role="region" aria-label="Player seats and played cards in turn order" tabIndex={group ? 0 : undefined}>
      {game.players.map((seat, index) => {
        const team = game.teams[seat.teamIndex], play = plays.get(index), contract = individualBids ? seat : team ?? seat;
        const active = turn === index, high = status?.playerIndex === index;
        const angle = 2 * Math.PI * index / game.players.length - Math.PI / 2;
        const position = group ? getSquareSeatPosition(index, 2) : {left: `${50 + Math.cos(angle) * 34}%`, top: `${50 + Math.sin(angle) * 34}%`};
        return <article key={index} ref={active ? activeSeatRef : undefined} className={`simple-player-seat${active ? ' active' : ''}${high ? ' high-card' : ''}`}
          style={position} aria-current={active ? 'true' : undefined}
          aria-label={`Seat ${index + 1}: ${seat.name}${team ? ` · ${team.name}` : ''}`}>
          <div className="simple-seat-details">
            <strong className="simple-seat-name" title={seat.name}>{index + 1}. {seat.name}{room?.seatIndex === index ? ' (you)' : ''}</strong>
            {team && <span className={`simple-seat-team team-${seat.teamIndex}`} title={team.name}>{team.name}</span>}
            <strong className="simple-seat-bid">Bid {contract.bid ?? '—'}{contract.blindBid ? ' ×2' : ''}{team && individualBids ? <small> · Team {team.bid ?? '—'}</small> : null}</strong>
            <span className="simple-seat-wins" title="Player wins · Team wins">Wins {seat.setsWon ?? 0}{team ? ` · Team ${team.setsWon ?? 0}` : ''}</span>
            <small className="simple-seat-status">{room && !room.players[index]?.connected ? 'Computer covering' : active ? bidding ? 'Bidding…' : 'Playing…' : play ? `Played #${play.order}` : bidding && contract.bid !== null ? 'Bid placed' : '\u00a0'}</small>
          </div>
          <div className="simple-seat-card">
            {play ? <div className={`tile-played-card${['♥','♦'].includes(play.card.suit) ? ' red' : ''}`} aria-label={`${seat.name} played ${play.card.rank} of ${suitNames[play.card.suit]}${game.deckCount > 1 ? `, deck ${play.card.deck + 1}` : ''}`}>
              <strong>{play.card.rank}</strong><span>{play.card.suit}</span>{game.deckCount > 1 && <small>#{play.card.deck + 1}</small>}
            </div> : <span className="simple-card-slot" aria-label="No card played">·</span>}
            {high && <small className="tile-high-label">High card</small>}
          </div>
        </article>;
      })}
    </div>
  </section>;
}
