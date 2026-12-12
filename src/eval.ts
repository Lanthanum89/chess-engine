import { type Board, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING } from './board'

// Centipawn values and piece-square tables from the "simplified evaluation function".
// Tables are written from white's side with rank 8 first, so white reads them flipped.
export const VALUE = [0, 100, 320, 330, 500, 900, 0]

const PST: number[][] = [
  [],
  [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
]

const KING_MIDDLE = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
]

const KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
]

// How far a square is from the centre of the board (0 to 6), for pushing a lone king to the edge
const CENTRE_DISTANCE = (file: number, rank: number) => Math.max(3 - file, file - 4) + Math.max(3 - rank, rank - 4)

const ENDGAME_MATERIAL = 2400

/** Score in centipawns from the side to move's point of view. */
export function evaluate(board: Board): number {
  const sq = board.sq
  let score = 0
  let whitePieces = 0
  let blackPieces = 0
  let pawns = 0
  let minors = 0
  let heavies = 0
  let whiteMaterial = 0
  let blackMaterial = 0

  for (let s = 0; s < 128; s++) {
    if (s & 0x88) {
      s += 7
      continue
    }
    const v = sq[s]
    if (v === 0) continue
    const type = v > 0 ? v : -v
    if (type === KING) continue
    const file = s & 7
    const rank = s >> 4
    if (v > 0) {
      const value = VALUE[type] + PST[type][(7 - rank) * 8 + file]
      score += value
      whiteMaterial += VALUE[type]
      if (type !== PAWN) whitePieces += VALUE[type]
    } else {
      const value = VALUE[type] + PST[type][rank * 8 + file]
      score -= value
      blackMaterial += VALUE[type]
      if (type !== PAWN) blackPieces += VALUE[type]
    }
    if (type === PAWN) pawns++
    else if (type === KNIGHT || type === BISHOP) minors++
    else if (type === ROOK || type === QUEEN) heavies++
  }

  // Bare kings, or one lone minor piece, cannot mate
  if (pawns === 0 && heavies === 0 && minors <= 1) return 0

  const endgame = whitePieces + blackPieces <= ENDGAME_MATERIAL
  const wk = board.kingSq[0]
  const bk = board.kingSq[1]
  const kingTable = endgame ? KING_END : KING_MIDDLE
  score += kingTable[(7 - (wk >> 4)) * 8 + (wk & 7)]
  score -= kingTable[(bk >> 4) * 8 + (bk & 7)]

  // Mop-up: when well ahead in the endgame, drive the lone king to the edge and bring the winning king close
  if (endgame) {
    const lead = whiteMaterial - blackMaterial
    if (lead >= 300 || lead <= -300) {
      const winnerIsWhite = lead > 0
      const loser = winnerIsWhite ? bk : wk
      const winner = winnerIsWhite ? wk : bk
      const kingDistance = Math.abs((loser & 7) - (winner & 7)) + Math.abs((loser >> 4) - (winner >> 4))
      const bonus = Math.round(4.7 * CENTRE_DISTANCE(loser & 7, loser >> 4) + 1.6 * (14 - kingDistance))
      score += winnerIsWhite ? bonus : -bonus
    }
  }

  return board.side * score
}

