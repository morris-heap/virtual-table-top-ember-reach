// Who is in the fight the GM is about to start (VTTER-352), over the stage while the map takes the taps (useStartCombat.ts).
// The list has everyone the map does, for a keyboard or a screen reader, and stands open when there is nobody to tap.
import { useEffect, useRef } from 'react'
import { canPick, toChoose } from './engine/fightStart.ts'
import { FoeCounts, MapFoe, SetupChoices } from './FightFields.tsx'
import type { Combat } from './useStartCombat.ts'

export default function StartCombat({ gameSet, combat, busy }: { gameSet: string; combat: Combat; busy: boolean }) {
  const { picking, size, toggle } = combat
  const says = useRef<HTMLParagraphElement>(null)
  // The button that opened it has gone, so the focus comes here.
  useEffect(() => { says.current?.focus({ preventScroll: true }) }, [])
  if (!picking) return null
  const { setup, tokens, counts, chosen, note } = picking
  const onMap = (setup.tokens ?? []).filter(canPick)
  const besides = setup.foes.filter(f => Object.hasOwn(counts, f.id))
  const asks = toChoose(setup)
  return (
    <form
      className="stage-combat fight-start" aria-label="Start combat"
      onSubmit={e => { e.preventDefault(); if (size) combat.start() }}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        // It closes this alone, not the panel beside the stage too.
        e.stopPropagation()
        combat.cancel()
      }}
    >
      <p ref={says} tabIndex={-1} role="status">{note && `${note} `}{onMap.length ? 'Tap the enemies who fight.' : 'Pick the enemies who fight.'}</p>
      {asks.length > 0 && <SetupChoices setup={{ setup: asks }} chosen={chosen} onChosen={combat.setChosen} />}
      <button type="submit" className="account-btn primary" disabled={busy || !size}>{size ? `Start with ${size}` : 'Start'}</button>
      <button type="button" className="account-btn" onClick={combat.cancel}>Cancel</button>
      {onMap.length > 0
        ? (
          <details>
            <summary>Pick from a list</summary>
            <fieldset>
              <legend>On the map</legend>
              <ul className="rows">
                {onMap.map(t => <MapFoe key={t.id} gameSet={gameSet} token={t} checked={tokens.includes(t.id)} busy={busy} onCheck={() => toggle(t.id)} />)}
              </ul>
            </fieldset>
            {besides.length > 0 && <FoeCounts gameSet={gameSet} legend="Not on the map" foes={besides} counts={counts} onCounts={combat.setCounts} />}
          </details>
        )
        : <FoeCounts gameSet={gameSet} legend="Foes" foes={setup.foes} counts={counts} onCounts={combat.setCounts} bestiary />}
    </form>
  )
}
