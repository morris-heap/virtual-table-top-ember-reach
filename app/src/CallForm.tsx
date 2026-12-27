// The form the GM calls for a check with (VTTER-347): over the stage, and in the GM panel. What to roll, how hard and who are
// in sight, and the rest is under More. What can be picked, and every game word, is the Game's GameSet's.
import { useState } from 'react'
import { showsTargets, settingValues } from '../../api/src/game-settings.ts'
import { MAX_COUNT, MAX_TARGET, type CheckCall } from '../../api/src/table-checks.ts'
import type { Game, LiveView } from './api/types.ts'
import { checkSkillsOf, CHECK_KINDS, LIMITS, rulesOf } from './engine/adventure.ts'
import { askWords, callOf, hasMore, OTHER, otherRolls, THEIRS, type CallDraft } from './engine/callDraft.ts'
import type { RollerDef } from './engine/roller.ts'

const KIND_NAMES: Record<CheckCall['kind'], string> = { single: 'Each for themselves', group: 'As a group', contest: 'Against someone' }

export interface Seat { id: string; name: string }
/** The characters at the table, who may be asked. */
export const partyOf = (game: Game, view: LiveView): Seat[] =>
  view.characters.map(c => ({ id: c.characterId, name: game.members.find(m => m.character?.id === c.characterId)?.character?.name ?? 'A character' }))

interface PartProps { draft: CallDraft; set: (part: Partial<CallDraft>) => void }

export function WhoRolls({ draft, set, party }: PartProps & { party: Seat[] }) {
  return (
    <fieldset className="check-who">
      <legend>Who rolls</legend>
      {party.map(p => {
        const on = !draft.left.includes(p.id)
        return (
          <label key={p.id} className="check-pill">
            <input type="checkbox" checked={on} onChange={() => set({ left: on ? [...draft.left, p.id] : draft.left.filter(x => x !== p.id) })} />
            <span>{p.name}</span>
          </label>
        )
      })}
    </fieldset>
  )
}

export function SecretTick({ draft, set }: PartProps) {
  return (
    <label className="check">
      <input type="checkbox" checked={draft.secret} onChange={e => set({ secret: e.target.checked })} />
      <span>Secret: players see only their total, not how it came out</span>
    </label>
  )
}

export default function CallForm({ game, roller, party, draft, set, busy, apart = false, onCall }: PartProps & {
  game: Game; roller: RollerDef; party: Seat[]; busy: boolean
  /** Who rolls and Secret are elsewhere, because they hold for more than this form. */
  apart?: boolean
  onCall: (call: CheckCall) => void
}) {
  const rules = rulesOf(game.gameSet)
  const [more, setMore] = useState(() => hasMore(draft))
  const { contest } = roller.table!
  const cast = (['npcs', 'enemies'] as const).flatMap(list => (game.adventureContent?.[list] ?? []).map(x => ({ key: `${list} ${x.id}`, list, id: x.id, name: x.name })))
  const against = draft.kind === 'contest' && contest ? cast.find(x => x.key === draft.against) : undefined
  const asked = party.filter(p => !draft.left.includes(p.id))
  const call = callOf(draft, asked.map(p => p.id), cast, !!contest)
  const rolls = otherRolls(roller)
  const alone = rolls.includes(draft.attribute)
  const { modifier, targetLabel } = roller.check
  const told = !draft.secret && showsTargets(settingValues(game, game.gameSet), game.gameSet)
  const count = (text: string, value: number, change: (n: number) => void) => (
    <label className="field"><span>{text}</span>
      <input type="number" min={0} max={MAX_COUNT} value={value} onChange={e => change(Math.min(MAX_COUNT, Math.max(0, Math.trunc(Number(e.target.value)) || 0)))} />
    </label>
  )
  const attributes = rules.attributes.map(a => <option key={a}>{a}</option>)
  return (
    <form className="form check-form" onSubmit={e => { e.preventDefault(); if (!busy && call) onCall(call) }}>
      <div className="check-pair">
        <label className="field"><span>{rolls.length ? 'What to roll' : 'Attribute'}</span>
          <select value={draft.attribute} onChange={e => set({ attribute: e.target.value, ...(rolls.includes(e.target.value) ? { skill: '' } : {}) })}>
            {rolls.length
              ? <><optgroup label="Attribute">{attributes}</optgroup><optgroup label="From the sheet">{rolls.map(r => <option key={r}>{r}</option>)}</optgroup></>
              : attributes}
          </select>
        </label>
        <label className="field"><span>Skill</span>
          <select value={draft.skill} disabled={alone} onChange={e => set({ skill: e.target.value })}>
            <option value="">None</option>
            <option value={THEIRS}>The player picks</option>
            {checkSkillsOf(rules).map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      {!against && (
        <fieldset className="check-target">
          <legend>{targetLabel}. Players {told ? 'see it' : "don't see it"}.</legend>
          {rules.checks.difficulties.map(d => (
            <label key={d.dc} className="check-pill">
              <input type="radio" name="target" checked={draft.target === String(d.dc)} onChange={() => set({ target: String(d.dc) })} />
              <span>{d.dc}<small>{d.name}</small></span>
            </label>
          ))}
          <label className="check-other"><span>Other</span>
            <input
              type="number" inputMode="numeric" min={1} max={MAX_TARGET} value={draft.target === OTHER ? draft.other : ''}
              onChange={e => set({ target: OTHER, other: e.target.value })}
            />
          </label>
        </fieldset>
      )}
      {!apart && <WhoRolls draft={draft} set={set} party={party} />}
      {more && (
        <div className="check-more">
          <label className="field"><span>What for (only you see this)</span>
            <input value={draft.label} maxLength={LIMITS.checkLabelMax} onChange={e => set({ label: e.target.value })} />
          </label>
          <div className="check-pair">
            <label className="field"><span>How they roll</span>
              <select value={draft.kind} onChange={e => set({ kind: e.target.value as CheckCall['kind'] })}>{CHECK_KINDS.map(k => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select>
            </label>
            {draft.kind === 'contest' && contest && cast.length > 0 && (
              <label className="field"><span>Against</span>
                <select value={against?.key ?? ''} onChange={e => set({ against: e.target.value })}>
                  <option value="">Nobody listed</option>
                  {cast.map(x => <option key={x.key} value={x.key}>{x.name}</option>)}
                </select>
              </label>
            )}
            {against && (
              <>
                <label className="field"><span>Their Attribute</span>
                  <select value={draft.againstAttribute} onChange={e => set({ againstAttribute: e.target.value })}>{attributes}</select>
                </label>
                {count('Their skill, if they have it', draft.bonus, bonus => set({ bonus }))}
              </>
            )}
            {modifier && count(modifier.up.many, draft.ups, ups => set({ ups }))}
            {modifier && count(modifier.down.many, draft.downs, downs => set({ downs }))}
          </div>
          {!apart && <SecretTick draft={draft} set={set} />}
        </div>
      )}
      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy || !call}>{askWords(asked.map(p => p.name), party.length)}</button>
        <button type="button" className="account-btn" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button>
      </div>
    </form>
  )
}
