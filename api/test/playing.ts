// A table whose adventure is under way, for tests about what happens in play rather than about starting it (VTTER-230).
import { emptyState, type LiveState } from '../src/live.ts'
import type { PlayStatus } from '../src/play.ts'

export const playing = (status: PlayStatus = 'running'): LiveState =>
  ({ ...emptyState(3, false), play: { status, session: status === 'new' ? 0 : 1, startedAt: null, played: [] } })
