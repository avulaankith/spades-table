# Spades Table

**Play online: [Spades Table](https://spades-table.onrender.com)**

Hosted on Render with the app and multiplayer server together. Open the link on your phone, iPad, or laptop to play locally or create an online room and invite friends.

A React + Vite Spades game with local pass-and-play and online invite rooms. Online rooms use a Node.js WebSocket service; each remote player receives only their own hand. A connected host browser coordinates the game, so online games are best for trusted groups. Hosting transfers automatically when the host disconnects. Computers cover absent players and permanently take over seats when players explicitly leave or their reconnect reservation expires. Other players can keep playing. Temporary connection drops reserve each seat for two hours by default; Session options can extend this to 4 or 8 hours. Leaving opens a Leave / Extend / Keep playing prompt. Connected players are not timed out, and a prompt appears five minutes before an absent player’s reservation expires; returning to the open tab reconnects automatically. Room credentials are kept in tab session storage so refreshing the same tab can restore the room and the last synced game within the reconnect window. Opening a shared invite does not restore a saved host session. Closing the tab or clearing browser storage can lose those credentials.

## Run locally

```sh
npm install
npm run dev
```

Open `http://localhost:5173`. Select **Pass & play**, **Create online room**, or **Join a room**. The online room server and web app run together.

To play with one friend, select **Create online room**, leave **Total players, including you** at **2**, enter your name, and create the room. Copy the invite link and share it with your friend. Once they join, choose either starter method to begin. No guest name is needed before creating the room.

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

- Choose 2, 3, 4, 6, 8, 10, 12, or 14 players and 1–6 standard 52-card sets.
- With 2–3 players, everyone scores individually. From 4 players upward, choose individual play or teams; the default is teams. In team mode, players alternate into two teams. Team names can be changed before dealing.
- Choose the starting hand size; each following round adds one card up to the maximum equal hand size supported by the selected decks and player count.
- Each player draws a card before the first deal. Highest rank draws first; suits break rank ties, and exact duplicate ties are decided randomly. Players can also skip the draw and choose a random starter.
- In an online room, share the invite link or six-character room code. Each player joins from their own device and draws their own card to choose the starter.
- Each player's table tag shows their current bid and sets won this round. Set history records the winner and ordered card plays for the current round, then resets; team set totals carry across rounds and reset for a new game.
- In team games, the combined non-Nil bid is capped at the number of cards dealt to each player. Nil bids do not use the team's contract allowance.
- The scoreboard shows bids, remaining bags, completed scores, and a live score that stays at the completed total until the current round is scored. In team games, its Sets column counts wins across the current game and resets for a new game.
- All team bids and tricks are combined for one shared contract, including tricks won by zero-bid players. Only tricks above the combined bid become team bags. Regular Nil (a bid of 0) has no separate bonus or penalty. Blind Nil is available when a team trails by at least 200 points and scores +200/-200.
- At the end of a round, every 5 bags costs 50 points and removes those 5 bags. Only the remainder carries forward: 7 bags becomes a 50-point penalty with 2 bags left; 12 becomes a 100-point penalty with 2 left.
- The scoreboard's Round scores section records each completed round: previous score, points gained or lost (including penalties), new total, and remaining bags with that round's additions and bags removed for penalties. Expand older rounds to compare changes. History is shared with online players and restored on reconnect; a new game starts fresh.
- Spades are trump and may be led on the first trick. Players must follow suit when able.
- Higher spades win; otherwise the highest card of the led suit wins. Identical duplicate cards from multiple sets tie, and the later player in the trick takes it.
- In both individual and team games, a successful bid scores 10 points per contract trick; overtricks add bags only, with no points. A failed bid loses 10 per bid trick. Regular Nil has no bonus or failure penalty; in individual play each trick won adds one bag and no points. The usual five-bag penalty still applies in both individual and team games. Scores and bags carry over between rounds.
- Use **Finish game** at any time to show final scores; if a round is unfinished, only completed rounds count. Games can also finish after the maximum-card round.
- Use **Rename players** during play or on the final scorecard. Names update in the recorded history without changing scores, bags, or seats. In online rooms, guests can rename themselves and the host can rename anyone.
- Finishing opens a final scorecard with standings, team members, bags, and round-by-round changes and totals. **Share scorecard** opens your device's sharing options when available; **Download image**, **Copy scores**, and **Print / PDF** provide alternatives. Exports include scores only, never private hands or room credentials.

- Hands display four cards per row on phones, tablets, and computers. Bids are emphasized on the table and scoreboard.
- Leaving a room reserves your seat for the reconnect window (two hours by default). Rejoin from the same browser tab using the saved name and credentials; refreshing restores the session automatically. Closing a tab may clear browser session storage.
- The final scorecard offers a new game with the same players and teams. The host starts online rematches; scores, bags, and history reset, and the next player leads.

- In an online team lobby, the host can use **Swap teams with…** beside a connected player to choose their teammates. Swaps keep teams equal and seating alternating. Names, reconnect credentials, and host control follow the player; the chosen teams carry into rematches. Team changes lock when the first-player draw or game starts.
