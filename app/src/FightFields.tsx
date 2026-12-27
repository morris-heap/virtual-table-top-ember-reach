// The fields for who is in a fight and how it is set up, shared by the button on the stage (StartCombat.tsx) and the form in
// the GM panel (FightTracker.tsx).
import type { FightSetup } from './api/types.ts'
import { readyFoes, type OnMap } from './engine/fightStart.ts'
import { outMark, pieceRulesOf } from './engine/pieces.ts'

/** The most of one foe the API takes. */
const MOST = 20

/** What the game calls a token that is out of play. */
function outLabel(gameSet: string) {
  const rules = pieceRulesOf(gameSet)
  return (rules && outMark(rules)?.label) ?? 'Out'
}

/** One foe on the map, to tick. */
export function MapFoe({ gameSet, token: t, checked, busy, onCheck }: { gameSet: string; token: OnMap; checked: boolean; busy: boolean; onCheck: (on: boolean) => void }) {
  return (
    <li className="row on-map">
      <label className="check">
        <input type="checkbox" checked={checked} disabled={busy} onChange={e => onCheck(e.target.checked)} />
        <span>{t.name}</span>
      </label>
      {t.skip === 'out' && <span className="map-tag">{outLabel(gameSet)}</span>}
      {t.skip === 'ally' && <span className="map-tag">Ally</span>}
      {t.skip === 'concealed' ? <span className="map-tag gm">GM only</span> : !t.shown && <span className="map-tag">Not shown yet</span>}
    </li>
  )
}

/** How many of each foe that isn't on the map. With `bestiary`, any ready-made foe of the game's can be added (VTTER-156). */
export function FoeCounts({ gameSet, legend, foes, counts, onCounts, bestiary = false }: {
  gameSet: string; legend: string; foes: FightSetup['foes']; counts: Record<string, number>; onCounts: (counts: Record<string, number>) => void; bestiary?: boolean
}) {
  const ready = bestiary ? readyFoes(gameSet, foes) : []
  const added = ready.filter(e => Object.hasOwn(counts, e.id))
  return (
    <fieldset>
      <legend>{legend}</legend>
      <ul className="rows">
        {[...foes, ...added].map(f => (
          <li key={f.id} className="row">
            <label className="field">
              <span>{f.name}</span>
              <input
                type="number" min={0} max={MOST} value={counts[f.id] ?? 0} aria-label={`How many: ${f.name}`}
                onChange={e => onCounts({ ...counts, [f.id]: Math.max(0, Math.min(MOST, Math.floor(Number(e.target.value)) || 0)) })}
              />
            </label>
          </li>
        ))}
      </ul>
      {ready.length > added.length && (
        <label className="field">
          <span>Add from the bestiary</span>
          <select value="" onChange={e => onCounts({ ...counts, [e.target.value]: 1 })}>
            <option value="" disabled>Pick a foe…</option>
            {ready.filter(e => !added.includes(e)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
      )}
    </fieldset>
  )
}

/** The choices the GameSet has the GM make as a fight starts. One the Game's settings answer is never here. */
export function SetupChoices({ setup, chosen, onChosen }: { setup: Pick<FightSetup, 'setup'>; chosen: Record<string, string>; onChosen: (chosen: Record<string, string>) => void }) {
  return setup.setup.map(s => (
    <label key={s.game} className="field">
      <span>{s.label}</span>
      <select value={chosen[s.game]} onChange={e => onChosen({ ...chosen, [s.game]: e.target.value })}>
        {s.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  ))
}
