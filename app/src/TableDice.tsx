// The Dice tab at the table: how your dice look and roll, on this device. Picking and rolling them is on the stage itself
// (VTTER-345, StageTray.tsx). It names no game: a GameSet with no dice of its own has no colors to pick.
import { useState } from 'react'
import DiceColors from './dice/DiceColors.tsx'
import { loadMuted, saveMuted } from './dice/styles.ts'
import type { StyleSettings } from './engine/diceStyle.ts'
import type { DieKind } from './engine/polyhedra.ts'

interface Props {
  /** The dice of the Game's GameSet. */
  kinds: readonly DieKind[]
  styles: StyleSettings
  onStyles: (styles: StyleSettings) => void
  /** Dice roll across the stage. Off, their faces show at once and there is nothing to throw by hand. */
  motion: boolean
  onMotion: (on: boolean) => void
  /** You throw the dice for the rolls asked of you. */
  byHand: boolean
  onByHand: (on: boolean) => void
  /** The game asks for rolls: in a fight, or when the GM calls for one. */
  asks: boolean
}

export default function TableDice({ kinds, styles, onStyles, motion, onMotion, byHand, onByHand, asks }: Props) {
  const [muted, setMuted] = useState(loadMuted)
  return (
    <>
      <section className="panel" aria-labelledby="table-dice">
        <h2 id="table-dice">Dice settings</h2>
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
      {kinds.length > 0 && <DiceColors settings={styles} kinds={kinds} onChange={onStyles} />}
    </>
  )
}
