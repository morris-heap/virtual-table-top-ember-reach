// The live table on a Game page (VTTER-87): the GM's Dread pot and each hero's live state and chips, the same for every
// member and updated as anyone changes them. You can change your own hero; the GM can change every hero and the Dread.
// Everyone else's rows are read-only. The API enforces all of this; the page only hides controls you can't use.
import type { Game, HeroLiveState, LiveHero } from './api/types.ts'
import { CHIP_COLOURS, canTakeChip, chipCount, chipWorth, LIVE, stepChips, type ChipColour } from './engine/live.ts'
import { memberName } from './engine/game.ts'
import type { LiveTable as Live } from './useLiveTable.ts'
import supplyData from '../../data/character.json'

const SUPPLY_DICE: string[] = supplyData.supplyDice
const colourName = (c: ChipColour | 'mythic') => c[0].toUpperCase() + c.slice(1)

function Step({ label, value, show, canLower, canRaise, editable, busy, onChange }: {
  label: string; value: number; show?: string; canLower: boolean; canRaise: boolean; editable: boolean; busy: boolean
  onChange: (n: number) => void
}) {
  if (!editable) return <span className="live-value" aria-label={`${label} ${value}`}>{show ?? value}</span>
  return (
    <span className="cs-stepper">
      <button type="button" aria-label={`Lower ${label}`} disabled={busy || !canLower} onClick={() => onChange(value - 1)}>−</button>
      <b aria-label={`${label} ${value}`}>{show ?? value}</b>
      <button type="button" aria-label={`Raise ${label}`} disabled={busy || !canRaise} onClick={() => onChange(value + 1)}>+</button>
    </span>
  )
}

function HeroRow({ hero, name, heroes, busy, set }: {
  hero: LiveHero; name: string; heroes: LiveHero[]; busy: boolean; set: (patch: Partial<HeroLiveState>) => void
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
            canLower={s.grit > 0} canRaise={hero.max.grit === null || s.grit < hero.max.grit} editable={edit} busy={busy}
            onChange={grit => set({ grit })}
          />
        </span>
        <span className="live-stat">Ember{' '}
          <Step
            label={`${name} Ember`} value={s.ember} show={hero.max.ember === null ? `${s.ember}` : `${s.ember} / ${hero.max.ember}`}
            canLower={s.ember > 0} canRaise={hero.max.ember === null || s.ember < hero.max.ember} editable={edit} busy={busy}
            onChange={ember => set({ ember })}
          />
        </span>
        <span className="live-stat">Wounds{' '}
          <Step
            label={`${name} Wounds`} value={s.wounds.length} show={`${s.wounds.length} / ${hero.max.woundSlots}`}
            canLower={s.wounds.length > 0} canRaise={s.wounds.length < hero.max.woundSlots} editable={edit} busy={busy}
            // A new Wound's Attribute is rolled at the table (§6.6); it is recorded on the sheet for now.
            onChange={n => set({ wounds: n > s.wounds.length ? [...s.wounds, ''] : s.wounds.slice(0, n) })}
          />
        </span>
        <label className="live-stat">
          <span>Supply</span>{' '}
          {edit
            ? (
              <select value={s.supplyDie} disabled={busy} onChange={e => set({ supplyDie: e.target.value })} aria-label={`${name} Supply die`}>
                {SUPPLY_DICE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            )
            : <span className="live-value">{s.supplyDie}</span>}
        </label>
        <label className="check live-stat">
          <input type="checkbox" checked={s.down} disabled={!edit || busy} onChange={e => set({ down: e.target.checked })} />
          <span>Down</span>
        </label>
      </div>
      <div className="live-chips" aria-label={`${name} chips`}>
        {[...CHIP_COLOURS.map(c => c.id), 'mythic' as const].map(colour => (
          <span key={colour} className={`live-chip live-chip-${colour}`}>
            {colourName(colour)}{' '}
            <Step
              label={`${name} ${colour} chips`} value={s.chips[colour]}
              canLower={s.chips[colour] > 0} canRaise={canTakeChip(hero, colour, heroes)} editable={edit} busy={busy}
              onChange={n => set({ chips: stepChips(s.chips, colour, n > s.chips[colour] ? 1 : -1) })}
            />
          </span>
        ))}
        <span className="muted">{chipCount(s.chips)} of {hero.max.chipCap} chips · worth {chipWorth(s.chips)} Heat</span>
      </div>
    </li>
  )
}

export default function LiveTable({ game, table }: { game: Game; table: Live }) {
  const { live, error, connected, busy, change } = table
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
                label="Dread" value={live.dread} canLower={live.dread > 0} canRaise={live.dread < LIVE.dreadMax} editable={live.canSetDread} busy={busy}
                onChange={dread => void change({ dread })}
              />
            </p>
            {live.heroes.length === 0
              ? <p className="muted">No characters at the table yet.</p>
              : (
                <ul className="rows">
                  {live.heroes.map(h => (
                    <HeroRow
                      key={h.heroId} hero={h} name={names.get(h.heroId) ?? 'A character'} heroes={live.heroes} busy={busy}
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
            {error && <p className="notice error" role="alert">{error}</p>}
          </>
        )}
    </section>
  )
}
