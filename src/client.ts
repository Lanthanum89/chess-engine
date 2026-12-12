import type { UciMove } from './board'
import type { Level } from './levels'
import { pickMove } from './pick'
import type { EngineRequest, EngineResponse } from './protocol'

export interface EngineClient {
  /** Resolves with the computer's move, or null if the game is over. Rejects with an AbortError if cancelled. */
  pickMove(fen: string, level: Level, signal?: AbortSignal): Promise<UciMove | null>
  dispose(): void
}

function abortError() {
  return new DOMException('Cancelled', 'AbortError')
}

/**
 * Runs the engine in a worker so the UI stays smooth while it thinks.
 * If the worker cannot start, it quietly falls back to searching on the main thread.
 * Cancelling an in-flight request restarts the worker, so a stale search never delays the next one.
 */
export function createEngineClient(createWorker: () => Worker): EngineClient {
  let worker: Worker | null = null
  let broken = false
  let nextId = 1
  const pending = new Map<number, { resolve: (m: UciMove | null) => void; reject: (e: unknown) => void }>()

  function stop() {
    worker?.terminate()
    worker = null
  }

  function failAll(error: unknown) {
    for (const p of pending.values()) p.reject(error)
    pending.clear()
  }

  function start(): Worker | null {
    if (worker) return worker
    if (broken) return null
    try {
      const w = createWorker()
      w.onmessage = ({ data }: MessageEvent<EngineResponse>) => {
        const p = pending.get(data.id)
        if (!p) return
        pending.delete(data.id)
        if (data.error) p.reject(new Error(data.error))
        else p.resolve(data.move)
      }
      w.onerror = () => {
        broken = true
        stop()
        failAll(new Error('Engine worker failed'))
      }
      worker = w
      return w
    } catch {
      broken = true
      return null
    }
  }

  return {
    pickMove(fen, level, signal) {
      if (signal?.aborted) return Promise.reject(abortError())
      const w = start()
      if (!w) {
        // No worker available: search here instead, still asynchronously
        return new Promise((resolve, reject) => {
          setTimeout(() => {
            if (signal?.aborted) reject(abortError())
            else resolve(pickMove(fen, level))
          }, 0)
        })
      }
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        signal?.addEventListener(
          'abort',
          () => {
            if (!pending.delete(id)) return
            reject(abortError())
            stop()
          },
          { once: true },
        )
        const request: EngineRequest = { id, fen, level }
        w.postMessage(request)
      })
    },
    dispose() {
      stop()
      failAll(abortError())
    },
  }
}
