// 0x88 mailbox board: pseudo-legal move generation, make/unmake, attack detection.
// Squares are rank * 16 + file, so (sq & 0x88) !== 0 means "off the board".

export const PAWN = 1
export const KNIGHT = 2
export const BISHOP = 3
export const ROOK = 4
export const QUEEN = 5
export const KING = 6

export type Side = 1 | -1

export const F_CAPTURE = 1
export const F_EP = 2
export const F_CASTLE = 4
export const F_DOUBLE = 8

// A move is packed into one number: from | to << 7 | promotion << 14 | flags << 17
export const moveFrom = (m: number) => m & 0x7f
export const moveTo = (m: number) => (m >> 7) & 0x7f
export const movePromo = (m: number) => (m >> 14) & 7
export const moveFlags = (m: number) => m >> 17
const mk = (from: number, to: number, promo: number, flags: number) => from | (to << 7) | (promo << 14) | (flags << 17)

const KNIGHT_D = [31, 33, 14, 18, -31, -33, -14, -18]
const KING_D = [1, -1, 16, -16, 15, -15, 17, -17]
const BISHOP_D = [15, 17, -15, -17]
const ROOK_D = [1, -1, 16, -16]

// Castling rights bits: 1 white king side, 2 white queen side, 4 black king side, 8 black queen side
const CASTLE_MASK = new Uint8Array(128).fill(15)
CASTLE_MASK[0] = 15 & ~2
CASTLE_MASK[4] = 15 & ~3
CASTLE_MASK[7] = 15 & ~1
CASTLE_MASK[112] = 15 & ~8
CASTLE_MASK[116] = 15 & ~12
CASTLE_MASK[119] = 15 & ~4

const PIECE_FROM_CHAR: Record<string, number> = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING }
const PROMO_CHAR = ['', '', 'n', 'b', 'r', 'q']
const STACK = 256

export function squareName(sq: number): string {
  return String.fromCharCode(97 + (sq & 7)) + String((sq >> 4) + 1)
}

export function parseSquare(name: string): number {
  return (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97)
}

export interface UciMove {
  from: string
  to: string
  promotion?: 'q' | 'r' | 'b' | 'n'
}

export class Board {
  readonly sq = new Int8Array(128)
  side: Side = 1
  castling = 0
  ep = -1
  halfmove = 0
  // [white king, black king]
  readonly kingSq = [4, 116]
  private ply = 0
  private readonly capStack = new Int8Array(STACK)
  private readonly castleStack = new Uint8Array(STACK)
  private readonly epStack = new Int16Array(STACK)
  private readonly halfStack = new Uint16Array(STACK)

  static fromFen(fen: string): Board {
    const b = new Board()
    const [place, stm = 'w', castle = '-', ep = '-', half = '0'] = fen.trim().split(/\s+/)
    const rows = place.split('/')
    for (let i = 0; i < 8; i++) {
      let file = 0
      for (const ch of rows[i] ?? '') {
        if (ch >= '1' && ch <= '8') {
          file += Number(ch)
          continue
        }
        const type = PIECE_FROM_CHAR[ch.toLowerCase()]
        const white = ch === ch.toUpperCase()
        const s = (7 - i) * 16 + file
        b.sq[s] = white ? type : -type
        if (type === KING) b.kingSq[white ? 0 : 1] = s
        file++
      }
    }
    b.side = stm === 'b' ? -1 : 1
    if (castle.includes('K')) b.castling |= 1
    if (castle.includes('Q')) b.castling |= 2
    if (castle.includes('k')) b.castling |= 4
    if (castle.includes('q')) b.castling |= 8
    b.ep = ep === '-' ? -1 : parseSquare(ep)
    b.halfmove = Number(half) || 0
    return b
  }

  isAttacked(s: number, by: Side): boolean {
    const sq = this.sq
    // Pawns: a white pawn on p attacks p + 15 and p + 17
    const pawn = by * PAWN
    const p1 = s - by * 15
    const p2 = s - by * 17
    if (!(p1 & 0x88) && sq[p1] === pawn) return true
    if (!(p2 & 0x88) && sq[p2] === pawn) return true
    const knight = by * KNIGHT
    for (let i = 0; i < 8; i++) {
      const t = s + KNIGHT_D[i]
      if (!(t & 0x88) && sq[t] === knight) return true
    }
    const king = by * KING
    for (let i = 0; i < 8; i++) {
      const t = s + KING_D[i]
      if (!(t & 0x88) && sq[t] === king) return true
    }
    const bishop = by * BISHOP
    const rook = by * ROOK
    const queen = by * QUEEN
    for (let i = 0; i < 4; i++) {
      const d = BISHOP_D[i]
      let t = s + d
      while (!(t & 0x88)) {
        const v = sq[t]
        if (v !== 0) {
          if (v === bishop || v === queen) return true
          break
        }
        t += d
      }
    }
    for (let i = 0; i < 4; i++) {
      const d = ROOK_D[i]
      let t = s + d
      while (!(t & 0x88)) {
        const v = sq[t]
        if (v !== 0) {
          if (v === rook || v === queen) return true
          break
        }
        t += d
      }
    }
    return false
  }

  inCheck(): boolean {
    return this.isAttacked(this.kingSq[this.side === 1 ? 0 : 1], (-this.side) as Side)
  }

  /** After makeMove: true if the side that just moved left its own king attacked. */
  movedIntoCheck(): boolean {
    return this.isAttacked(this.kingSq[this.side === 1 ? 1 : 0], this.side)
  }

  /** Pseudo-legal moves. With capturesOnly: captures and queen promotions (for quiescence search). */
  generate(capturesOnly = false): number[] {
    const out: number[] = []
    const sq = this.sq
    const us = this.side
    for (let f = 0; f < 128; f++) {
      if (f & 0x88) {
        f += 7
        continue
      }
      const piece = sq[f] * us
      if (piece <= 0) continue
      switch (piece) {
        case PAWN: {
          const dir = us === 1 ? 16 : -16
          const rank = f >> 4
          const promoRank = us === 1 ? 6 : 1
          const startRank = us === 1 ? 1 : 6
          const one = f + dir
          if (sq[one] === 0) {
            if (rank === promoRank) this.pushPromos(out, f, one, 0, capturesOnly)
            else if (!capturesOnly) {
              out.push(mk(f, one, 0, 0))
              if (rank === startRank && sq[one + dir] === 0) out.push(mk(f, one + dir, 0, F_DOUBLE))
            }
          }
          for (let i = 0; i < 2; i++) {
            const t = one + (i === 0 ? -1 : 1)
            if (t & 0x88) continue
            const target = sq[t] * us
            if (target < 0) {
              if (rank === promoRank) this.pushPromos(out, f, t, F_CAPTURE, capturesOnly)
              else out.push(mk(f, t, 0, F_CAPTURE))
            } else if (target === 0 && t === this.ep) out.push(mk(f, t, 0, F_CAPTURE | F_EP))
          }
          break
        }
        case KNIGHT:
          for (let i = 0; i < 8; i++) this.step(out, f, f + KNIGHT_D[i], us, capturesOnly)
          break
        case KING: {
          for (let i = 0; i < 8; i++) this.step(out, f, f + KING_D[i], us, capturesOnly)
          if (!capturesOnly) this.castlingMoves(out, f, us)
          break
        }
        case BISHOP:
          for (let i = 0; i < 4; i++) this.slide(out, f, BISHOP_D[i], us, capturesOnly)
          break
        case ROOK:
          for (let i = 0; i < 4; i++) this.slide(out, f, ROOK_D[i], us, capturesOnly)
          break
        case QUEEN:
          for (let i = 0; i < 4; i++) this.slide(out, f, BISHOP_D[i], us, capturesOnly)
          for (let i = 0; i < 4; i++) this.slide(out, f, ROOK_D[i], us, capturesOnly)
          break
      }
    }
    return out
  }

  private pushPromos(out: number[], f: number, t: number, flags: number, queenOnly: boolean) {
    out.push(mk(f, t, QUEEN, flags))
    if (queenOnly) return
    out.push(mk(f, t, ROOK, flags), mk(f, t, BISHOP, flags), mk(f, t, KNIGHT, flags))
  }

  private step(out: number[], f: number, t: number, us: Side, capturesOnly: boolean) {
    if (t & 0x88) return
    const v = this.sq[t] * us
    if (v > 0) return
    if (v < 0) out.push(mk(f, t, 0, F_CAPTURE))
    else if (!capturesOnly) out.push(mk(f, t, 0, 0))
  }

  private slide(out: number[], f: number, d: number, us: Side, capturesOnly: boolean) {
    let t = f + d
    while (!(t & 0x88)) {
      const v = this.sq[t] * us
      if (v === 0) {
        if (!capturesOnly) out.push(mk(f, t, 0, 0))
      } else {
        if (v < 0) out.push(mk(f, t, 0, F_CAPTURE))
        return
      }
      t += d
    }
  }

  private castlingMoves(out: number[], f: number, us: Side) {
    const base = us === 1 ? 0 : 112
    const rights = us === 1 ? this.castling & 3 : (this.castling >> 2) & 3
    if (!rights || f !== base + 4) return
    const sq = this.sq
    const them = (-us) as Side
    if (this.isAttacked(f, them)) return
    if ((rights & 1) && sq[base + 7] === us * ROOK && sq[base + 5] === 0 && sq[base + 6] === 0 && !this.isAttacked(base + 5, them))
      out.push(mk(f, base + 6, 0, F_CASTLE))
    if (
      (rights & 2) && sq[base] === us * ROOK && sq[base + 1] === 0 && sq[base + 2] === 0 && sq[base + 3] === 0 &&
      !this.isAttacked(base + 3, them)
    )
      out.push(mk(f, base + 2, 0, F_CASTLE))
  }

  makeMove(m: number) {
    const sq = this.sq
    const f = moveFrom(m)
    const t = moveTo(m)
    const promo = movePromo(m)
    const fl = moveFlags(m)
    const us = this.side
    const piece = sq[f]
    const i = this.ply++
    this.capStack[i] = fl & F_EP ? -us * PAWN : sq[t]
    this.castleStack[i] = this.castling
    this.epStack[i] = this.ep
    this.halfStack[i] = this.halfmove

    sq[t] = promo ? us * promo : piece
    sq[f] = 0
    if (fl & F_EP) sq[t - us * 16] = 0
    if (piece * us === KING) {
      this.kingSq[us === 1 ? 0 : 1] = t
      if (fl & F_CASTLE) {
        if (t > f) {
          sq[t - 1] = sq[t + 1]
          sq[t + 1] = 0
        } else {
          sq[t + 1] = sq[t - 2]
          sq[t - 2] = 0
        }
      }
    }
    this.castling &= CASTLE_MASK[f] & CASTLE_MASK[t]
    this.ep = fl & F_DOUBLE ? f + us * 16 : -1
    this.halfmove = piece * us === PAWN || fl & F_CAPTURE ? 0 : this.halfmove + 1
    this.side = (-us) as Side
  }

  unmakeMove(m: number) {
    const sq = this.sq
    const f = moveFrom(m)
    const t = moveTo(m)
    const promo = movePromo(m)
    const fl = moveFlags(m)
    const us = (-this.side) as Side
    const i = --this.ply
    this.side = us
    const piece = promo ? us * PAWN : sq[t]
    sq[f] = piece
    if (fl & F_EP) {
      sq[t] = 0
      sq[t - us * 16] = this.capStack[i]
    } else sq[t] = this.capStack[i]
    if (piece * us === KING) {
      this.kingSq[us === 1 ? 0 : 1] = f
      if (fl & F_CASTLE) {
        if (t > f) {
          sq[t + 1] = sq[t - 1]
          sq[t - 1] = 0
        } else {
          sq[t - 2] = sq[t + 1]
          sq[t + 1] = 0
        }
      }
    }
    this.castling = this.castleStack[i]
    this.ep = this.epStack[i]
    this.halfmove = this.halfStack[i]
  }

  /** Fully legal moves for the side to move. */
  legalMoves(): number[] {
    const legal: number[] = []
    for (const m of this.generate()) {
      this.makeMove(m)
      if (!this.movedIntoCheck()) legal.push(m)
      this.unmakeMove(m)
    }
    return legal
  }

  hasLegalMove(): boolean {
    for (const m of this.generate()) {
      this.makeMove(m)
      const ok = !this.movedIntoCheck()
      this.unmakeMove(m)
      if (ok) return true
    }
    return false
  }

  isCheckmate(): boolean {
    return this.inCheck() && !this.hasLegalMove()
  }

  toUci(m: number): UciMove {
    const promo = movePromo(m)
    const move: UciMove = { from: squareName(moveFrom(m)), to: squareName(moveTo(m)) }
    if (promo) move.promotion = PROMO_CHAR[promo] as UciMove['promotion']
    return move
  }
}

/** Number of leaf positions at the given depth. Used to prove move generation against known counts. */
export function perft(board: Board, depth: number): number {
  if (depth === 0) return 1
  let nodes = 0
  for (const m of board.generate()) {
    board.makeMove(m)
    if (!board.movedIntoCheck()) nodes += depth === 1 ? 1 : perft(board, depth - 1)
    board.unmakeMove(m)
  }
  return nodes
}
