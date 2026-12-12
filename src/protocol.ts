import type { UciMove } from './board'
import type { Level } from './levels'

export interface EngineRequest {
  id: number
  fen: string
  level: Level
}

export interface EngineResponse {
  id: number
  move: UciMove | null
  error?: string
}
