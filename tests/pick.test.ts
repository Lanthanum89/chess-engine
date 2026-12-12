import { Chess } from 'chess.js'
import { describe, expect, test } from 'vitest'
import { createEngineClient, LEVELS, pickMove, type Level } from '../src'

const NO_BLUNDER = () => 0.99
const levels = LEVELS.map((l) => l.id)
const uci = (m: { from: string; to: string; promotion?: string } | null) => (m ? `${m.from}${m.to}${m.promotion ?? ''}` : null)

describe('pickMove', () => {
  test('returns null when the game is over', () => {
    const checkmate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    const stalemate = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'
    for (const level of levels) {
      expect(pickMove(checkmate, level)).toBeNull()
      expect(pickMove(stalemate, level)).toBeNull()
    }
  })

  test('always takes mate in one, even when the level would blunder', () => {
    const backRank = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1'
    for (const level of levels) expect(uci(pickMove(backRank, level, { rng: () => 0 }))).toBe('e1e8')
  })

  test.each(['tricky', 'clever', 'master'] as Level[])('%s wins a free queen', (level) => {
    const freeQueen = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1'
    expect(uci(pickMove(freeQueen, level, { rng: NO_BLUNDER }))).toBe('d1d5')
  })

  test.each(['clever', 'master'] as Level[])('%s does not hang its queen to a pawn', (level) => {
    // Black queen is attacked by the pawn on e4 and must move or capture, not stay on d5
    const fen = '4k3/8/8/3q4/4P3/8/8/4K3 b - - 0 1'
    const move = pickMove(fen, level, { rng: NO_BLUNDER })!
    expect(['d5e4', 'd5d4', 'd5d1', 'd5a5', 'd5b5', 'd5c5', 'd5f5', 'd5g5', 'd5h5']).toContain(uci(move))
    const chess = new Chess(fen)
    chess.move({ from: move.from, to: move.to })
    expect(chess.moves({ verbose: true }).some((m) => m.to === move.to && m.piece === 'p' && m.captured === 'q')).toBe(false)
  })

  test('always promotes to a queen', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1'
    for (const level of levels) {
      const move = pickMove(fen, level, { rng: NO_BLUNDER })!
      if (move.from === 'a7') expect(move.promotion).toBe('q')
    }
  })

  test('only plays legal moves at every level, from a busy middlegame', () => {
    const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
    const legal = new Chess(fen).moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`)
    for (const level of levels) {
      for (let i = 0; i < 3; i++) expect(legal).toContain(uci(pickMove(fen, level)))
    }
  }, 30_000)

  test('the same random numbers give the same move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    const seq = () => {
      let i = 0
      const values = [0.9, 0.3, 0.7, 0.1]
      return () => values[i++ % values.length]
    }
    expect(pickMove(fen, 'tricky', { rng: seq() })).toEqual(pickMove(fen, 'tricky', { rng: seq() }))
  })

  test('sleepy often plays a different move than master, but master is stable', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    const master = new Set(Array.from({ length: 4 }, () => uci(pickMove(fen, 'master'))))
    const sleepy = new Set(Array.from({ length: 30 }, () => uci(pickMove(fen, 'sleepy'))))
    expect(sleepy.size).toBeGreaterThan(3)
    expect(master.size).toBeLessThanOrEqual(4)
  })
})

describe('engine client', () => {
  test('falls back to searching on the main thread if the worker cannot start', async () => {
    const client = createEngineClient(() => {
      throw new Error('no workers here')
    })
    const move = await client.pickMove('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', 'easy')
    expect(uci(move)).toBe('e1e8')
  })

  test('a cancelled request rejects with an AbortError', async () => {
    const client = createEngineClient(() => {
      throw new Error('no workers here')
    })
    const controller = new AbortController()
    const pending = client.pickMove('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', 'easy', controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})
