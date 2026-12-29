// The docked character sheet (VTTER-261): what you need of a character while you play, in the Sheet tab
// beside or over the stage. What it shows and in what order is the GameSet's (`play` in screen.json), its values are the live
// table's, and its numbers come from the API, so anyone's character opens here the same way. You can change your own, and
// the GM anyone's. Rows of a table are read from the sheet the API lets this member see, and only yours roll.
import { Fragment, lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { liveDefinition, type LiveProp } from '../../api/src/live-props.ts'
import { tokensDefinition } from '../../api/src/tokens.ts'
import { gamesApi } from './api/client.ts'
import type { FightBody, FightView, Game, LiveCharacter, LiveValue, LiveView } from './api/types.ts'
import CastFace from './CastFace.tsx'
import LazyPractice from './characters/LazyPractice.tsx'
import { SheetRoll, type ReadyRoll } from './CheckRoll.tsx'
import { lineRow } from './engine/gameset/attackRow.ts'
import { characterNames, maySet } from './engine/live.ts'
import { workedAttack, type Attack } from './engine/equipment.ts'
import { inFold, liveMarks, playLayout, rowRolls } from './engine/playSheet.ts'
import { characterColour } from './engine/pieces.ts'
import { rollerOf } from './engine/roller.ts'
import { openSheet, scopeOf, signed, type CharacterSheet, type Row } from './engine/sheet.ts'
import { fieldOf, findSheetRules, playBlocks, type Block, type SheetRules } from './engine/sheetScreen.ts'
import { say, type Scope } from './engine/sheetText.ts'
import { Prop } from './LiveTable.tsx'
import { useLoad } from './useLoad.ts'
import type { LiveTable as Live } from './useLiveTable.ts'
import type { PartyFaces } from './usePartyFaces.ts'

const TableSheet = lazy(() => import('./TableSheet.tsx'))

/** The numbers field a check at the table rolls with, when this game has one. */
const rolledField = (gameSet: string) => rollerOf(gameSet)?.table?.inputs.find(i => i.named === 'attribute')?.sheet

/** What a heading may read until the sheet is here. */
const NOTHING: Scope = { raw: () => null, value: () => null }

/** One value with a big minus and plus. */
function Tracker({ name, label, value, max, cap, edit, onChange }: {
  name: string; label: string; value: number; max: number | null; cap: number; edit: boolean; onChange: (n: number) => void
}) {
  return (
    <div className="play-track">
      {edit && <button type="button" aria-label={`Lower ${name}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>}
      <span className="play-value">
        <small aria-hidden="true">{label}</small>
        <b role="img" aria-label={`${name} ${value}${max === null ? '' : ` of ${max}`}`}>{value}{max !== null && <span className="cs-max"> / {max}</span>}</b>
      </span>
      {edit && <button type="button" aria-label={`Raise ${name}`} disabled={value >= cap} onClick={() => onChange(value + 1)}>+</button>}
    </div>
  )
}

/** The ones that apply, as tags: tap one to take it off, or Add to pick another. */
function Tags({ p, name, value, edit, onChange }: { p: LiveProp; name: string; value: string[]; edit: boolean; onChange: (v: string[]) => void }) {
  const [adding, setAdding] = useState(false)
  const id = useId()
  const add = useRef<HTMLButtonElement>(null)
  const label = (x: string) => p.options.find(o => o.id === x)?.label ?? x
  const left = p.options.filter(o => !value.includes(o.id))
  // The chip that was tapped goes away, so the focus goes back to Add.
  const pick = (next: string[]) => { setAdding(false); onChange(next); add.current?.focus() }
  return (
    <div className="play-tags" role="group" aria-label={name}>
      {value.length === 0 && <span className="muted">No {p.label.toLowerCase()}</span>}
      {value.map(x => (edit
        ? <button key={x} type="button" className="chip active" aria-label={`Remove ${label(x)}`} onClick={() => pick(value.filter(v => v !== x))}>{label(x)} <span aria-hidden="true">×</span></button>
        : <span key={x} className="chip active">{label(x)}</span>))}
      {edit && (
        <button ref={add} type="button" className="chip" aria-label={`Add to ${name}`} aria-expanded={adding} aria-controls={adding ? id : undefined}
          disabled={!left.length} onClick={() => setAdding(!adding)}>
          {adding ? 'Close' : 'Add'}
        </button>
      )}
      {adding && edit && (
        <Opened>
          <div id={id} className="play-pick" role="group" aria-label={`${name} to add`}>
            {left.map(o => <button key={o.id} type="button" className="chip" onClick={() => pick([...value, o.id])}>{o.label}</button>)}
          </div>
        </Opened>
      )}
    </div>
  )
}

/** What a tap opens, brought into view: the drawer is short, and it may open below its edge. */
function Opened({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  return <div ref={ref} className="play-open">{children}</div>
}

/** One live property, by its type. */
function LiveControl({ p, character, who, view, set }: {
  p: LiveProp; character: LiveCharacter; who: string; view: LiveView; set: (v: LiveValue) => void
}) {
  const name = `${who} ${p.label}`
  const value = character.state[p.id]
  const max = character.max[p.id] ?? null
  const edit = maySet(character, p.id)
  switch (p.type) {
    case 'count':
      return <Tracker name={name} label={p.label} value={typeof value === 'number' ? value : 0} max={max} cap={max ?? p.limit} edit={edit} onChange={set} />
    case 'list': {
      const list = Array.isArray(value) ? value : []
      const cap = Math.min(p.length, max ?? p.length)
      return (
        <Tracker
          name={name} label={p.label} value={list.length} max={cap} cap={cap} edit={edit}
          // A new item is blank when the GameSet allows it (it is rolled at the table), else the first option.
          onChange={n => set(n > list.length ? [...list, p.blank ? '' : p.options[0].id] : list.slice(0, n))}
        />
      )
    }
    case 'set': return <Tags p={p} name={name} value={Array.isArray(value) ? value : []} edit={edit} onChange={set} />
    case 'flag': return <button type="button" className={`chip${value === true ? ' active' : ''}`} aria-pressed={value === true} aria-label={name} disabled={!edit} onClick={() => set(value !== true)}>{p.label}</button>
    default: return (
      <div className={p.type === 'tokens' ? 'play-wide' : 'play-pickone'}>
        <Prop p={p} value={value} max={max} who={who} edit={edit} characters={view.characters} character={character} inPot={view.tokens?.apart} set={set} />
      </div>
    )
  }
}

/** Attacking in a fight with one line of the sheet: take it in hand first, then pick who it is aimed at. */
function Strike({ attack, name, fight, busy, send }: {
  attack: FightView['attacks'][number]; name: string; fight: FightView; busy: boolean; send: (f: FightBody) => void
}) {
  const strike = attack.inHand ? strikeOf(attack, fight) : undefined
  if (!attack.inHand) return (
    <div className="play-pick">
      <button type="button" className="btn" disabled={busy || !attack.can} onClick={() => send({ do: 'act', entity: attack.entity, action: attack.action, row: attack.row })}>Take {name} in hand</button>
    </div>
  )
  if (!strike) return <p className="muted">You can't attack with it now.</p>
  return (
    <div className="play-pick" role="group" aria-label={`Aim ${name}`}>
      {strike.targets!.map(t => (
        <button key={t} type="button" className="chip" disabled={busy} onClick={() => send({ do: 'act', entity: strike.entity, action: strike.action, target: t })}>
          {fight.entities.find(e => e.id === t)?.name ?? t}
        </button>
      ))}
    </div>
  )
}

/** The attack the fight offers with what is in hand. */
const strikeOf = (attack: FightView['attacks'][number], fight: FightView) =>
  fight.can.actions.find(a => a.entity === attack.entity && a.action === attack.strike && a.row === undefined && !a.many && !!a.targets?.length)

/** The rows of a table on the sheet: its first column and the ones the layout centres. A row of yours that rolls is a button. */
function Rows({ block: b, sheet, rules, characterId, mine, fight, playing, busy, send }: {
  block: Extract<Block, { type: 'table' }>; sheet: CharacterSheet; rules: SheetRules; characterId: string; mine: boolean
  fight: FightView | null; playing: boolean; busy: boolean; send: (f: FightBody) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const { columns } = fieldOf(rules, b.field)
  const rows = sheet[b.field] as Attack[]
  const attacks = rules.def.equipment?.attacks?.field === b.field
  if (!rows.length) return <p className="muted">{b.empty}</p>
  return (
    <div className="play-rows">
      {rows.map((row, i) => {
        const shown = attacks ? workedAttack(sheet, row, rules).shown : row as Row
        const name = String(shown[columns[0].id] || `row ${i + 1}`)
        const attack = fight?.attacks.find(a => a.row === lineRow(characterId, i))
        // In a fight it is the real thing, whenever the fight offers it. Outside one it is a practice roll.
        const rolls = mine && rowRolls(b, row, rules) && (fight ? playing && !!attack && (attack.inHand ? !!strikeOf(attack, fight) : attack.can) : true)
        const cells = columns.filter(c => b.centre.includes(c.id) && shown[c.id] !== '')
        const text = (
          <>
            <b>{name}</b>
            {cells.map(c => <span key={c.id}><span className="sr-only">{c.label} </span>{shown[c.id]}</span>)}
          </>
        )
        return (
          <Fragment key={i}>
            {rolls
              ? <button type="button" className="play-row" aria-label={[`Roll ${name}`, ...cells.map(c => `${c.label} ${shown[c.id]}`)].join(', ')} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{text}</button>
              : <div className="play-row">{text}</div>}
            {rolls && open === i && <Opened>{fight ? <Strike attack={attack!} name={name} fight={fight} busy={busy} send={send} /> : <LazyPractice sheet={sheet} gameSet={rules.def.gameSet} row={i} name={name} close={() => setOpen(null)} />}</Opened>}
          </Fragment>
        )
      })}
    </div>
  )
}

interface Props {
  game: Game; table: Live
  /** Is the panel on screen? */
  open: boolean
  /** Whose sheet someone asked for. Yours until they do. */
  who: string | null
  onWho: (characterId: string) => void
  /** The portraits of the characters at the table. */
  faces?: PartyFaces
  /** The table is in play, so rolls count and a fight goes on. */
  running: boolean
  /** You throw your own dice in a fight (VTTER-301). */
  byHand?: boolean
  onRoll: (roll: ReadyRoll) => void
}

export default function PlaySheet(props: Props) {
  const { game, table: { live }, who, onWho } = props
  if (!live) return null
  const own = game.members.find(m => m.mine)?.character?.id
  const at = (id?: string | null) => live.characters.find(c => c.characterId === id)
  // The GM usually has no character of their own, so theirs starts on the first at the table.
  const character = at(who) ?? at(own) ?? (game.role === 'gm' ? live.characters[0] : undefined)
  if (!live.characters.length) return null
  const nameOf = characterNames(game)
  const pick = (character ? live.characters.length > 1 : true) && (
    <select className="play-who" aria-label="Whose sheet" value={character?.characterId ?? ''} onChange={e => onWho(e.target.value)}>
      {!character && <option value="" disabled>Open a character's sheet…</option>}
      {live.characters.map(c => <option key={c.characterId} value={c.characterId}>{nameOf(c.characterId)}{c.characterId === own ? ' (yours)' : ''}</option>)}
    </select>
  )
  if (!character) return <section className="panel play">{pick}</section>
  return <Drawer key={character.characterId} {...props} view={live} character={character} mine={character.characterId === own} name={nameOf(character.characterId)} pick={pick} />
}

function Drawer({ game, table, open, faces = {}, running, byHand = false, onRoll, view, character, mine, name, pick }: Props & {
  view: LiveView; character: LiveCharacter; mine: boolean; name: string; pick: ReactNode
}) {
  const { characterId, state, stats } = character
  const def = liveDefinition(view.gameSet)
  const rules = findSheetRules(view.gameSet)
  const layout = playLayout(rules, def)
  const [rolling, setRolling] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  // A panel that is put away takes the whole sheet with it, so nothing waits behind the stage.
  if (full && !open) setFull(false)
  const flat = playBlocks(layout)
  const rows = flat.some(b => b.type === 'table')
  const loaded = useLoad(async () => {
    if (!rules || !rows) return null
    const { character: record } = await gamesApi.characterSheet(game.id, characterId)
    return record.gameSet === view.gameSet ? openSheet(record, rules) : null
  }, [game.id, characterId, rows, view.gameSet])
  const sheet = loaded.state.status === 'ready' ? loaded.state.data : null

  const rolled = rolledField(view.gameSet)
  const canRoll = mine && running && !!view.calls && !!rolled
  const marks = liveMarks(rules, state)
  // Your own tokens are along the bottom of the screen, where they are bet and spent (TokenStacks.tsx).
  const tokens = mine ? tokensDefinition(view.gameSet)?.prop.id : undefined
  const send = (fight: FightBody) => void table.change({ fight: byHand && fight.do === 'act' ? { ...fight, byHand } : fight })
  // What the Game's settings add stands with the first totals.
  const first = flat.find(b => b.type === 'totals')
  const added = (character.numbers ?? []).map(n => <Total key={`+${n.label}`} label={n.label} value={n.value} />)
  // With no stat to tap, a roll starts from its own form.
  const tapped = flat.some(b => b.type === 'numbers' && b.field === rolled) && !!stats

  const draw = (b: Block, i: number): ReactNode => {
    switch (b.type) {
      case 'group': {
        const scope = rules && sheet ? scopeOf(sheet, rules) : NOTHING
        const title = say(b.title, scope)
        const sub = b.sub && say(b.sub, scope)
        if (!b.fold) return <section key={i} className="play-group"><h3>{title}</h3>{b.blocks.map(draw)}</section>
        const { props, on } = inFold(b.blocks, def.character, state)
        return (
          <details key={i} className="table-fold play-fold">
            <summary><b>{title}</b> {on.map(x => <span key={x} className="chip-tag">{x}</span>)} <span className="muted">{sub || props.map(p => p.label).join(', ')}</span></summary>
            <div className="play-group">{b.blocks.map(draw)}</div>
          </details>
        )
      }
      case 'numbers': {
        const values = stats?.numbers[b.field]
        if (!values || !rules) return null
        const rolls = canRoll && b.field === rolled
        return (
          <Fragment key={i}>
            <div className="play-stats">
              {fieldOf(rules, b.field).names.map(n => {
                const mark = Object.hasOwn(marks, n) ? marks[n] : undefined
                const value = signed(values[n.toLowerCase()] ?? 0)
                const text = <><b>{value}</b><small>{n}</small>{mark && <small>{mark.text}</small>}</>
                const look = `play-stat${mark ? ' marked' : ''}`
                return rolls
                  ? <button key={n} type="button" className={look} title={mark?.title} aria-label={`Roll ${n}, ${value}${mark ? `, ${mark.text}` : ''}`} aria-expanded={rolling === n} onClick={() => setRolling(rolling === n ? null : n)}>{text}</button>
                  : <div key={n} className={look} title={mark?.title}>{text}</div>
              })}
            </div>
            {rolls && rolling && <Opened key={rolling}><SheetRoll view={view} own={characterId} busy={table.busy} onRoll={onRoll} attribute={rolling} onClose={() => setRolling(null)} /></Opened>}
          </Fragment>
        )
      }
      case 'totals': return (
        <div key={i} className="play-stats">
          {b.items.map(t => <Total key={t.label} label={t.label} value={stats?.totals[t.label] ?? null} sign={t.signed} />)}
          {b === first && added}
        </div>
      )
      case 'live': return (
        <div key={i} className="play-live">
          {b.properties.map(id => def.character.find(p => p.id === id)).filter(p => p !== undefined && p.id !== tokens).map(p => (
            <LiveControl key={p!.id} p={p!} character={character} who={name} view={view} set={v => void table.change({ character: { id: characterId, set: { [p!.id]: v } } })} />
          ))}
        </div>
      )
      case 'table':
        if (!rules) return null
        if (loaded.state.status === 'error') return <p key={i} className="notice error" role="alert">Couldn't read the sheet. {loaded.state.message} <button type="button" className="account-btn" onClick={loaded.reload}>Try again</button></p>
        return sheet
          ? <Rows key={i} block={b} sheet={sheet} rules={rules} characterId={characterId} mine={mine} fight={view.fight ?? null} playing={running} busy={table.busy} send={send} />
          : <p key={i} className="muted" role="status">Loading…</p>
    }
    return null
  }
  return (
    <>
    <section className="panel play" aria-label={`${name}'s sheet`}>
      <div className="play-head">
        <CastFace name={name} url={faces[characterId]} colour={characterColour(view.characters.indexOf(character))} />
        {pick || <h2>{name}</h2>}
      </div>
      {!first && added.length > 0 && <div className="play-stats">{added}</div>}
      {layout.map(draw)}
      {canRoll && !tapped && <SheetRoll view={view} own={characterId} busy={table.busy} onRoll={onRoll} />}
      {rules && <button type="button" className="account-btn play-full" onClick={() => setFull(true)}>Full sheet</button>}
    </section>
    {/* Outside the section, whose sizes are the drawer's. */}
    {full && open && (
      <Suspense fallback={null}>
        <TableSheet gameId={game.id} characterId={characterId} name={name} face={faces[characterId]} state={state} onClose={() => setFull(false)} />
      </Suspense>
    )}
    </>
  )
}

const Total = ({ label, value, sign = false }: { label: string; value: number | null; sign?: boolean }) => (
  <div className="play-stat"><b>{value === null ? '—' : sign ? signed(value) : value}</b><small>{label}</small></div>
)
