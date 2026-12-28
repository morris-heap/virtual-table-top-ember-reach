// The Dice tab at the table: how your dice look and roll, on this device, and what happens when you are asked to
// roll (VTTER-347), whose Roll for me the API keeps for all your devices. Picking and rolling them is on the stage itself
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
  /** Your dice roll as soon as the GM calls for a check (VTTER-347), on every device. Undefined where the GM never asks you for one. */
  auto?: boolean
  onAuto: (on: boolean) => void
  /** Your hand is drawn for you as each round of a fight starts (VTTER-360), on every device. Undefined where that isn't yours to choose. */
  autoDraw?: boolean
  onAutoDraw?: (on: boolean) => void
  /** The game has fights, whose rolls the choice above leaves alone. */
  fights: boolean
  /** The game asks for rolls: in a fight, or when the GM calls for one. */
  asks: boolean
}

const CHOICES = [
  { id: 'auto', name: 'Roll for me', says: 'As soon as the GM calls a check. Nothing is bet or spent, and nobody can help first. If the skill is mine to pick, I am asked.' },
  { id: 'ask', name: 'Ask me first', says: 'I press Roll when I am ready.' },
  { id: 'hand', name: 'I throw my own', says: 'The dice wait in my hand.' },
] as const

const DRAWS = [
  { auto: false, name: 'I roll for it', says: 'As each round starts, the draw waits for me.' },
  { auto: true, name: 'Draw it for me', says: 'As soon as a round starts, with the same roll.' },
] as const

export default function TableDice({ kinds, styles, onStyles, motion, onMotion, byHand, onByHand, auto, onAuto, autoDraw, onAutoDraw, fights, asks }: Props) {
  const [muted, setMuted] = useState(loadMuted)
  const choice = auto ? 'auto' : byHand && motion ? 'hand' : 'ask'
  const hand = (text: string) => (
    <label className="check">
      <input type="checkbox" checked={byHand && motion} disabled={!motion} onChange={e => onByHand(e.target.checked)} />
      <span>{text}</span>
    </label>
  )
  return (
    <>
      <section className="panel" aria-labelledby="table-dice">
        <h2 id="table-dice">Dice settings</h2>
        {auto === undefined
          ? asks && hand('Throw my own dice by hand when I am asked to roll. Off, they roll when I press the button.')
          : (
            <fieldset className="roll-choice">
              <legend>When I'm asked to roll</legend>
              {CHOICES.map(c => (
                <label key={c.id} className="check">
                  <input
                    type="radio" name="when-asked" checked={choice === c.id} disabled={c.id === 'hand' && !motion}
                    onChange={() => {
                      if ((c.id === 'auto') !== auto) onAuto(c.id === 'auto')
                      // Your dice in a fight stay as they were: Roll for me is for what the GM calls.
                      if (c.id !== 'auto') onByHand(c.id === 'hand')
                    }}
                  />
                  <span><b>{c.name}</b><br /><small className="muted">{c.says}</small></span>
                </label>
              ))}
              {auto && fights && hand('In a fight, throw my own dice by hand. Off, they roll when I press the button.')}
            </fieldset>
          )}
        {autoDraw !== undefined && (
          <fieldset className="roll-choice">
            <legend>My hand in a fight</legend>
            {DRAWS.map(d => (
              <label key={d.name} className="check">
                <input type="radio" name="my-hand" checked={autoDraw === d.auto} onChange={() => onAutoDraw?.(d.auto)} />
                <span><b>{d.name}</b><br /><small className="muted">{d.says}</small></span>
              </label>
            ))}
          </fieldset>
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
