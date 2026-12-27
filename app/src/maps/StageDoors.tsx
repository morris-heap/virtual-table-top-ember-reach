// The doors on the stage map (VTTER-209): what each one is like now, and what this member can do to it, as the API says.
import { doorState, type DoorDo, type StageDoor } from './doorState.ts'

const SAYS: Record<Exclude<DoorDo, 'try'>, string> = {
  open: 'Open', shut: 'Shut', unlock: 'Unlock', lock: 'Lock', reveal: 'Show to players', hide: 'Hide from players',
}

interface Can {
  /** What the game calls trying a lock. */
  tryLock?: string
  busy?: boolean
  onDo: (id: string, does: DoorDo) => void
}

export function DoorButtons({ door, tryLock = 'Try the lock', busy, onDo }: Can & { door: StageDoor }) {
  return door.can.map(does => {
    const says = does === 'try' ? tryLock : SAYS[does]
    return <button key={does} type="button" className="chip" disabled={busy} aria-label={`${says}: ${door.label}`} onClick={() => onDo(door.id, does)}>{says}</button>
  })
}

/** Every door this member can do something to, for whoever can't tap the map. */
export function DoorList({ doors, title, ...can }: Can & { doors: StageDoor[]; title: string }) {
  if (!doors.length) return null
  return (
    <details className="stage-doors">
      <summary>{title} ({doors.length})</summary>
      <ul className="piece-key" aria-label={title}>
        {doors.map(d => (
          <li key={d.id}>
            <span>{d.label}</span>
            {doorState(d) && <span className="map-tag">{doorState(d)}</span>}
            <DoorButtons door={d} {...can} />
          </li>
        ))}
      </ul>
    </details>
  )
}
