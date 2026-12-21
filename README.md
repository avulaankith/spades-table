# Spades Table

<div align="center">

**A modern, multiplayer Spades card game for 2–16 players.**

[Play now](https://spades-table.onrender.com) · [Report a bug](https://github.com/avulaankith/spades-table/issues) · [Request a feature](https://github.com/avulaankith/spades-table/issues/new)

![Node.js](https://img.shields.io/badge/node.js-18%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/react-18-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/vite-6-646CFF?logo=vite&logoColor=white)
![WebSocket](https://img.shields.io/badge/websocket-multiplayer-7E57C2)
![Tests](https://img.shields.io/badge/tests-node%20test-2EA44F)

</div>

## Why Spades Table?

Spades Table is a responsive browser game for family, friends, and card-game groups. It works for a quick local pass-and-play game or a private online room, with support for 2–16 players, up to six decks, individual or team play, blind bids, spectators, and detailed score history.

No account or app download is required. Players join through a link or six-character room code.

## Play

**Live demo:** https://spades-table.onrender.com

Choose one of three ways to play:

1. **Pass & play** — one browser, multiple people sitting together.
2. **Create online room** — start a room and invite friends on their own devices.
3. **Join a room** — enter a room code or open an invitation link.

Online rooms support player seats and view-only spectator seats. Spectators can follow the table and scores without receiving private cards.

## Features

- 2, 3, 4, 6, 8, 10, 12, 14, or 16 players
- 1–6 standard decks
- Individual and team scoring
- Standard and optional blind bidding
- Progressive round lengths and round-by-round score history
- Private hands for online players
- Online spectators and shareable player/spectator links
- Automatic computer takeover for absent seats
- Automatic host transfer when the host disconnects
- Reconnecting to a reserved seat and rematches
- Light and dark themes
- Responsive circular table for desktop, tablets, and phones
- Mobile game dock and compact seat details
- Final scorecard with renaming, print/PDF, copy, and image export
- Built-in rules reference

## Quick Start

Requirements:

- [Node.js](https://nodejs.org/) 18 or newer
- npm

```sh
git clone https://github.com/avulaankith/spades-table.git
cd spades-table
npm install
npm run dev
```

Open http://localhost:5173.

The development command starts the Vite application and WebSocket room server together.

## Creating an Online Room

1. Open the app and choose **Create online room**.
2. Select the player count and game options.
3. Enter the host name and create the room.
4. Share the player or spectator link, or give players the six-character room code.
5. Once everyone has joined, choose the first player by drawing a card or using the random starter.

In team games, teammates are seated opposite rather than next to each other. The room host can swap team assignments before the game starts or in each rematch lobby.

## Game Rules

The built-in Rules dialog is the authoritative quick reference in the app. The core rules are:

- Spades are trump.
- Players must follow the led suit when possible.
- The highest spade wins a trick; otherwise, the highest card of the led suit wins.
- A successful contract earns 10 points per bid trick. Overtricks become bags rather than extra contract points.
- A missed contract loses 10 points per bid trick.
- Zero bids earn no contract points and score every trick taken as a bag.
- Every 5 bags add a 50-point penalty, and the remainder carries forward.
- Blind bids double contract points and missed-bid penalties. Bags score normally.
- A host can finish the game at any time; only completed rounds are included in the final scorecard.
- Duplicate cards from multiple decks are tied by card rank and suit; later play in the trick wins the tie.

For exact game setup, bidding, team, reconnection, and scoring behavior, open **Rules** from the app toolbar.

## Commands

| Command | Description |
|---|---|
| `npm run dev` | Run the app and room server in development mode |
| `npm run build` | Build and compress production assets |
| `npm start` | Run the production server |
| `npm run preview` | Run production server with the production flag |
| `npm test` | Run the complete Node test suite |
| `npm run test:coverage` | Run tests with coverage |

The test environment starts temporary HTTP and WebSocket servers. Temporary tests do not use the room checkpoint file. See [TESTING.md](TESTING.md) for coverage and verification details.

## Configuration

### Frontend

| Variable | Default | Purpose |
|---|---|---|
| `VITE_WS_URL` | Same origin as the app | Override the WebSocket URL, such as `wss://room-server.example.com/ws` |

### Server

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `5173` | HTTP and WebSocket server port |
| `ROOM_STATE_PATH` | `.data/rooms.json` | Room snapshot file |
| `NODE_ENV` | Development mode unless `PORT` is set | Set to `production` for production static serving |

## Deployment

### Render: frontend and room server together

The included `render.yaml` deploys one free web service that serves both Vite assets and the WebSocket room server.

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Deploy the `spades-table` service.

Render runs `npm ci && npm run build` and `npm start`.

> **Storage limitation:** Render's free tier uses ephemeral storage. A service restart, redeploy, or idle spin-down can remove `.data/rooms.json`, so active rooms may be lost. For durable room recovery, mount persistent disk storage and set `ROOM_STATE_PATH=/var/data/spades/rooms.json`. Keep one server instance as the in-memory room store has no shared-database synchronization.

### Vercel frontend with Render room server

This option hosts the static frontend on Vercel and keeps one Node/WebSocket room server on Render.

1. Deploy this repository to Render using `render.yaml`.
2. Copy the Render service URL.
3. Import the repository into Vercel.
4. Set `VITE_WS_URL=wss://YOUR-SERVICE.onrender.com/ws`.
5. Deploy the frontend.

Keep the Render service running because room state is currently held in that one Node process.

### Local production build

```sh
npm run build
npm start
```

Open http://localhost:5173.

## Architecture

- **Frontend:** React 18, Vite, and responsive CSS
- **Room server:** Node.js HTTP server and `ws` WebSocket library
- **Game state:** immutable transition functions in `src/gameLogic.js`
- **Persistence:** asynchronous, coalesced JSON room checkpoints
- **Computer players:** host-controlled fallback actions for disconnected seats
- **Assets:** production builds create Brotli and gzip variants

The host browser coordinates online game state. Private hands are sent only to the corresponding player; spectators receive public room state without private hand data.

## Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch:

   ```sh
   git switch -c feature/your-feature
   ```

3. Make and test your changes:

   ```sh
   npm test
   npm run build
   ```

4. Open a pull request describing the problem, implementation, and test coverage.

Please keep changes focused and run the relevant tests before submitting.

## Topics

`spades` `card-game` `multiplayer-game` `react` `vite` `nodejs` `websocket` `browser-game` `online-card-game` `board-game` `pass-and-play` `responsive-ui` `game-development`
