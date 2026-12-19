# Testing

Run from the project root:

```sh
npm test
npm run test:coverage
npm run build
```

The HTTP and WebSocket integration tests open local listening sockets, so the test environment must permit that. Tests create temporary room stores and do not use `.data/rooms.json`. The WebSocket tests start and stop their own production server. Do not point `SPADES_TEST_WS_URL` at a live room service: these tests create rooms and simulate players leaving.

## Verified on 2026-12-18

Latest release run: all 230 tests passed, including unit, rendered-component, HTTP, and real WebSocket integration tests, with no failures or skipped tests. The production build and `git diff --check` passed. Run this subset without opening listening sockets:

```sh
node --test --experimental-test-coverage src/*.test.js server/roomService.test.js server/roomStore.test.js
```

The preceding 160-test unit/render subset measured 98.88% line coverage, 89.36% branch coverage, and 97.30% function coverage in the loaded JavaScript modules. Those percentages exclude the HTTP server, static-file serving module, and JSX source. The new trick summary JSX is exercised separately through static React rendering tests.

The full HTTP/WebSocket suite was rerun successfully before this release. The 16-player circular table was checked in browser frames at 360px, 768px, and 1280px widths, including seat detail selection, standard bidding, and enabled blind-bid controls. These are responsive viewport checks, not tests on physical iOS devices. Automated checks cover circular spacing, host mode settings, inclusive round boundaries, and generated player/spectator invitations reaching the correct server role.

Test suite scope:

- Complete maximum-hand-size rounds for every supported player count (2, 3, 4, 6, 8, 10, 12, 14, 16), all six deck counts, and both scoring modes where supported. Checks cover unique cards, legal computer actions, turn order, trick totals, histories, scoring, and immutable transitions.
- Scoring contracts, single team bids, positive blind bids, team bid limits, bag penalties, following suit, duplicate-card ties, and rejection of invalid or stale actions. Additional scoring checks compare individual and team contracts across negative/zero/positive scores, all five bag remainders, blind success/failure, and multiple bag penalties.
- Real WebSocket joining, starter selection, team swaps, private hands, renaming, disconnects, and rejoining for every supported player count.
- Room permissions, spectators, host transfer, reconnect deadlines, rematches, persistence, malformed messages, and malformed snapshots.
- Production HTTP assets, SPA fallback, HEAD requests, missing files, invalid URLs, traversal rejection, and continued service after file errors.
- Saved browser-session helpers, scorecard data/text/SVG, image-export success and failure, image sizing, and object-URL cleanup. Canvas and image APIs are mocked in export unit tests.

- Current-trick summaries for 8, 10, 12, 14, and 16 players in team and individual modes: high card, trump precedence, duplicate ties, player/team attribution, lead-suit names, empty-trick reset, and completed-set labels. Render tests verify visible text, escaping, red suits, deck labels, and live-region accessibility.
- Equal team sizes, alternating neighbors including the last/first seat, unique grid positions, every possible starter, and preservation of seat identities and teams on the next deal.

- Blind-bid controls remain visible with explicit double-score wording and an unavailable reason after revealing cards or outside the configured range. Tests cover waiting-player hand visibility and doubled contracts recorded in individual and team score history.

## Bugs fixed

- Game actions could cross phase boundaries: bidding during play or playing during bidding/trick completion could alter state. The server now checks action phases; the UI uses tested pure transition functions that also reject wrong phases, invalid bids, and wrong turns.
- Missing index files and other static-file failures could produce unhandled errors, while HEAD could incorrectly report success. Static serving now opens files before returning success, handles stream failures, and catches request errors.
- Host snapshots with missing players or invalid hand arrays could corrupt rooms or throw during publication. These are rejected before room state is changed.

## Remaining verification limits

Interactive UI testing of the latest changes has not been completed. React event wiring, responsive layouts, real canvas rendering, native share/clipboard/print dialogs, and multi-tab browser flows have not been exercised by this suite. Heartbeat termination and several uncommon error branches are also not fully covered. Passing tests and high coverage do not establish that every function or possible bug has been tested.

## Resource and mobile checks

- A 360px browser viewport verified the fixed mobile toolbar and one-tap bid navigation. The toolbar shows turn, lead suit, high card, player and team while keeping Table, Bid/My cards, and Scores reachable. This is not a physical-device Safari test.
- Build-time Brotli compresses the current JS/CSS from approximately 283 KB to 78 KB. HTTP tests cover gzip/Brotli negotiation, explicit disabled encodings, missing compressed variants, cache headers, HEAD, and 304 responses.
- A burst of 500 pending checkpoint updates produces one write with the latest state. Tests also cover updates during IO, write failures/retry, atomic persistence, and private file permissions.
- Local in-process simulation: 20 rooms, 320 players, 80 spectators, 4,600 messages; about 20.4 MiB RSS and 6.7 MiB heap. Socket sends were simulated and this excludes actual network/TLS queues, disk IO, long-running histories, and Render runtime overhead. It is not a production capacity guarantee.
- Slow WebSocket connections are terminated when queued output exceeds 2 MB, allowing normal player reconnection instead of unbounded memory growth.

- Combined b752840 table and score-history styling with host-controlled blind bidding: standard mode, inclusive round range, hidden-hand decisions, double scoring, and online range validation. The former circular-seat inspector and mobile dock are not rendered by this version.

- Four- and six-player teams bid individually in clockwise order. Tests verify summed contracts, independent hidden-hand decisions, mixed blind/normal scoring, shared bag penalties, and forwarding another teammate’s bid online. Larger games retain one bid per team.
