import { Chess } from 'chess.js'
import { describe, expect, test } from 'vitest'
import { Board, perft, squareName, moveFrom, moveTo, movePromo } from '../src/board'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
const POS3 = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'
const POS4 = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'
const POS5 = 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8'

// Published perft counts (chessprogramming.org). A single wrong rule shows up as a wrong count.
const CASES: [string, string, number[]][] = [
  ['start position', START, [20, 400, 8902, 197281]],
  ['kiwipete', KIWIPETE, [48, 2039, 97862]],
  ['rook and pawn endgame', POS3, [14, 191, 2812, 43238]],
  ['promotions and castling', POS4, [6, 264, 9467]],
  ['promotion captures', POS5, [44, 1486, 62379]],
]

describe('perft', () => {
  for (const [name, fen, counts] of CASES) {
    test(name, () => {
      counts.forEach((expected, i) => {
        expect(perft(Board.fromFen(fen), i + 1)).toBe(expected)
      })
    })
  }
})

describe('against chess.js', () => {
  const key = (from: string, to: string, promotion?: string) => `${from}${to}${promotion ?? ''}`

  test('same legal moves across random games, including castling, en passant and promotion', () => {
    let seed = 12345
    const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
    let positions = 0
    for (let game = 0; game < 12; game++) {
      const chess = new Chess()
      for (let ply = 0; ply < 160 && !chess.isGameOver(); ply++) {
        const board = Board.fromFen(chess.fen())
        const ours = board.legalMoves().map((m) => key(squareName(moveFrom(m)), squareName(moveTo(m)), ['', '', 'n', 'b', 'r', 'q'][movePromo(m)]))
        const theirs = chess.moves({ verbose: true }).map((m) => key(m.from, m.to, m.promotion))
        expect(ours.sort()).toEqual(theirs.sort())
        positions++
        const moves = chess.moves()
        chess.move(moves[Math.floor(rand() * moves.length)])
      }
    }
    expect(positions).toBeGreaterThan(600)
  }, 60_000)

  test('make and unmake restore the position exactly', () => {
    for (const fen of [START, KIWIPETE, POS4, POS5]) {
      const board = Board.fromFen(fen)
      const before = [Array.from(board.sq), board.side, board.castling, board.ep, board.halfmove, [...board.kingSq]]
      for (const m of board.generate()) {
        board.makeMove(m)
        board.unmakeMove(m)
        expect([Array.from(board.sq), board.side, board.castling, board.ep, board.halfmove, [...board.kingSq]]).toEqual(before)
      }
    }
  })
})
