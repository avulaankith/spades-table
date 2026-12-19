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
      <div className="seating-toolbar"><span>Clockwise turns · Alternating teams{game.teams.length ? '' : ' when enabled'}</span>
        {player && <button type="button" className="text-button" onClick={focusTurn}>Show {player.name}’s seat</button>}
      </div>
      <p className="seating-scroll-note">On smaller screens, scroll the table to see every seat. Played cards also have their own tray.</p>
      <div ref={viewport} className="table-seat-viewport" tabIndex={0} role="region" aria-label="Scrollable felt table">
        <div className="restored-felt-table" style={{ '--table-width': `${layout.width}px`, '--table-height': `${layout.height}px` }}>
          <div className="felt-center-label">
            <span className="felt-mark">♠</span>
            <strong>{player ? `${player.name} ${bidding ? 'is bidding' : 'to play'}` : status?.playerName ? `${status.playerName} wins` : 'Round complete'}</strong>
            {game.teams[player?.teamIndex] && <span>{game.teams[player.teamIndex].name}</span>}
            {status && <><span>{status.leadSuit ? `Running suit ${status.leadSuit}` : 'Lead any suit'}</span>
              {status.card && <span>High {status.card.rank}{status.card.suit} · {status.playerName}{status.teamName ? ` · ${status.teamName}` : ''}</span>}
              <small>{game.trick.length} / {game.players.length} cards played</small></>}
          </div>
          {game.players.map((seat, index) => {
            const team = game.teams[seat.teamIndex], play = plays.get(index), contract = team ?? seat;
            const active = turn === index, high = status?.playerIndex === index;
            return <article key={index} ref={active ? activeSeat : undefined} tabIndex={-1}
              className={`table-seat-box${active ? ' active' : ''}${high ? ' high-card' : ''}`}
              style={getTableSeatPosition(index, game.players.length)} aria-current={active ? 'true' : undefined}
              aria-label={`Seat ${index + 1}: ${seat.name}${team ? ` · ${team.name}` : ''}`}>
              <strong className="table-seat-name" title={seat.name}>{index + 1}. {seat.name}{room?.seatIndex === index ? ' (you)' : ''}</strong>
              {team && <span className={`table-seat-team team-${seat.teamIndex}`} title={team.name}>{team.name}</span>}
              <strong>Bid {contract.bid ?? '—'}{contract.blindBid ? ' ×2' : ''}</strong>
              <span title="Player wins · Team wins">Wins {seat.setsWon ?? 0}{team ? ` · Team ${team.setsWon ?? 0}` : ''}</span>
              <small className={high ? 'table-seat-high' : ''}>{room && !room.players[index]?.connected ? 'Computer covering' : play ? `${high ? 'High ' : ''}${play.card.rank}${play.card.suit}` : active ? bidding ? 'Bid turn' : 'Play turn' : 'Waiting'}</small>
            </article>;
          })}
        </div>
      </div>
    </section>
    {!bidding && <section className="played-card-tray" aria-label="Cards played in order">
      <header><h3>This trick’s cards</h3><span>{game.trick.length} / {game.players.length} played</span></header>
      {game.trick.length ? <ol>{game.trick.map(({playerIndex,card}, order) => {
        const owner=game.players[playerIndex], team=game.teams[owner.teamIndex], high=status?.playerIndex===playerIndex;
        return <li key={`${playerIndex}-${card.id}`} className={high ? 'tray-high-card' : ''}>
          <span className="tray-owner">{order + 1}. {owner.name}</span>
          {team && <small className={`team-${owner.teamIndex}`}>{team.name}</small>}
          <div className={`tile-played-card${['♥','♦'].includes(card.suit) ? ' red' : ''}`} aria-label={`${owner.name} played ${card.rank} of ${suitNames[card.suit]}${game.deckCount > 1 ? `, deck ${card.deck + 1}` : ''}`}>
            <strong>{card.rank}</strong><span>{card.suit}</span>{game.deckCount>1 && <small>#{card.deck+1}</small>}
          </div>
          {high && <small className="tile-high-label">High card</small>}
        </li>;
      })}</ol> : <p>No cards played yet. {player?.name} leads the next trick.</p>}
    </section>}
  </div>;
}
