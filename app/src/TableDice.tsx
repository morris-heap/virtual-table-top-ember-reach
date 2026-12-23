// The dice tray at the table (VTTER-266): where your dice live. Pick any mix of the kinds the Game's GameSet puts in it, then
// roll them across the stage or pick them up and throw them yourself. The API rolls them, everyone sees them land, and the
// throw is written in the log. It names no game: a GameSet with no dice has no tray.
import { useState } from 'react'
import { tableDice, type Picked } from '../../api/src/free-throws.ts'
import DiceColors from './dice/DiceColors.tsx'
import DieIcon from './dice/DieIcon.tsx'
import { loadMuted, loadStyles, saveMuted, saveStyles } from './dice/styles.ts'
import { addDie, canAdd, emptyPool, formatPool, MAX_PHYSICAL_DICE, removeDie } from './engine/dicePool.ts'
import { styleFor } from './engine/diceStyle.ts'

interface Props {
  gameSet: string
  busy: boolean
  /** Dice roll across the stage. Off, their faces show at once and there is nothing to throw by hand. */
  motion: boolean
  onMotion: (on: boolean) => void
  /** You throw the dice for the rolls asked of you. */
  byHand: boolean
  onByHand: (on: boolean) => void
  /** The game asks for rolls: in a fight, or when the GM calls for one. */
  asks: boolean
  onRoll: (dice: Picked) => void
  /** Puts the dice in your hand over the stage. */
  onPickUp: (dice: Picked) => void
}

export default function TableDice({ gameSet, busy, motion, onMotion, byHand, onByHand, asks, onRoll, onPickUp }: Props) {
  const kinds = tableDice(gameSet)
  const [pool, setPool] = useState(emptyPool)
  const [styles, setStyles] = useState(loadStyles)
  const [muted, setMuted] = useState(loadMuted)
  const picked = (): Picked => Object.fromEntries(kinds.filter(k => pool[k] > 0).map(k => [k, pool[k]]))
  const empty = kinds.every(k => pool[k] === 0)
  return (
    <>
      {kinds.length > 0 && (
        <section className="panel" aria-labelledby="table-dice">
          <h2 id="table-dice">Dice</h2>
          <div className="dice-picker">
            {kinds.map(kind => (
              <div key={kind} className={pool[kind] > 0 ? 'die-pick has' : 'die-pick'}>
                <button type="button" className="die-tap" aria-label={`Add a ${kind}`} disabled={!canAdd(pool, kind)} onClick={() => setPool(p => addDie(p, kind))}>
                  <DieIcon kind={kind} style={styleFor(styles, kind)} />
                  <b>{kind}</b>
                </button>
                <div className="die-count">
                  <button type="button" aria-label={`Remove a ${kind}`} disabled={pool[kind] === 0} onClick={() => setPool(p => removeDie(p, kind))}>−</button>
                  <output aria-label={`${kind} count`}>{pool[kind]}</output>
                </div>
              </div>
            ))}
          </div>
          <div className="dice-throw">
            <p className="muted" role="status">{empty ? `Tap a die to add it, up to ${MAX_PHYSICAL_DICE} at once.` : formatPool(pool)}</p>
            <button type="button" className="roll dice-roll" disabled={empty || busy} onClick={() => onRoll(picked())}>Roll</button>
            {motion && <button type="button" className="btn" disabled={empty || busy} onClick={() => onPickUp(picked())}>Throw by hand</button>}
            <button type="button" className="btn ghost" disabled={empty} onClick={() => setPool(emptyPool())}>Clear</button>
          </div>
        </section>
      )}
      <section className="panel" aria-label="How dice roll">
        {asks && (
          <label className="check">
            <input type="checkbox" checked={byHand && motion} disabled={!motion} onChange={e => onByHand(e.target.checked)} />
            <span>Throw my own dice by hand when I am asked to roll. Off, they roll when I press the button.</span>
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={motion} onChange={e => onMotion(e.target.checked)} />
          <span>Roll dice across the stage. Off, they show their faces at once.</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={!muted} onChange={e => { setMuted(!e.target.checked); saveMuted(!e.target.checked) }} />
          <span>Sound when I throw by hand</span>
        </label>
      </section>
      {kinds.length > 0 && (
        <details className="dice-colors">
          <summary>Dice colors</summary>
          <DiceColors settings={styles} kinds={kinds} onChange={s => { setStyles(s); saveStyles(s) }} />
        </details>
      )}
    </>
  )
}
