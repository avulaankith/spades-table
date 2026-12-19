import { usesIndividualTeamBids } from "./gameLogic.js";
import { useRef } from 'react';
import { getTrickStatus } from './trickStatus.js';
import { getTableSeatLayout, getTableSeatPosition } from './seatLayout.js';
const suitNames = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' };

export default function PlayerTable({ game, room }) {
  const viewport = useRef(null);
  const activeSeat = useRef(null);
  const status = getTrickStatus(game);
  const plays = new Map(game.trick.map((play, index) => [play.playerIndex, { ...play, order: index + 1 }]));
  const layout = getTableSeatLayout(game.players.length);
  const bidding = game.phase === 'bidding';
  const turn = bidding ? game.bidIndex : game.phase === 'playing' ? game.turn : null;
  const player = turn === null ? null : game.players[turn];
  const focusTurn = () => {
    const area = viewport.current, seat = activeSeat.current;
    if (!area || !seat) return;
    area.scrollTo({ left: seat.offsetLeft - area.clientWidth / 2, top: seat.offsetTop - area.clientHeight / 2, behavior: 'auto' });
    seat.focus({ preventScroll: true });
  };
  return <div className="table-and-cards">
    <section className="seating-area" aria-label="Table seating">
      <div className="seating-toolbar"><span>Clockwise turns{game.teams.length ? ' · Alternating teams' : ''}</span>
        {player && <button type="button" className="text-button" onClick={focusTurn}>Show {player.name}’s seat</button>}
      </div>
      <p className="seating-scroll-note">On smaller screens, scroll the table to see every seat. Cards are placed in the middle of the felt.</p>
      <div ref={viewport} className="table-seat-viewport" tabIndex={0} role="region" aria-label="Scrollable felt table">
        <div className="restored-felt-table" style={{ '--table-width': `${layout.width}px`, '--table-height': `${layout.height}px`, '--trick-columns': game.players.length <= 4 ? 2 : game.players.length <= 6 ? 3 : 4 }}>
          <section className="tabletop-trick" aria-label="Cards played on the table">
            <header><strong>{player ? `${player.name} ${bidding ? 'is bidding' : 'to play'}` : status?.playerName ? `${status.playerName} wins` : 'Round complete'}</strong>
              <span>{bidding ? 'Place your bids' : `${game.trick.length} / ${game.players.length} cards played`}</span></header>
            {game.trick.length ? <ol>{game.trick.map(({playerIndex,card}, order) => {
              const owner=game.players[playerIndex], team=game.teams[owner.teamIndex], high=status?.playerIndex===playerIndex;
              return <li key={`${playerIndex}-${card.id}`} className={high ? 'tabletop-high-card' : ''}>
                <span className="tabletop-owner" title={owner.name}>{order + 1}. {owner.name}</span>
                {team && <small title={team.name} className={`team-${owner.teamIndex}`}>{team.name}</small>}
                <div className={`tile-played-card${['♥','♦'].includes(card.suit) ? ' red' : ''}`} aria-label={`${owner.name} played ${card.rank} of ${suitNames[card.suit]}${game.deckCount > 1 ? `, deck ${card.deck + 1}` : ''}`}>
                  <strong>{card.rank}</strong><span>{card.suit}</span>{game.deckCount>1 && <small>#{card.deck+1}</small>}
                </div>
                {high && <small className="tile-high-label">High card</small>}
              </li>;
            })}</ol> : <div className="tabletop-empty"><span aria-hidden="true">♠</span><p>{bidding ? 'Cards will be played here' : `${player?.name ?? 'The winner'} leads the next trick`}</p></div>}
          </section>
          {game.players.map((seat, index) => {
            const team = game.teams[seat.teamIndex], play = plays.get(index), contract = usesIndividualTeamBids(game) ? seat : team ?? seat;
            const active = turn === index, high = status?.playerIndex === index;
            return <article key={index} ref={active ? activeSeat : undefined} tabIndex={-1}
              className={`table-seat-box${active ? ' active' : ''}${high ? ' high-card' : ''}`}
              style={getTableSeatPosition(index, game.players.length)} aria-current={active ? 'true' : undefined}
              aria-label={`Seat ${index + 1}: ${seat.name}${team ? ` · ${team.name}` : ''}`}>
              <strong className="table-seat-name" title={seat.name}>{index + 1}. {seat.name}{room?.seatIndex === index ? ' (you)' : ''}</strong>
              {team && <span className={`table-seat-team team-${seat.teamIndex}`} title={team.name}>{team.name}</span>}
              <strong>Bid {contract.bid ?? '—'}{contract.blindBid ? ' ×2' : ''}{team && usesIndividualTeamBids(game) ? ` · Team ${team.bid ?? '—'}` : ''}</strong>
              <span title="Player wins · Team wins">Wins {seat.setsWon ?? 0}{team ? ` · Team ${team.setsWon ?? 0}` : ''}</span>
              <small className={high ? 'table-seat-high' : ''}>{room && !room.players[index]?.connected ? 'Computer covering' : play ? `${high ? 'High ' : ''}${play.card.rank}${play.card.suit}` : active ? bidding ? 'Bid turn' : 'Play turn' : 'Waiting'}</small>
            </article>;
          })}
        </div>
      </div>
    </section>
  </div>;
}
