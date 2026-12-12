// Web Worker entry. In Vite: import EngineWorker from 'chess-engine/worker?worker'
import { pickMove } from './pick'
import type { EngineRequest, EngineResponse } from './protocol'

interface WorkerScope {
  onmessage: ((event: { data: EngineRequest }) => void) | null
  postMessage(message: EngineResponse): void
}

const scope = globalThis as unknown as WorkerScope

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ id: data.id, move: pickMove(data.fen, data.level) })
  } catch (error) {
    scope.postMessage({ id: data.id, move: null, error: String(error) })
  }
}
