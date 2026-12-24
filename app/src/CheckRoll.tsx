// Rolling a check at the table (VTTER-228): what the GM asked you to roll, and rolls you make by yourself. You are told what
// to roll and what weighs on it, never what it is for, and how hard it is only where the Game shows that (VTTER-333). The words for the counts,
// the tokens and what may be staked are the GameSet's.
import { useState } from 'react'
import type { LiveChange, LiveView } from './api/types.ts'
import { checkSkillsOf, rulesOf } from './engine/adventure.ts'
import { propsOf, tokensOf } from './engine/live.ts'
import { rollerOf, type RollerDef } from './engine/roller.ts'
import { checkDice, rollName, stakesFor, weighsOn } from './engine/tableCheck.ts'
import type { DiceInHand } from './StageDice.tsx'

export type Prompt = NonNullable<LiveView['calls']>['prompts'][number]
/** A roll about to be made: the change to send, and the dice, for someone who throws their own. */
export interface ReadyRoll { key: string; label: string; dice: DiceInHand['dice']; change: LiveChange }

const plural = (n: number, m: { one: string; many: string }) => `${n} ${n === 1 ? m.one : m.many}`

/** One roll someone was asked for. */
export function CheckRoll({ view, prompt, busy, verb = 'Roll', named = false, onRoll }: {
  view: LiveView; prompt: Prompt; busy: boolean; verb?: string
  /** Says whose roll it is, for the GM. */
  named?: boolean
  onRoll: (roll: ReadyRoll) => void
}) {
  const roller = rollerOf(view.gameSet)
  const [skill, setSkill] = useState('')
  const [picked, setPicked] = useState('')
  if (!roller) return null
  const { modifier } = roller.check
  const tokens = roller.tokens
  const held = tokens ? tokensOf(view.characters.find(c => c.characterId === prompt.characterId)?.state[tokens.prop.id]) : {}
  const stakes = stakesFor(roller, held)
  const stake = stakes.find(s => s.id === picked)
  const what = rollName(prompt.attribute, prompt.skill ?? skill)
  const ups = prompt.ups + (stake?.ups ?? 0)
  const helped = prompt.helper?.gave ? roller.table?.help?.ups ?? 0 : 0
  const label = (id: string) => propsOf(view).character.find(p => p.id === id)?.label ?? id
  const notes = modifier ? [
    ...prompt.weighs.map(w => `${label(w.live)}: ${plural(w.count, modifier.down)}`),
    ...(prompt.hindered === undefined ? [] : [`${prompt.hindered}: ${plural(roller.table?.potSpend?.downs ?? 0, modifier.down)}`]),
    ...(helped ? [`${prompt.helper!.who} helps: ${plural(helped, modifier.up)}`] : []),
  ] : []
  return (
    <div className="check-roll">
      <p><b>{named ? `${prompt.who}: ${what}` : `Roll ${what}`}</b>{prompt.target !== undefined && ` ${roller.check.targetLabel} ${prompt.target}`}</p>
      {modifier && (ups > 0 || prompt.downs > 0) && (
        <p className="muted">
          {[...(ups ? [plural(ups, modifier.up)] : []), ...(prompt.downs ? [plural(prompt.downs, modifier.down)] : [])].join(', ')}
          {notes.length > 0 && ` (${notes.join('; ')})`}
        </p>
      )}
      {prompt.helper && !prompt.helper.gave && <p className="muted" role="status">{prompt.helper.who} can help. Wait for them, or roll now.</p>}
      {prompt.skill === null && (
        <label className="field">
          <span>Which skill fits?</span>
          <select value={skill} disabled={busy} onChange={e => setSkill(e.target.value)}>
            <option value="">{prompt.attribute} alone</option>
            {checkSkillsOf(rulesOf(view.gameSet)).map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
      )}
      {stakes.length > 0 && (
        <label className="field">
          <span>Before you roll</span>
          <select value={stake ? picked : ''} disabled={busy} onChange={e => setPicked(e.target.value)}>
            <option value="">Just roll</option>
            {stakes.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      )}
      <button
        type="button" className="roll dice-roll" disabled={busy}
        onClick={() => onRoll({
          key: `check ${prompt.n} ${prompt.characterId}`, label: `${what}.`, dice: checkDice(roller, ups, prompt.downs),
          change: {
            check: {
              do: 'roll', n: prompt.n, characterId: prompt.characterId,
              ...(prompt.skill === null ? { skill } : {}), ...(stake ? { stake: stake.stake } : {}),
            },
          },
        })}
      >
        {verb}
      </button>
    </div>
  )
}

/** Over the stage: the rolls the GM asked of your character, one at a time, and the help asked of it. */
export function CheckPrompts({ view, own, busy, change, onRoll }: {
  view: LiveView; own?: string; busy: boolean; change: (c: LiveChange) => Promise<boolean>; onRoll: (roll: ReadyRoll) => void
}) {
  const prompt = view.calls?.prompts.find(p => p.characterId === own)
  const helps = view.calls?.helps ?? []
  if (!prompt && !helps.length) return null
  return (
    <div className="stage-check" role="group" aria-label="The Game Master asks">
      {helps.map(h => (
        <p key={`${h.n} ${h.characterId}`} className="check-help">
          <span>{h.helper} can help {h.who}, and shares what comes of it.</span>
          <button type="button" className="btn" disabled={busy} onClick={() => void change({ check: { do: 'help', n: h.n, characterId: h.characterId } })}>Help</button>
        </p>
      ))}
      {prompt && <CheckRoll key={`${prompt.n} ${prompt.characterId}`} view={view} prompt={prompt} busy={busy} onRoll={onRoll} />}
    </div>
  )
}

/** On your sheet's place at the table: a roll nobody called for. The table sees your total. */
export function SheetRoll({ view, own, busy, onRoll, attribute: tapped, onClose }: {
  view: LiveView; own?: string; busy: boolean; onRoll: (roll: ReadyRoll) => void
  /** The one tapped on the docked sheet, so only the skill is left to pick (VTTER-261), and how to put this away. */
  attribute?: string; onClose?: () => void
}) {
  const roller: RollerDef | undefined = rollerOf(view.gameSet)
  const rules = rulesOf(view.gameSet)
  const [picked, setAttribute] = useState(rules.checks.default.attribute)
  const attribute = tapped ?? picked
  const [skill, setSkill] = useState('')
  const me = view.characters.find(c => c.characterId === own)
  if (!roller?.table || !view.calls || !me) return null
  const downs = weighsOn(roller.table, me.state, attribute).reduce((n, w) => n + w.count, 0)
  return (
    <section className={tapped ? 'play-roll' : 'panel'} aria-labelledby="sheet-roll">
      {tapped ? <h3 id="sheet-roll">Roll {tapped}</h3> : <h2 id="sheet-roll">Roll a {roller.check.name}</h2>}
      <div className="check-pair">
        {!tapped && <label className="field"><span>Attribute</span>
          <select value={attribute} onChange={e => setAttribute(e.target.value)}>{rules.attributes.map(a => <option key={a}>{a}</option>)}</select>
        </label>}
        <label className="field"><span>Skill</span>
          <select value={skill} onChange={e => setSkill(e.target.value)}>
            <option value="">None</option>
            {checkSkillsOf(rules).map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <div className="form-actions">
        <button
          type="button" className="roll dice-roll" disabled={busy}
          onClick={() => onRoll({
            key: `sheet ${attribute} ${skill}`, label: `${rollName(attribute, skill)}.`, dice: checkDice(roller, 0, downs),
            change: { check: { do: 'free', characterId: me.characterId, attribute, skill } },
          })}
        >
          Roll
        </button>
        {onClose && <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>}
        {downs > 0 && roller.check.modifier && <span className="muted">{plural(downs, roller.check.modifier.down)}</span>}
      </div>
      <p className="fine">Everyone at the table sees your total.</p>
    </section>
  )
}
