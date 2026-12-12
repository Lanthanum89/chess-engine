import { Board, movePromo, QUEEN, type UciMove } from './board'
import { CONFIG, type Level } from './levels'
import { MATE, Searcher, type ScoredMove } from './search'

export interface PickOptions {
  /** Random source in [0, 1). Inject a stub in tests. */
  rng?: () => number
  /** Clock in milliseconds. */
  now?: () => number
}

const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * Choose the computer's move for a position.
 * Always takes mate in one. Otherwise searches, then picks at random among the moves the level
 * counts as "good enough", with a level-dependent chance of playing any legal move instead.
 * Under-promotions are never played, which keeps the gentler levels from doing odd things at the back rank.
 */
export function pickMove(fen: string, level: Level, options: PickOptions = {}): UciMove | null {
  const rng = options.rng ?? Math.random
  const now = options.now ?? defaultNow
  const cfg = CONFIG[level]
  const board = Board.fromFen(fen)

  const moves = board.legalMoves().filter((m) => !movePromo(m) || movePromo(m) === QUEEN)
  if (moves.length === 0) return null
  if (moves.length === 1) return board.toUci(moves[0])

  for (const m of moves) {
    board.makeMove(m)
    const mate = board.isCheckmate()
    board.unmakeMove(m)
    if (mate) return board.toUci(m)
  }

  if (rng() < cfg.blunder) return board.toUci(moves[Math.floor(rng() * moves.length)])

  const searcher = new Searcher(board, cfg.quiescence, now)
  let ordered = moves
  let latest: ScoredMove[] | null = null
  const deadline = now() + cfg.timeMs
  for (let depth = 1; depth <= cfg.depth; depth++) {
    // The first ply always finishes so there is always an answer
    searcher.deadline = depth === 1 ? Infinity : deadline
    const result = searcher.searchRoot(ordered, depth, cfg.margin)
    if (!result) break
    latest = result
    // Best first next time, so the margin window tightens early
    ordered = [...result].sort((a, b) => b.score - a.score).map((r) => r.move)
    if (result.some((r) => r.exact && r.score >= MATE - 100)) break
    if (now() > deadline) break
  }
  if (!latest) return board.toUci(moves[0])

  const best = Math.max(...latest.filter((r) => r.exact).map((r) => r.score))
  // Never throw away a forced mate, or step into a forced loss, by treating them as "close enough"
  const margin = Math.abs(best) >= MATE - 100 ? 0 : cfg.margin
  const candidates = latest.filter((r) => r.exact && r.score >= best - margin)
  return board.toUci(candidates[Math.floor(rng() * candidates.length)].move)
}
