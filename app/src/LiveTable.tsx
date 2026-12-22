// The live table on a Game page (VTTER-87): the table's own values (Dread, in Emberreach) and each character's live state, the
// same for every member and updated as anyone changes them. You can change your own character; the GM can change every character
// and the table's values. Everyone else's rows are read-only. The API enforces all of this; the page only hides controls
// you can't use. The GM can end the adventure, which writes back what the GameSet says (VTTER-229).
//
// What a row shows comes from the Game's GameSet (data/gamesets/<id>/character.json; GameSet alignment, 2026-12-18): one
// control per live property, by its type. So this page names no game's stats, and another GameSet needs no change here.
import { useState, type ReactNode } from 'react'
import { tokensDefinition } from '../../api/src/tokens.ts'
import type { EndResult, Game, LiveCharacter, LiveValue } from './api/types.ts'
import { canTakeToken, liveDefinition, myLiveCharacter, stepTokens, tokenCount, tokensOf, tokenWorth, type LiveProp } from './engine/live.ts'
import { memberName } from './engine/game.ts'
import { describeWriteBack } from './engine/writeBack.ts'
import { CharacterActions, TableActions } from './TokenActions.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'

const label = (p: LiveProp, id: string) => p.options.find(o => o.id === id)?.label ?? id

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

/** One live property's control, by its type. `who` names the row ("Ash", or nothing for the table's own values). */
function Prop({ p, value, max, who, edit, characters, character, inPot, set }: {
  p: LiveProp; value: LiveValue | undefined; max: number | null; who: string; edit: boolean
  characters: LiveCharacter[]; character?: LiveCharacter; inPot?: number; set: (v: LiveValue) => void
}) {
  const name = who ? `${who} ${p.label}` : p.label
  const top = (n: number) => Math.min(p.limit, max ?? p.limit, n)
  switch (p.type) {
    case 'count': {
      const n = typeof value === 'number' ? value : 0
      const cap = max ?? p.limit
      return (
        <span className="live-stat">{p.label}{' '}
          <Step
            label={name} value={n} show={max === null ? undefined : `${n} / ${max}`}
            canLower={n > 0} canRaise={n < cap} editable={edit} onChange={set}
          />
        </span>
      )
    }
    case 'flag':
      return (
        <label className="check live-stat">
          <input type="checkbox" checked={value === true} disabled={!edit} onChange={e => set(e.target.checked)} />
          <span>{p.label}</span>
        </label>
      )
    case 'list': {
      const list = Array.isArray(value) ? value : []
      const cap = top(p.length)
      return (
        <span className="live-stat">{p.label}{' '}
          <Step
            label={name} value={list.length} show={`${list.length} / ${cap}`}
            canLower={list.length > 0} canRaise={list.length < cap} editable={edit}
            // A new item is blank when the GameSet allows it (it is rolled at the table), else the first option.
            onChange={n => set(n > list.length ? [...list, p.blank ? '' : p.options[0].id] : list.slice(0, n))}
          />
        </span>
      )
    }
    case 'ladder':
    case 'choice': {
      const v = typeof value === 'string' ? value : null
      return (
        <label className="live-stat">
          <span>{p.label}</span>{' '}
          {edit
            ? (
              <select
                value={v ?? ''} aria-label={name}
                onChange={e => set(p.type === 'choice' ? e.target.value || null : e.target.value)}
              >
                {p.type === 'choice' && <option value="">No</option>}
                {p.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            )
            : <span className="live-value">{v ? label(p, v) : 'No'}</span>}
        </label>
      )
    }
    case 'set': {
      const list = Array.isArray(value) ? value : []
      return (
        <div className="live-set" aria-label={name}>
          {edit
            ? p.options.map(o => (
              <label key={o.id} className="check">
                <input
                  type="checkbox" checked={list.includes(o.id)}
                  onChange={e => set(e.target.checked ? [...list, o.id] : list.filter(x => x !== o.id))}
                />
                <span>{o.label}</span>
              </label>
            ))
            : <span className="muted">{list.length ? list.map(x => label(p, x)).join(', ') : `No ${p.label.toLowerCase()}`}</span>}
        </div>
      )
    }
    case 'tokens': {
      const t = tokensOf(value)
      const colours = [...p.colours, ...(p.apart ? [p.apart] : [])]
      return (
        <div className="live-tokens" aria-label={name}>
          {colours.map(c => (
            <span key={c.id} className="live-token" style={c.tint && { background: c.tint.background, color: c.tint.text }}>
              {c.label}{' '}
              <Step
                label={`${name} ${c.id}`} value={t[c.id] ?? 0}
                canLower={(t[c.id] ?? 0) > 0} canRaise={character ? canTakeToken(p, character, c.id, characters, inPot) : true} editable={edit}
                onChange={n => set(stepTokens(t, c.id, n > (t[c.id] ?? 0) ? 1 : -1))}
              />
            </span>
          ))}
          <span className="muted">
            {tokenCount(p, t)}{max === null ? '' : ` of ${max}`} {p.label.toLowerCase()}
            {p.worthLabel && ` · worth ${tokenWorth(p, t)} ${p.worthLabel}`}
          </span>
        </div>
      )
    }
  }
}

function CharacterRow({ props, character, name, characters, inPot, set, children }: {
  props: LiveProp[]; character: LiveCharacter; name: string; characters: LiveCharacter[]; inPot?: number
  set: (patch: Record<string, LiveValue>) => void; children?: ReactNode
}) {
  // Values that take a line of their own (sets and tokens) go under the row's short ones.
  const wide = (p: LiveProp) => p.type === 'set' || p.type === 'tokens'
  const one = (p: LiveProp) => (
    <Prop
      key={p.id} p={p} value={character.state[p.id]} max={character.max[p.id] ?? null} who={name} edit={character.canEdit}
      characters={characters} character={character} inPot={inPot} set={v => set({ [p.id]: v })}
    />
  )
  return (
    <li className="row live-character">
      <b>{name}</b>
      <div className="live-stats">{props.filter(p => !wide(p)).map(one)}</div>
      {props.filter(wide).map(one)}
      {children}
    </li>
  )
}

/** The GM's control to end the adventure: asks once, then shows what was written back. */
function EndAdventure({ end, gameSet }: { end: Live['end']; gameSet?: string }) {
  const written = liveDefinition(gameSet).character.filter(p => p.writeBack).map(p => p.label).join(', ')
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
            Ending the adventure writes each character's {written} to their sheet. Everything else goes back to the
            start, and the table starts fresh.{' '}
            <button type="button" disabled={working} onClick={() => void confirm()}>End it and write back</button>{' '}
            <button type="button" disabled={working} onClick={() => setAsking(false)}>Cancel</button>
          </p>
        )}
      {result && (
        <div role="status">
          <p>The adventure ended.</p>
          {result.characters.length > 0 && <ul>{result.characters.map(r => <li key={r.characterId}>{r.name}: {describeWriteBack(r.changes, gameSet)}</li>)}</ul>}
        </div>
      )}
    </div>
  )
}

/** The live values of the character you brought, for your sheet's place at the table. Its tokens have their own (MyTokens). */
export function MyLiveRow({ game, table }: { game: Game; table: Live }) {
  const mine = myLiveCharacter(game, table.live)
  if (!table.live || !mine) return null
  const { row, name } = mine
  const tokens = tokensDefinition(table.live.gameSet)
  return (
    <ul className="rows" aria-label="Your live values">
      <CharacterRow
        props={liveDefinition(table.live.gameSet).character.filter(p => p.id !== tokens?.prop.id)} character={row} name={name}
        characters={table.live.characters} set={patch => void table.change({ character: { id: row.characterId, set: patch } })}
      />
    </ul>
  )
}

/** The tokens your character holds, and what you can do with them, where the Game's GameSet has token rules. */
export function MyTokens({ game, table }: { game: Game; table: Live }) {
  const mine = myLiveCharacter(game, table.live)
  const tokens = table.live && tokensDefinition(table.live.gameSet)
  if (!table.live || !mine || !tokens) return null
  const { row, name } = mine
  return (
    <div className="my-tokens">
      <Prop
        p={tokens.prop} value={row.state[tokens.prop.id]} max={row.max[tokens.prop.id] ?? null} who={name} edit={row.canEdit}
        characters={table.live.characters} character={row} inPot={table.live.tokens?.apart}
        set={v => void table.change({ character: { id: row.characterId, set: { [tokens.prop.id]: v } } })}
      />
      {row.canEdit && <CharacterActions def={tokens} character={row} name={name} busy={table.busy} act={a => void table.change({ tokens: a })} />}
    </div>
  )
}

/** How many tokens your character holds, in the GameSet's words, for the closed hand on a small screen. */
export function TokenSummary({ game, table }: { game: Game; table: Live }) {
  const mine = myLiveCharacter(game, table.live)
  const tokens = table.live && tokensDefinition(table.live.gameSet)
  if (!mine || !tokens) return null
  return <span className="peek-tokens">{tokens.prop.label}: {tokenCount(tokens.prop, tokensOf(mine.row.state[tokens.prop.id]))}</span>
}

/** `others` leaves out your own character, which has its own place on the table screen. */
export default function LiveTable({ game, table, others = false }: { game: Game; table: Live; others?: boolean }) {
  const { live, error, connected, change } = table
  const def = liveDefinition(live?.gameSet ?? game.gameSet)
  const tokens = tokensDefinition(live?.gameSet ?? game.gameSet)
  const mineId = others ? myLiveCharacter(game, live)?.row.characterId : undefined
  const names = new Map(game.members.filter(m => m.character).map(m => [m.character!.id, m.character!.name]))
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
            {def.table.map(p => (
              <p key={p.id} className="live-stat-line">
                <Prop
                  p={p} value={live.table[p.id]} max={null} who="" edit={live.canSetTable} characters={live.characters}
                  set={v => void change({ table: { [p.id]: v } })}
                />
              </p>
            ))}
            {live.characters.every(h => h.characterId === mineId)
              ? <p className="muted">{mineId ? 'No other characters at the table yet.' : 'No characters at the table yet.'}</p>
              : (
                <ul className="rows">
                  {live.characters.filter(h => h.characterId !== mineId).map(h => {
                    const name = names.get(h.characterId) ?? 'A character'
                    return (
                      <CharacterRow
                        key={h.characterId} props={def.character} character={h} name={name} characters={live.characters}
                        inPot={live.tokens?.apart} set={patch => void change({ character: { id: h.characterId, set: patch } })}
                      >
                        {tokens && h.canEdit && (
                          <CharacterActions def={tokens} character={h} name={name} busy={table.busy} act={a => void change({ tokens: a })} />
                        )}
                      </CharacterRow>
                    )
                  })}
                </ul>
              )}
            {tokens && <TableActions def={tokens} live={live} names={names} busy={table.busy} act={a => void change({ tokens: a })} />}
            {live.lastChange && (
              <p className="fine">
                Last change: {live.lastChange.what}
                {who(live.lastChange.playerId) && ` (by ${who(live.lastChange.playerId)})`}
              </p>
            )}
            {live.canSetTable && <EndAdventure end={table.end} gameSet={live.gameSet} />}
          </>
        )}
    </section>
  )
}
