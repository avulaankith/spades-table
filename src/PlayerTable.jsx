import { getTrickStatus } from './trickStatus.js';
import { getSquareSeatPosition } from './seatLayout.js';

const suitNames = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' };

export default function PlayerTable({ game, room }) {
  const status = getTrickStatus(game);
  const plays = new Map(game.trick.map((play, index) => [play.playerIndex, { ...play, order: index + 1 }]));
  const columns = game.players.length >= 8 ? 4 : 2;
  const bidding = game.phase === 'bidding';
  return <section className="player-table" aria-label="Player seats and cards played this trick"
    style={{ '--player-columns': columns }}>
    {game.players.map((player, index) => {
      const team = game.teams[player.teamIndex];
      const play = plays.get(index);
      const high = status?.playerIndex === index;
      const active = bidding ? game.bidIndex === index : game.phase === 'playing' && game.turn === index;
      const contract = team ?? player;
      return <article key={index} className={`player-tile${active ? ' active' : ''}${high ? ' high-card' : ''}`}
        style={getSquareSeatPosition(index, columns)} aria-label={`${player.name}${team ? ` · ${team.name}` : ''}`}
        aria-current={active ? 'true' : undefined}>
        <header className="player-tile-heading">
          <strong>{player.name}{room?.seatIndex === index ? ' (you)' : ''}</strong>
          {team && <span className={`tile-team team-${player.teamIndex}`}>{team.name}</span>}
        </header>
        {!bidding && <div className="tile-card-area">
          {play ? <div key={play.card.id} className={`tile-played-card${['♥', '♦'].includes(play.card.suit) ? ' red' : ''}`}
            aria-label={`${player.name} played ${play.card.rank} of ${suitNames[play.card.suit]}${game.deckCount > 1 ? `, deck ${play.card.deck + 1}` : ''}`}>
            <strong>{play.card.rank}</strong><span>{play.card.suit}</span>
            {game.deckCount > 1 && <small>#{play.card.deck + 1}</small>}
          </div> : <span className="tile-card-placeholder">{active ? 'To play' : 'Waiting'}</span>}
          <small className={`tile-play-status${high ? ' tile-high-label' : ''}`}>{high ? 'High card' : play ? `Played ${play.order}` : active ? 'Play turn' : '—'}</small>
        </div>}
        <div className="tile-contract">
          <strong>Bid {contract.bid ?? '—'}{contract.blindBid ? ' ×2' : ''}</strong>
          <span>Wins {player.setsWon ?? 0}</span>
          {team && <span>Team wins {team.setsWon ?? 0}</span>}
        </div>
        {bidding && <small className="tile-bid-status">{active ? 'Bidding now' : contract.bid == null ? 'To bid' : 'Bid placed'}</small>}
        {room && !room.players[index]?.connected && <small className="tile-connection">Computer covering</small>}
      </article>;
    })}
  </section>;
}
