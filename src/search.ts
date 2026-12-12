import { Board, F_CAPTURE, F_EP, moveFlags, moveFrom, movePromo, moveTo, PAWN } from './board'
import { evaluate, VALUE } from './eval'

export const INF = 32000
export const MATE = 30000
const MAX_PLY = 64

export interface ScoredMove {
  move: number
  score: number
  /** False when the move only failed low against the margin window, so score is an upper bound. */
  exact: boolean
}

/** Alpha-beta search with iterative deepening support, move ordering and quiescence. */
export class Searcher {
  nodes = 0
  stopped = false
  deadline = Infinity
  private readonly killers = new Int32Array(MAX_PLY * 2)
  private readonly history = new Int32Array(128 * 128)

  constructor(
    private readonly board: Board,
    private readonly quiescence: boolean,
    private readonly now: () => number,
  ) {}

  /**
   * Search every root move to the given depth. Moves within `margin` of the best get exact scores.
   * Returns null if time ran out before the iteration finished.
   */
  searchRoot(moves: number[], depth: number, margin: number): ScoredMove[] | null {
    const b = this.board
    const results: ScoredMove[] = []
    let best = -INF
    for (const m of moves) {
      const lowBound = best === -INF ? -INF : best - margin
      b.makeMove(m)
      const score = -this.negamax(depth - 1, -INF, -lowBound, 1)
      b.unmakeMove(m)
      if (this.stopped) return null
      if (score > lowBound) {
        results.push({ move: m, score, exact: true })
        if (score > best) best = score
      } else results.push({ move: m, score, exact: false })
    }
    return results
  }

  private negamax(depth: number, alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 2047) === 0 && this.now() > this.deadline) this.stopped = true
    if (this.stopped) return 0
    const b = this.board
    if (b.halfmove >= 100) return 0
    if (ply >= MAX_PLY) return evaluate(b)
    const inCheck = b.inCheck()
    if (inCheck) depth++
    if (depth <= 0) return this.quiescence ? this.quiesce(alpha, beta, ply) : evaluate(b)

    const moves = b.generate()
    const scores = this.orderScores(moves, ply)
    let best = -INF
    let legal = 0
    for (let i = 0; i < moves.length; i++) {
      const m = pickNext(moves, scores, i)
      b.makeMove(m)
      if (b.movedIntoCheck()) {
        b.unmakeMove(m)
        continue
      }
      legal++
      const score = -this.negamax(depth - 1, -beta, -alpha, ply + 1)
      b.unmakeMove(m)
      if (this.stopped) return 0
      if (score > best) {
        best = score
        if (score > alpha) {
          alpha = score
          if (alpha >= beta) {
            if (!(moveFlags(m) & F_CAPTURE) && !movePromo(m)) this.recordQuietCutoff(m, depth, ply)
            break
          }
        }
      }
    }
    if (legal === 0) return inCheck ? -MATE + ply : 0
    return best
  }

  private quiesce(alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 2047) === 0 && this.now() > this.deadline) this.stopped = true
    if (this.stopped) return 0
    const b = this.board
    const standPat = evaluate(b)
    if (ply >= MAX_PLY || standPat >= beta) return standPat
    if (standPat > alpha) alpha = standPat
    const moves = b.generate(true)
    const scores = this.orderScores(moves, ply)
    for (let i = 0; i < moves.length; i++) {
      const m = pickNext(moves, scores, i)
      b.makeMove(m)
      if (b.movedIntoCheck()) {
        b.unmakeMove(m)
        continue
      }
      const score = -this.quiesce(-beta, -alpha, ply + 1)
      b.unmakeMove(m)
      if (this.stopped) return 0
      if (score >= beta) return score
      if (score > alpha) alpha = score
    }
    return alpha
  }

  private recordQuietCutoff(m: number, depth: number, ply: number) {
    const k = ply * 2
    if (this.killers[k] !== m) {
      this.killers[k + 1] = this.killers[k]
      this.killers[k] = m
    }
    const h = (moveFrom(m) << 7) | moveTo(m)
    this.history[h] = Math.min(this.history[h] + depth * depth, 50000)
  }

  private orderScores(moves: number[], ply: number): number[] {
    const sq = this.board.sq
    const scores: number[] = []
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i]
      const fl = moveFlags(m)
      const promo = movePromo(m)
      if (fl & F_CAPTURE) {
        const victim = fl & F_EP ? PAWN : Math.abs(sq[moveTo(m)])
        const attacker = Math.abs(sq[moveFrom(m)])
        scores.push(100000 + VALUE[victim] * 16 - VALUE[attacker] + (promo ? 1000 : 0))
      } else if (promo) scores.push(90000 + promo)
      else if (m === this.killers[ply * 2]) scores.push(80000)
      else if (m === this.killers[ply * 2 + 1]) scores.push(79000)
      else scores.push(this.history[(moveFrom(m) << 7) | moveTo(m)])
    }
    return scores
  }
}

/** Selection step: move the best remaining move to position i and return it. */
function pickNext(moves: number[], scores: number[], i: number): number {
  let best = i
  for (let j = i + 1; j < moves.length; j++) if (scores[j] > scores[best]) best = j
  if (best !== i) {
    const m = moves[best]
    moves[best] = moves[i]
    moves[i] = m
    const s = scores[best]
    scores[best] = scores[i]
    scores[i] = s
  }
  return moves[i]
}
