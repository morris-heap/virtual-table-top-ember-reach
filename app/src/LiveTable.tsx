// The live table on a Game page (VTTER-87): the GM's Dread pot and each hero's live state and chips, the same for every
// member and updated as anyone changes them. You can change your own hero; the GM can change every hero and the Dread.
// Everyone else's rows are read-only. The API enforces all of this; the page only hides controls you can't use.
// The GM can end the adventure, which writes each hero's Wounds, Supply and leaving play back to their sheet (VTTER-229).
import { useState } from 'react'
import type { EndResult, Game, HeroLiveState, LiveHero } from './api/types.ts'
import { CHIP_COLOURS, canTakeChip, chipCount, chipWorth, LIVE, stepChips, type ChipColour } from './engine/live.ts'
import { memberName } from './engine/game.ts'
import { describeWriteBack } from './engine/writeBack.ts'
import type { LiveTable as Live } from './useLiveTable.ts'
import supplyData from '../../data/character.json'
import coreData from '../../data/core.json'
import heroData from '../../data/gamesets/emberreach/hero.json'

const SUPPLY_DICE: string[] = supplyData.supplyDice
const CONDITIONS: string[] = coreData.conditions
const OATHBREAKS_MAX = coreData.oathbreaks.max
const LEFT_PLAY = heroData.leftPlay.causes
const titleCase = (id: string) => id[0].toUpperCase() + id.slice(1)
const colourName = (c: ChipColour | 'mythic') => c[0].toUpperCase() + c.slice(1)

function Step({ label, value, show, canLower, canRaise, editable, onChange }: {
  label: string; value: number; show?: string; canLower: boolean; canRaise: boolean; editable: boolean
  onChange: (n: number) => void
}) {
  if (!editable) return <span className="live-value" aria-label={`${label} ${value}`}>{show ?? value}</span>
  return (
    <span className="cs-stepper">
      <button type="button" aria-label={`Lower ${label}`} disabled={!canLower} onClick={() => onChange(value - 1)}>−</button>
      <b aria-label={`${label} ${value}`}>{show ?? value}</b>
      <button type="button" aria-label={`Raise ${label}`} disabled={!canRaise} onClick={() => onChange(value + 1)}>+</button>
    </span>
  )
}

function HeroRow({ hero, name, heroes, set }: {
  hero: LiveHero; name: string; heroes: LiveHero[]; set: (patch: Partial<HeroLiveState>) => void
}) {
  const s = hero.state
  const edit = hero.canEdit
  return (
    <li className="row live-hero">
      <b>{name}</b>
      <div className="live-stats">
        <span className="live-stat">Grit{' '}
          <Step
            label={`${name} Grit`} value={s.grit} show={hero.max.grit === null ? `${s.grit}` : `${s.grit} / ${hero.max.grit}`}
            canLower={s.grit > 0} canRaise={hero.max.grit === null || s.grit < hero.max.grit} editable={edit}
            onChange={grit => set({ grit })}
          />
        </span>
        <span className="live-stat">Ember{' '}
          <Step
            label={`${name} Ember`} value={s.ember} show={hero.max.ember === null ? `${s.ember}` : `${s.ember} / ${hero.max.ember}`}
            canLower={s.ember > 0} canRaise={hero.max.ember === null || s.ember < hero.max.ember} editable={edit}
            onChange={ember => set({ ember })}
          />
        </span>
        <span className="live-stat">Wounds{' '}
          <Step
            label={`${name} Wounds`} value={s.wounds.length} show={`${s.wounds.length} / ${hero.max.woundSlots}`}
            canLower={s.wounds.length > 0} canRaise={s.wounds.length < hero.max.woundSlots} editable={edit}
            // A new Wound's Attribute is rolled at the table (§6.6); it is recorded on the sheet for now.
            onChange={n => set({ wounds: n > s.wounds.length ? [...s.wounds, ''] : s.wounds.slice(0, n) })}
          />
        </span>
        <label className="live-stat">
          <span>Supply</span>{' '}
          {edit
            ? (
              <select value={s.supplyDie} onChange={e => set({ supplyDie: e.target.value })} aria-label={`${name} Supply die`}>
                {SUPPLY_DICE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            )
            : <span className="live-value">{s.supplyDie}</span>}
        </label>
        <label className="check live-stat">
          <input type="checkbox" checked={s.down} disabled={!edit} onChange={e => set({ down: e.target.checked })} />
          <span>Down</span>
        </label>
        <label className="check live-stat">
          <input type="checkbox" checked={s.oathSpent} disabled={!edit} onChange={e => set({ oathSpent: e.target.checked })} />
          <span>Oath spent</span>
        </label>
        <span className="live-stat">Oathbreaks{' '}
          <Step
            label={`${name} Oathbreaks`} value={s.oathbreaks} canLower={s.oathbreaks > 0} canRaise={s.oathbreaks < OATHBREAKS_MAX}
            editable={edit} onChange={oathbreaks => set({ oathbreaks })}
          />
        </span>
        <label className="live-stat">
          <span>Left play</span>{' '}
          {edit
            ? (
              <select
                value={s.leftPlay ?? ''} aria-label={`${name} left play`}
                onChange={e => set({ leftPlay: e.target.value || null })}
              >
                <option value="">No</option>
                {LEFT_PLAY.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            )
            : <span className="live-value">{LEFT_PLAY.find(c => c.id === s.leftPlay)?.label ?? 'No'}</span>}
        </label>
      </div>
      <div className="live-conditions" aria-label={`${name} conditions`}>
        {edit
          ? CONDITIONS.map(c => (
            <label key={c} className="check">
              <input
                type="checkbox" checked={s.conditions.includes(c)}
                onChange={e => set({ conditions: e.target.checked ? [...s.conditions, c] : s.conditions.filter(x => x !== c) })}
              />
              <span>{titleCase(c)}</span>
            </label>
          ))
          : <span className="muted">{s.conditions.length ? s.conditions.map(titleCase).join(', ') : 'No conditions'}</span>}
      </div>
      <div className="live-chips" aria-label={`${name} chips`}>
        {[...CHIP_COLOURS.map(c => c.id), 'mythic' as const].map(colour => (
          <span key={colour} className={`live-chip live-chip-${colour}`}>
            {colourName(colour)}{' '}
            <Step
              label={`${name} ${colour} chips`} value={s.chips[colour]}
              canLower={s.chips[colour] > 0} canRaise={canTakeChip(hero, colour, heroes)} editable={edit}
              onChange={n => set({ chips: stepChips(s.chips, colour, n > s.chips[colour] ? 1 : -1) })}
            />
          </span>
        ))}
        <span className="muted">{chipCount(s.chips)} of {hero.max.chipCap} chips · worth {chipWorth(s.chips)} Heat</span>
      </div>
    </li>
  )
}

/** The GM's control to end the adventure: asks once, then shows what was written back. */
function EndAdventure({ end }: { end: Live['end'] }) {
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<EndResult | null>(null)
  const confirm = async () => {
    setWorking(true)
    const r = await end()
    setWorking(false)
    setAsking(false)
    if (r) setResult(r)
  }
  return (
    <div className="live-end">
      {!asking
        ? <button type="button" onClick={() => { setAsking(true); setResult(null) }}>End the adventure…</button>
        : (
          <p className="notice">
            Ending the adventure writes each character's Wounds, Supply die and leaving play to their sheet. Grit and Ember
            go back to full, and the table starts fresh.{' '}
            <button type="button" disabled={working} onClick={() => void confirm()}>End it and write back</button>{' '}
            <button type="button" disabled={working} onClick={() => setAsking(false)}>Cancel</button>
          </p>
        )}
      {result && (
        <div role="status">
          <p>The adventure ended.</p>
          {result.heroes.length > 0 && <ul>{result.heroes.map(r => <li key={r.heroId}>{r.name}: {describeWriteBack(r)}</li>)}</ul>}
        </div>
      )}
    </div>
  )
}

export default function LiveTable({ game, table }: { game: Game; table: Live }) {
  const { live, error, connected, change } = table
  const names = new Map(game.members.filter(m => m.hero).map(m => [m.hero!.id, m.hero!.name]))
  const who = (playerId: string) => {
    const m = game.members.find(x => x.playerId === playerId)
    return m ? memberName(m) : ''
  }
  return (
    <section className="panel" aria-labelledby="live-title">
      <div className="panel-head">
        <h2 id="live-title">The table</h2>
        <span className="muted" role="status">{connected ? 'Live' : 'Catching up every few seconds'}</span>
      </div>
      {!live
        ? <p className="muted">{error ?? 'Loading the table…'}</p>
        : (
          <>
            <p className="live-stat">Dread{' '}
              <Step
                label="Dread" value={live.dread} canLower={live.dread > 0} canRaise={live.dread < LIVE.dreadMax} editable={live.canSetDread}
                onChange={dread => void change({ dread })}
              />
            </p>
            {live.heroes.length === 0
              ? <p className="muted">No characters at the table yet.</p>
              : (
                <ul className="rows">
                  {live.heroes.map(h => (
                    <HeroRow
                      key={h.heroId} hero={h} name={names.get(h.heroId) ?? 'A character'} heroes={live.heroes}
                      set={patch => void change({ hero: { id: h.heroId, set: patch } })}
                    />
                  ))}
                </ul>
              )}
            {live.lastChange && (
              <p className="fine">
                Last change: {live.lastChange.what}
                {who(live.lastChange.playerId) && ` (by ${who(live.lastChange.playerId)})`}
              </p>
            )}
            {live.canSetDread && <EndAdventure end={table.end} />}
            {error && <p className="notice error" role="alert">{error}</p>}
          </>
        )}
    </section>
  )
}
