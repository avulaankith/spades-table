# Testing

Run from the project root:

```sh
npm test
npm run test:coverage
npm run build
```

The HTTP and WebSocket integration tests open local listening sockets, so the test environment must permit that. Tests create temporary room stores and do not use `.data/rooms.json`. The WebSocket tests start and stop their own production server. Do not point `SPADES_TEST_WS_URL` at a live room service: these tests create rooms and simulate players leaving.

## Verified on 2026-12-18

161 tests passed, with no failures or skipped tests. The production build and `git diff --check` passed. Node's coverage report measured 95.91% line coverage, 90.84% branch coverage, and 95.67% function coverage in loaded JavaScript modules. JSX components are not included in those percentages.

Coverage includes:

- Complete maximum-hand-size rounds for every supported player count (2, 3, 4, 6, 8, 10, 12, 14, 16), all six deck counts, and both scoring modes where supported. Checks cover unique cards, legal computer actions, turn order, trick totals, histories, scoring, and immutable transitions.
- Scoring contracts, Nil, Blind Nil, Comeback Bid, bag penalties, team bid caps, following suit, duplicate-card ties, and rejection of invalid or stale actions.
- Real WebSocket joining, starter selection, team swaps, private hands, renaming, disconnects, and rejoining for every supported player count.
- Room permissions, spectators, host transfer, reconnect deadlines, rematches, persistence, malformed messages, and malformed snapshots.
- Production HTTP assets, SPA fallback, HEAD requests, missing files, invalid URLs, traversal rejection, and continued service after file errors.
- Saved browser-session helpers, scorecard data/text/SVG, image-export success and failure, image sizing, and object-URL cleanup. Canvas and image APIs are mocked in export unit tests.

## Bugs fixed

- Game actions could cross phase boundaries: bidding during play or playing during bidding/trick completion could alter state. The server now checks action phases; the UI uses tested pure transition functions that also reject wrong phases, invalid bids, and wrong turns.
- Missing index files and other static-file failures could produce unhandled errors, while HEAD could incorrectly report success. Static serving now opens files before returning success, handles stream failures, and catches request errors.
- Host snapshots with missing players or invalid hand arrays could corrupt rooms or throw during publication. These are rejected before room state is changed.

## Remaining verification limits

No connected browser was available for interactive UI testing. React event wiring, responsive layouts, real canvas rendering, native share/clipboard/print dialogs, and multi-tab browser flows have not been exercised by this suite. Heartbeat termination and several uncommon error branches are also not fully covered. Passing tests and high coverage do not establish that every function or possible bug has been tested.
