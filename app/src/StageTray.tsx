// Your dice along the bottom of the stage (VTTER-345): tap a kind to add one, then press Roll, or grab the dice lying above the
// tray and fling them. Nobody else sees them until they are thrown. Only the tray itself takes the pointer, so the map goes on
// working around it. It names no game: which kinds there are is the GameSet's, and one with none has no tray.
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import type { Picked } from '../../api/src/free-throws.ts'
import DieIcon from './dice/DieIcon.tsx'
import { addDie, canAdd, emptyPool, formatPool, MAX_PHYSICAL_DICE, physicalCount, removeDie, type Pool } from './engine/dicePool.ts'
import { styleFor, type StyleSettings } from './engine/diceStyle.ts'
import type { DieKind } from './engine/polyhedra.ts'

/** How far the pointer moves, in pixels, before it has picked the dice up. A tap on them does nothing. */
const PICK_UP = 6

export interface TrayProps {
  kinds: readonly DieKind[]
  pool: Pool
  onPool: (pool: Pool) => void
  styles: StyleSettings
  folded: boolean
  onFold: (on: boolean) => void
  /** Asks the API to throw these. Says whether it did. */
  onThrow: (dice: Picked) => Promise<boolean>
}

interface Props extends TrayProps {
  busy?: boolean
  /** The dice can be picked up and flung: they roll across the stage, and 3D runs here. */
  grabs: boolean
  /** Other dice are rolling, so these wait. */
  waits: boolean
  /** They are in your hand, or rolling. */
  away: boolean
  onGrab: (dice: Picked, at: PointerEvent) => void
}

export default function StageTray({ kinds, pool, onPool, styles, folded, onFold, onThrow, busy, grabs, waits, away, onGrab }: Props) {
  const dice = kinds.flatMap(kind => Array.from({ length: pool[kind] }, () => kind))
  const empty = dice.length === 0
  const picked = (): Picked => Object.fromEntries(kinds.filter(k => pool[k] > 0).map(k => [k, pool[k]]))

  // The focus follows the tray as it folds and opens.
  const root = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const follow = useRef(false)
  useEffect(() => {
    if (follow.current) (folded ? opener : root).current?.focus({ preventScroll: true })
    follow.current = false
  }, [folded])
  const fold = (on: boolean) => { follow.current = true; onFold(on) }

  const down = useRef<{ id: number; x: number; y: number } | null>(null)
  function onDown(e: ReactPointerEvent) {
    if (!e.isPrimary || e.button > 0 || waits || away || busy) return
    // The row keeps the pointer, so nothing under the dice sees it go by.
    e.currentTarget.setPointerCapture?.(e.pointerId)
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  function onMove(e: ReactPointerEvent) {
    const d = down.current
    if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) < PICK_UP) return
    down.current = null
    onGrab(picked(), e.nativeEvent)
  }
  const letGo = () => { down.current = null }

  if (folded) {
    return (
      <button ref={opener} type="button" className="btn stage-tray-open" aria-label={empty ? 'Open your dice' : `Open your dice: ${formatPool(pool)}`} onClick={() => fold(false)}>
        <DieIcon kind={kinds.at(-1)!} style={styleFor(styles, kinds.at(-1)!)} size={26} />
        {empty ? 'Dice' : `Dice (${dice.length})`}
      </button>
    )
  }
  return (
    <div ref={root} className="stage-tray" role="group" aria-label="Your dice" tabIndex={-1}>
      {grabs && !empty && (
        <div
          className={`stage-loose${away ? ' away' : waits ? ' waits' : ''}`} aria-hidden="true" title="Grab them and fling"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={letGo} onPointerCancel={letGo}
        >
          {dice.map((kind, i) => (
            <span key={i}><DieIcon kind={kind} style={styleFor(styles, kind)} face={kind === 'd100' ? undefined : Number(kind.slice(1))} size={44} /></span>
          ))}
        </div>
      )}
      <div className="stage-tray-bar">
        <div className="stage-kinds">
          {kinds.map(kind => (
            <span key={kind} className={pool[kind] > 0 ? 'stage-kind has' : 'stage-kind'}>
              {/* Never `disabled`, here or on Roll, so that the keyboard stays where it was. */}
              <button type="button" className="stage-kind-add" aria-label={`Add a ${kind}`} aria-disabled={!canAdd(pool, kind)} onClick={() => onPool(addDie(pool, kind))}>
                <DieIcon kind={kind} style={styleFor(styles, kind)} size={30} />
                <span>{kind}</span>
              </button>
              {pool[kind] > 0 && (
                <button
                  type="button" className="stage-kind-less" aria-label={`Take out a ${kind}, ${pool[kind]} in the tray`} title="Take one out"
                  onClick={e => {
                    if (pool[kind] === 1) (e.currentTarget.previousElementSibling as HTMLElement).focus()
                    onPool(removeDie(pool, kind))
                  }}
                >{pool[kind]}</button>
              )}
            </span>
          ))}
        </div>
        <div className="stage-tray-do">
          <p role="status">{empty ? 'Tap a die to add it' : formatPool(pool)}{physicalCount(pool) >= MAX_PHYSICAL_DICE && <span className="muted"> (full)</span>}</p>
          <button type="button" className="roll dice-roll" aria-disabled={empty || busy} onClick={() => { if (!empty && !busy) void onThrow(picked()) }}>Roll</button>
          <button type="button" className="btn ghost" onClick={() => onPool(emptyPool())}>Clear</button>
          <button type="button" className="btn ghost stage-tray-fold" aria-label="Fold your dice away" onClick={() => fold(true)}>▾</button>
        </div>
      </div>
    </div>
  )
}
