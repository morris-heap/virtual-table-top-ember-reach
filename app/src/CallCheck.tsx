// The GM calls for a check from the stage (VTTER-347): one button there whichever panel is open, the short form over the
// stage, then who has rolled and how it came out. The GM panel has the same form and results (CheckCalls.tsx).
import { useEffect, useId, useRef, useState } from 'react'
import type { Game, LiveChange, LiveView } from './api/types.ts'
import CallForm, { partyOf } from './CallForm.tsx'
import { Called, unsettled } from './CheckCalls.tsx'
import type { ReadyRoll } from './CheckRoll.tsx'
import { rollerOf } from './engine/roller.ts'
import { useCallDraft } from './useCallDraft.ts'

export default function CallCheck({ game, view, busy, change, onRoll, onClose }: {
  game: Game; view: LiveView; busy: boolean; change: (c: LiveChange) => Promise<boolean>; onRoll: (roll: ReadyRoll) => void; onClose: () => void
}) {
  const id = useId()
  const { draft, set, called: remember } = useCallDraft(game.id, view.gameSet)
  const [results, setResults] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  // The focus comes with whoever opened it, and stays in it as it goes from the form to the results and back.
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [results])
  const roller = rollerOf(view.gameSet)
  const called = view.calls?.called
  if (!roller?.table || !called) return null
  const party = partyOf(game, view)
  const shown = results && called.length > 0
  const last = called.at(-1)
  return (
    <section
      className="stage-call" role="dialog" aria-labelledby={id}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        // It closes this alone, not the panel beside the stage too.
        e.stopPropagation()
        onClose()
      }}
    >
      <div className="stage-call-head">
        <h2 id={id} ref={title} tabIndex={-1}>{shown ? 'Who has rolled' : 'Call a check'}</h2>
        {shown
          ? <button type="button" className="account-btn" onClick={() => setResults(false)}>Call another</button>
          : last && <button type="button" className="account-btn" onClick={() => setResults(true)}>Results</button>}
        <button type="button" className="account-btn stage-call-close" aria-label="Close" onClick={onClose}>×</button>
      </div>
      {shown
        ? (
          <>
            <p className="muted" role="status">{last!.seats.filter(s => s.result).length} of {last!.seats.length} rolled</p>
            <ul className="rows" aria-label="Called">
              {unsettled(called).map(c => <Called key={c.n} check={c} view={view} roller={roller} party={party} busy={busy} act={check => void change({ check })} onRoll={onRoll} />)}
            </ul>
          </>
        )
        : party.length === 0
          ? <p className="muted">Nobody has brought a character yet.</p>
          : (
            <CallForm
              game={game} roller={roller} party={party} draft={draft} set={set} busy={busy}
              onCall={call => void change({ check: { do: 'call', call } }).then(took => {
                if (!took) return
                remember()
                setResults(true)
              })}
            />
          )}
    </section>
  )
}
