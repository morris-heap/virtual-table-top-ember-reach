// A practice roll of one attack on the sheet, outside a Game (VTTER-89): type the number to beat, add what counts, and see
// what the attack would do. It changes nothing. The rules are the GameSet's own (its combat.json `practice` and published
// version), run by the table engine on this device, so this file names no game's words. Loaded only when someone rolls.
import { useMemo, useState } from 'react'
import fights from '../../../data/gamesets/fights.json'
import { sheetMaxima } from '../../../api/src/sheet-maxima.ts'
import { loadFightRules, type FightRules } from '../engine/gameset/fight.ts'
import { practiceLine, practise, type PracticeRoll as Roll } from '../engine/gameset/practice.ts'
import type { Answer } from '../engine/gameset/types.ts'
import type { CharacterSheet } from '../engine/sheet.ts'

const FILES = (fights as unknown as { gameSets: Record<string, { combat: unknown; version: unknown }> }).gameSets
const loaded = new Map<string, FightRules>()

function rulesOf(gameSet: string): FightRules | undefined {
  if (!Object.hasOwn(FILES, gameSet)) return undefined
  if (!loaded.has(gameSet)) loaded.set(gameSet, loadFightRules(FILES[gameSet]))
  return loaded.get(gameSet)
}

const deviceRng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

interface Props { sheet: CharacterSheet; gameSet: string; row: number; name: string; close: () => void }

export default function PracticeRoll({ rng = deviceRng, ...props }: Props & { rng?: () => number }) {
  const rules = rulesOf(props.gameSet)
  if (!rules?.def.practice) return <p className="cs-muted" role="status">This game has no practice rolls yet.</p>
  return <Panel {...props} rules={rules} rng={rng} />
}

function Panel({ sheet, gameSet, row, name, close, rules, rng }: Props & { rules: FightRules; rng: () => number }) {
  const { target, amounts, choices } = rules.def.practice!
  const character = useMemo(() => ({ sheet: sheet as Record<string, unknown>, maxima: sheetMaxima(sheet, gameSet) }), [sheet, gameSet])
  const line = useMemo(() => {
    try { return practiceLine(rules, character, row) } catch { return undefined }
  }, [rules, character, row])
  const [aim, setAim] = useState(String(target.default))
  const [added, setAdded] = useState<Record<string, number>>({})
  const [picked, setPicked] = useState<number[]>(() => choices.map(() => 0))
  const [out, setOut] = useState<Roll | { error: string } | null>(null)

  function roll(answers: Answer[] = [], draws: number[] = []) {
    try {
      setOut(practise(rules, character, row, { target: Number(aim), amounts: added, choices: picked }, rng, answers, draws))
    } catch (e) { setOut({ error: (e as Error).message }) }
  }
  // A question belongs to the roll that asked it, so changing the setup drops it.
  const set = (change: () => void) => { change(); setOut(null) }

  if (!line) return <p className="cs-muted" role="status">The app can't roll this line.</p>
  return (
    <section className="cs-practice" aria-label={`Practice roll: ${name}`}>
      <div className="cs-practice-head">
        <b>{line.name || name}</b> <span>{line.hit} to hit, {line.deals} damage</span>
        <button type="button" className="cs-pop-close" aria-label="Close practice roll" onClick={close}>✕</button>
      </div>
      <p className="cs-muted">A practice roll. It changes nothing on the sheet.</p>
      {line.warnings.map(w => <p key={w} className="cs-warn">{w}</p>)}
      <form onSubmit={e => { e.preventDefault(); roll() }}>
        <label className="field">
          <span>{target.label}</span>
          <input type="number" required min={target.min} max={target.max} step={1} value={aim} onChange={e => set(() => setAim(e.target.value))} />
        </label>
        {amounts.map(a => (
          <label key={a.value} className="field">
            <span>{a.label}</span>
            <select value={added[a.value] ?? 0} onChange={e => set(() => setAdded(x => ({ ...x, [a.value]: Number(e.target.value) })))}>
              {Array.from({ length: a.max + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        ))}
        {choices.map((c, i) => (
          <label key={c.label} className="field">
            <span>{c.label}</span>
            <select value={picked[i]} onChange={e => set(() => setPicked(p => p.map((x, j) => (j === i ? Number(e.target.value) : x))))}>
              {c.options.map((o, n) => <option key={o.label} value={n}>{o.label}</option>)}
            </select>
          </label>
        ))}
        <button type="submit" className="btn">Roll</button>
      </form>
      <div role="status" aria-live="polite">
        {out && 'error' in out && <p>{out.error}</p>}
        {out && 'ask' in out && (
          <>
            <p>{out.ask.label}?</p>
            <div className="fight-buttons" role="group" aria-label="Answer">
              {out.ask.options.map(o => <button key={o} type="button" className="chip" onClick={() => roll([...out.answers, o], out.draws)}>{o}</button>)}
            </div>
          </>
        )}
        {out && 'result' in out && (
          <>
            {out.result.map((r, i) => <p key={i}><b>{r}</b></p>)}
            <p className="cs-muted">Dice: {out.rolls.join('; ')}</p>
          </>
        )}
      </div>
    </section>
  )
}
