// A roll in the table log (VTTER-228): who, what, each die's face, and the total. The API sends how it came out to the GM
// alone, so only they see that line. What the dice are called is the GameSet's.
import { useState } from 'react'
import type { LogEntry } from './api/types.ts'
import DieIcon from './dice/DieIcon.tsx'
import { loadStyles } from './dice/styles.ts'
import { styleFor } from './engine/diceStyle.ts'
import { kindOf } from './engine/sharedDice.ts'

export default function RollCardBody({ roll }: { roll: NonNullable<LogEntry['roll']> }) {
  const [styles] = useState(loadStyles)
  return (
    <>
      <p className="roll-card-head"><b>{roll.who}</b> <span className="muted">{roll.what || 'Free roll'}</span></p>
      <p className="roll-card-dice">
        {roll.dice.map((d, i) => {
          const kind = kindOf(d.sides)
          return (
            <span key={i} className="roll-card-dice">
              {(i > 0 || d.minus) && <span aria-label={d.minus ? 'minus' : 'plus'}>{d.minus ? '−' : '+'}</span>}
              {d.faces.map((face, n) => {
                // Only the first die is the one whose face can count by itself.
                const natural = i === 0 && n === 0 && roll.natural === face
                return (
                  <span key={n} className={natural ? 'stage-roll-die natural' : 'stage-roll-die'} role="img" aria-label={`d${d.sides}: ${face}${natural ? ', natural' : ''}`}>
                    {kind ? <DieIcon kind={kind} style={styleFor(styles, kind)} face={face} size={28} /> : <span className="dice-chip">{face}</span>}
                  </span>
                )
              })}
              {d.name && <span className="muted">{d.name}</span>}
            </span>
          )
        })}
        {roll.added.map(a => <span key={a.label} className="muted">{a.value < 0 ? '−' : '+'} {Math.abs(a.value)} {a.label}</span>)}
        <b className="roll-card-total">= {roll.total}</b>
      </p>
      {roll.natural !== undefined && <p className="chip-tag">Natural {roll.natural}</p>}
      {roll.result && (
        <p className={`roll-card-result tone-${roll.result.tone}`}>
          <b>{roll.result.degree}</b> against {roll.result.dc}{roll.result.label && `: ${roll.result.label}`} <span className="muted">Only you see this line</span>
        </p>
      )}
    </>
  )
}
