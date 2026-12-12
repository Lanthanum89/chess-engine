# chess-engine

A small chess engine for kids' games, shared by [Squishy Chess](https://github.com/Lanthanum89/squishy-chess) and [Football Chess](https://github.com/Lanthanum89/football-chess). Plain TypeScript, no runtime dependencies.

It is built to feel human at low levels and properly tricky at the top, not to rival Stockfish.

## How it plays

- **Board:** 0x88 mailbox with its own move generator. Checked against published perft counts and against `chess.js` over random games.
- **Search:** alpha-beta with iterative deepening, capture-first ordering, killer and history moves, quiescence search and check extensions. Roughly 600k nodes a second.
- **Evaluation:** material, piece-square tables, and a mop-up term that stops it shuffling in won endgames.
- **Levels are handicaps, not a different engine.** Each level sets a search depth, a time cap, and a margin. The engine picks at random among every move within the margin of the best, and sometimes plays any legal move. So low levels make human-sized slips instead of random nonsense.
- **Always takes mate in one**, at every level. Never under-promotes.

| Level | Depth | Time cap | Margin (cp) | Blunder chance |
| --- | --- | --- | --- | --- |
| sleepy | 1 | 100 ms | 500 | 60% |
| easy | 1 | 100 ms | 150 | 20% |
| tricky | 2 | 300 ms | 60 | 5% |
| clever | 3 | 600 ms | 25 | 0% |
| master | 6 | 1500 ms | 8 | 0% |

Tune them in `src/levels.ts`.

## Use

Install from GitHub, pinned to a tag or commit so a change here never breaks an app unexpectedly:

```bash
pnpm add github:Lanthanum89/chess-engine#<tag-or-commit>
```

The package ships TypeScript source, so your bundler compiles it. In a Vite app:

```ts
import { createEngineClient, LEVELS, type Level } from 'chess-engine'
import EngineWorker from 'chess-engine/worker?worker'

const engine = createEngineClient(() => new EngineWorker())

const controller = new AbortController()
const move = await engine.pickMove(fen, 'tricky', controller.signal)
// { from: 'e7', to: 'e5' }, or { from: 'a7', to: 'a8', promotion: 'q' }, or null if the game is over
```

- `pickMove(fen, level)` is also exported for a synchronous call, for example in tests.
- Aborting an in-flight request restarts the worker, so a stale search never delays the next move.
- If the worker cannot start, the client falls back to searching on the main thread.
- Moves use `chess.js` shapes (`from`, `to`, optional `promotion`), so they can go straight into `chess.move()`.

## Develop

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm lint
```

## Licence

MIT.
