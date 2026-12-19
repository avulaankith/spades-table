# Spades Table

**Play online: [Spades Table](https://spades-table.onrender.com)**

Hosted on Render with the app and multiplayer server together. Open the link on your phone, iPad, or laptop to play locally or create an online room and invite friends.

A React + Vite Spades game with local pass-and-play and online invite rooms. Online rooms use a Node.js WebSocket service; each remote player receives only their own hand. A connected host browser coordinates the game, so online games are best for trusted groups. Hosting transfers automatically when the host disconnects. Computers cover absent players and permanently take over seats when players explicitly leave or their reconnect reservation expires. Other players can keep playing. Temporary connection drops reserve each seat for two hours by default; Session options can extend this to any whole-hour duration up to 8 hours, and each rematch automatically adds one hour until that maximum. Leaving opens a Leave / Extend / Keep playing prompt. Connected players are not timed out, and a prompt appears five minutes before an absent player’s reservation expires; returning to the open tab reconnects automatically. Room credentials are kept in tab session storage so refreshing the same tab can restore the room and the last synced game within the reconnect window. Opening a shared invite does not restore a saved host session. Closing the tab or clearing browser storage can lose those credentials.

## Run locally

```sh
npm install
npm run dev
```

Open `http://localhost:5173`. Select **Pass & play**, **Create online room**, or **Join a room**. The online room server and web app run together.

To play with one friend, select **Create online room**, leave **Total players, including you** at **2**, enter your name, and create the room. Copy the invite link and share it with your friend. Once they join, choose either starter method to begin. No guest name is needed before creating the room.

The browser saves a private reconnect credential so a player can refresh or close the browser and reopen the same room link in the same browser profile to recover their seat. Seats are reserved only for the room's reconnect window. Avoid using this on a shared browser profile.

## Deploy for free

### One-service Render deployment

The included `render.yaml` configures a free Render web service that serves both the app and room server:

1. Push this project to a GitHub repository.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Deploy the `spades-table` service. Render uses `npm ci && npm run build` and `npm start`.

Render's free service has 750 instance hours per month and can sleep after 15 minutes without inbound traffic. Room state is checkpointed to `.data/rooms.json` (override with `ROOM_STATE_PATH`). This restores rooms after a process restart only when that file is preserved. Render’s free filesystem is ephemeral: restart, sleep, or redeploy can still erase rooms. For reliable recovery, use a paid service with a persistent disk mounted at `/var/data` and set `ROOM_STATE_PATH=/var/data/spades/rooms.json`. This requires deployment configuration; the free blueprint does not provision a paid disk. Keep a single server instance with this file store, and never expose the checkpoint file publicly because it contains private hands and reconnect credentials. See [Render's free-service limits](https://render.com/docs/free).

### Vercel frontend + Render room server

Vercel can host the frontend; the included `vercel.json` sets the Vite build and output directory. Since room state is currently held in one Node process, deploy the WebSocket server as a Render web service too:

1. Deploy the `render.yaml` service and copy its `onrender.com` URL.
2. In Vercel, import the same GitHub repository.
3. Set the Vercel project environment variable `VITE_WS_URL` to `wss://YOUR-RENDER-SERVICE.onrender.com/ws`.
4. Deploy the Vercel project. Keep the Render service running for online rooms.

Vercel also offers WebSocket Functions in beta, but those need shared room storage and reconnect handling for this app. The separate Render service is the simpler free setup.

For local production testing:

```sh
npm run build
NODE_ENV=production npm start
```

## Game rules

The complete quick reference is also built into the app. Select **Rules** in the top bar on the home/setup page, in a room lobby, or during a game to review the rules without leaving the table.

- Choose 2, 3, 4, 6, 8, 10, 12, 14, or 16 players and 1–6 standard 52-card sets.
- With 2–3 players, everyone scores individually. From 4 players upward, choose individual play or teams; the default is teams. In team mode, seating alternates between teams so each side-by-side seat is an opponent; teammates are not seated next to each other. Team names can be changed before dealing.
- Choose the starting hand size; each following round adds one card up to the maximum equal hand size supported by the selected decks and player count.
- Each player draws a card before the first deal. Highest rank draws first; suits break rank ties, and exact duplicate ties are decided randomly. Players can also skip the draw and choose a random starter.
- In an online room, share the invite link or six-character room code. Each player joins from their own device and draws their own card to choose the starter.
- Online invitees can join as players or view-only spectators. Copy and share the spectator link from the room lobby; it opens the join form with spectator mode selected. Spectators can join after a game starts, see scores and plays, and never receive any player's private hand.
- The table shows each player's bid and cumulative wins (team bid and wins in team games); the scoreboard also tracks wins for individual players and teams. Set history records the winner and ordered card plays for the current round, then resets; **View all cards** shows every card by set, including the set in progress, and remains available for the latest round on the final scorecard. Totals carry across rounds and reset for a new game.
- In team games, one teammate submits a single combined bid capped at the number of cards dealt to each player; all teammates' tricks count toward that contract. Nil bids are not available.
- The scoreboard shows bids, wins, remaining bags, completed scores, and a live score that stays at the completed total until the current round is scored. Wins count across the current game and reset for a new game.
- All teammates' tricks count toward the team's single combined contract. Only tricks above the combined bid become team bags.
- When creating a game or room, the host selects Standard play (the default) or enables blind bids and chooses an inclusive range of round numbers. During those rounds, the bidder can choose to bid without seeing their hand or reveal their cards and bid normally. A blind bid is still a regular positive contract bid. A successful blind contract scores double contract points; a missed bid keeps the usual penalty, and bags score normally. In team games, the team's single combined bid is blind or normal.
- Optional bid tips can show score targets and how many sets are needed to tie or lead, and how many sets opponents need to make their bids.
- At the end of a round, every 5 bags costs 50 points and removes those 5 bags. Only the remainder carries forward: 7 bags becomes a 50-point penalty with 2 bags left; 12 becomes a 100-point penalty with 2 left.
- The scoreboard's Round scores table records each completed round for every player or team: bid, wins, bags added / penalized / left, points gained or lost, and score before → after. Team rows are grouped under one round label. History is shared with online players and restored on reconnect; a new game starts fresh.
- Spades are trump and may be led on the first trick. Players must follow suit when able.
- Higher spades win; otherwise the highest card of the led suit wins. Identical duplicate cards from multiple sets tie, and the later player in the trick takes it.
- In both individual and team games, a successful bid scores 10 points per contract trick; overtricks add bags only, with no points. A failed bid loses 10 per bid trick. The usual five-bag penalty applies in both individual and team games. Scores and bags carry over between rounds.
- Use **Finish game** at any time to show final scores; if a round is unfinished, only completed rounds count. Games can also finish after the maximum-card round.
- Use **Rename players** during play or on the final scorecard. Names update in the recorded history without changing scores, bags, or seats. In online rooms, guests can rename themselves and the host can rename anyone.
- Finishing opens a final scorecard with standings, team members, bags, and round-by-round changes and totals. **Share scorecard** opens your device's sharing options when available; **Download image**, **Copy scores**, and **Print / PDF** provide alternatives. Exports include scores only, never private hands or room credentials.

- Hands display four cards per row on wider screens and three on narrow phones. Rectangular player seats surround a felt table, following the earlier table layout in commit b752840. Clockwise seat order alternates teams, including the last seat back to the first. Large tables scroll on narrow screens; Show current seat brings the active player into view. Played cards land directly in the middle of the felt, with player names, teams, play order, and a gold outline on the high card. Scores and statistics are kept in the Scores & stats dialog so the main table focuses on play. A summary above the table shows the current high card, the player who played it, their team when applicable, and the suit to follow. Before the first card, it shows that any suit may lead. Team seats alternate around the table; bids are emphasized on seats and the scoreboard.
- Leaving a room reserves your seat for the reconnect window (two hours by default). Reopen the same room link in the same browser profile to restore your saved name and seat, even after closing the browser. Reconnect windows can be extended from 2 to 8 hours.
- The final scorecard offers a new game with the same players in the same room. Online rematches return everyone to the lobby so the host can reshuffle teammates before choosing a starter; scores, bags, set totals, and history reset for the new game. Each rematch automatically adds one hour to the reconnect window, up to 8 hours, and extends any current disconnected-seat reservations by one hour.

- In an online team lobby, the host can use **Swap teams with…** beside a connected player to choose their teammates. Swaps keep teams equal and seating alternating. Names, reconnect credentials, and host control follow the player. Team changes lock when the first-player draw or game starts; the host can swap again in each rematch lobby.

Player invitations explicitly use `spectator=0`; spectator invitations use `spectator=1`. Both URLs are visible in the lobby and can be copied separately.

### Free-instance resource behavior

The production build precompresses hashed JavaScript and CSS with Brotli and gzip. The server streams these files, uses immutable caching for hashed assets, and revalidates HTML so new releases remain discoverable. Compression runs during builds, not on gameplay requests.

Room checkpoint writes are asynchronous and coalesce updates within 100 ms. Writes are serialized, and graceful shutdown flushes the newest snapshot. An abrupt crash can lose a pending checkpoint. The full game remains in server memory during normal operation. Slow clients cannot accumulate more than the configured 2 MB output threshold before disconnection; saved player sessions can reconnect with bounded exponential backoff.

**Free Render is not durable storage.** Local room files can be lost on restart, redeploy, or idle spin-down; code optimizations cannot guarantee recovery after these events. A durable external store is needed for that guarantee. See [Render free instance limits](https://render.com/docs/free). No paid plan or new storage service is configured by this update.

On phones and tablets, a fixed game toolbar keeps the turn, current suit/high card, and Table/Bid-or-Cards/Scores shortcuts accessible. The latest three tricks render inline; the complete history remains available in View all cards. Reduced-motion preferences and screen safe areas are respected.

Scores & stats includes sorted standings, cumulative wins, carried bags, contracts made/missed, blind contracts made, bag penalties, and team player-win breakdowns. A round selector shows the bids, trick wins, bag changes, score delta, and resulting total for each team or individual in that round. The latest round opens by default. Current-trick cards, suit, and winner clear together before the next trick; completed large-table tricks remain visible for 2.4 seconds before advancing.

In 4–6 player team games, every player bids in turn and their bids add to the team contract. Each player may bid 1 through the number of cards in their hand; the combined team bid can exceed that number. Team tricks are pooled for scoring. Successful blind contributions earn double contract points; normal contributions earn normal points. A missed team contract loses 10 points per total bid, with shared bag rules unchanged. Games with more than six players retain one bid per team.
