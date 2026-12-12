export type Level = 'sleepy' | 'easy' | 'tricky' | 'clever' | 'master'

export const LEVELS: { id: Level; label: string }[] = [
  { id: 'sleepy', label: 'Sleepy' },
  { id: 'easy', label: 'Easy' },
  { id: 'tricky', label: 'Tricky' },
  { id: 'clever', label: 'Clever' },
  { id: 'master', label: 'Master' },
]

export interface LevelConfig {
  /** Plies searched. Iterative deepening stops here, or sooner when timeMs runs out. */
  depth: number
  /** Thinking time cap in milliseconds. The first ply always completes. */
  timeMs: number
  /** Search captures to the end, so it does not hang a piece on the last ply. Off for the gentlest levels. */
  quiescence: boolean
  /** Any move scoring within this many centipawns of the best can be chosen at random. Gives variety and human-sized slips. */
  margin: number
  /** Chance of ignoring the search and playing any legal move. */
  blunder: number
}

export const CONFIG: Record<Level, LevelConfig> = {
  sleepy: { depth: 1, timeMs: 100, quiescence: false, margin: 500, blunder: 0.6 },
  easy: { depth: 1, timeMs: 100, quiescence: false, margin: 150, blunder: 0.2 },
  tricky: { depth: 2, timeMs: 300, quiescence: true, margin: 60, blunder: 0.05 },
  clever: { depth: 3, timeMs: 600, quiescence: true, margin: 25, blunder: 0 },
  master: { depth: 6, timeMs: 1500, quiescence: true, margin: 8, blunder: 0 },
}
