// The tokens your character holds, as a stack for each colour beside your hand (VTTER-263), and the pot beside them
// (VTTER-280), a stack for each colour that everyone sees where the pot holds tokens (VTTER-281), where the Game's GameSet has token rules. Colours, words, the most you may hold and the actions all come from those rules (tokens.json).
import { useId, useRef, useState, type CSSProperties } from 'react'
import { tokensDefinition } from '../../api/src/tokens.ts'
import type { Game } from './api/types.ts'
import { canTakeToken, myLiveCharacter, stepTokens, tokenCount, tokensOf, tokenWorth } from './engine/live.ts'
import { Step } from './LiveTable.tsx'
import { ActionList, PotActions } from './TokenActions.tsx'
import { holdsFocus, useDismiss } from './useDismiss.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

/** The most a stack is drawn with. The number beside it is the count. */
const DRAWN = 5

function useMine(game: Game, table: Live) {
  const mine = myLiveCharacter(game, table.live)
  const def = table.live && tokensDefinition(table.live.gameSet)
  if (!table.live || !mine || !def) return null
  const { prop } = def
  return {
    def, prop, live: table.live, ...mine, held: tokensOf(mine.row.state[prop.id]), max: mine.row.max[prop.id] ?? null,
    colours: [...prop.colours, ...(prop.apart ? [prop.apart] : [])],
  }
}

const tint = (c: { tint?: { background: string; text: string } }) => ({ '--disc': c.tint?.background, '--disc-ink': c.tint?.text }) as CSSProperties

const Discs = ({ n }: { n: number }) => (
  <span className="discs" aria-hidden="true">
    {n === 0 ? <i className="none" /> : Array.from({ length: Math.min(DRAWN, n) }, (_, i) => <i key={i} />)}
  </span>
)

/**
 * The pot, as this member may see it: a pot of tokens is everyone's to see and the GM's to change, and one that is a
 * number is the GM's alone. A number is one stack with no colour of its own.
 */
function potOf(table: Live) {
  const { live } = table
  const def = live ? tokensDefinition(live.gameSet) : undefined
  const prop = def?.pot
  if (!live || !def || !prop || (prop.type !== 'tokens' && !live.canSetTable)) return null
  const value = live.table[prop.id]
  const held = prop.type === 'tokens' ? tokensOf(value) : undefined
  const stacks = held
    ? prop.colours.map(c => ({ id: c.id, label: c.label, tint: c.tint, n: held[c.id] ?? 0 }))
    : [{ id: '', label: prop.label, tint: undefined, n: typeof value === 'number' ? value : 0 }]
  return { def, prop, live, held, stacks, total: stacks.reduce((n, s) => n + s.n, 0), edit: live.canSetTable }
}

export function PotStack({ game, table }: { game: Game; table: Live }) {
  const pot = potOf(table)
  const [picked, setPicked] = useState<string | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})
  const id = useId()
  const close = () => {
    if (picked !== null && holdsFocus(area.current)) buttons.current[picked]?.focus({ preventScroll: true })
    setPicked(null)
  }
  const onKeyDown = useDismiss(area, picked !== null, close)
  if (!pot) return null
  const { def, prop, live, held, stacks, edit } = pot
  const { label } = prop
  const open = edit ? stacks.find(s => s.id === picked) : undefined
  const names = new Map(game.members.filter(m => m.character).map(m => [m.character!.id, m.character!.name]))
  const step = (s: (typeof stacks)[number], n: number) => (held ? stepTokens(held, s.id, n > s.n ? 1 : -1) : n)
  return (
    <div ref={area} className="stacks pot" role="group" aria-label={edit ? `Your ${label}` : label} onKeyDown={onKeyDown}>
      <span className="tray-label">{label}</span>
      <div className="stack-row">
        {stacks.map(s => (
          <button
            key={s.id} ref={el => { buttons.current[s.id] = el }} type="button" className="stack" style={held && tint(s)} disabled={!edit}
            aria-label={`${s.label}: ${s.n}`} aria-expanded={open?.id === s.id} aria-controls={open?.id === s.id ? `${id}-pop` : undefined}
            onClick={() => setPicked(picked === s.id ? null : s.id)}
          >
            <Discs n={s.n} />
            <span aria-hidden="true"><b>{s.n}</b>{held && ` ${s.label}`}</span>
          </button>
        ))}
      </div>
      {open && (
        <div id={`${id}-pop`} className="tray-pop token-actions" role="group" aria-label={`${label} actions`}>
          <p className="pop-head">
            <b>{label}{held && `: ${open.label.toLowerCase()}`}</b>
            <Step
              label={held ? `${label} ${open.id}` : label} value={open.n} canLower={open.n > 0} editable
              canRaise={held ? (live.tokens?.bag[open.id] ?? 0) > 0 : open.n < prop.limit}
              onChange={n => void table.change({ table: { [prop.id]: step(open, n) } })}
            />
            <button type="button" className="pop-close" aria-label="Close" onClick={close}>×</button>
          </p>
          <PotActions def={def} live={live} names={names} busy={table.busy} act={a => void table.change({ tokens: a })} />
        </div>
      )}
    </div>
  )
}

export function TokenStacks({ game, table }: { game: Game; table: Live }) {
  const mine = useMine(game, table)
  const [picked, setPicked] = useState<string | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})
  const id = useId()
  const close = () => {
    if (picked && holdsFocus(area.current)) buttons.current[picked]?.focus({ preventScroll: true })
    setPicked(null)
  }
  const onKeyDown = useDismiss(area, picked !== null, close)
  if (!mine) return null
  const { def, prop, live, row, name, held, max, colours } = mine
  const open = row.canEdit ? colours.find(c => c.id === picked) : undefined
  const count = (colour: string) => held[colour] ?? 0
  return (
    <div ref={area} className="stacks" role="group" aria-label={`Your ${prop.label.toLowerCase()}`} onKeyDown={onKeyDown}>
      <span className="tray-label">
        {prop.label} <b>{tokenCount(prop, held)}{max === null ? '' : ` / ${max}`}</b>
        {prop.worthLabel && <span className="muted"> · {tokenWorth(prop, held)} {prop.worthLabel}</span>}
      </span>
      <div className="stack-row">
        {colours.map(c => (
          <button
            key={c.id} ref={el => { buttons.current[c.id] = el }} type="button" className="stack" style={tint(c)} disabled={!row.canEdit}
            aria-label={`${c.label}: ${count(c.id)}`} aria-expanded={open?.id === c.id} aria-controls={open?.id === c.id ? `${id}-pop` : undefined}
            onClick={() => setPicked(picked === c.id ? null : c.id)}
          >
            <Discs n={count(c.id)} />
            <span aria-hidden="true"><b>{count(c.id)}</b> {c.label}</span>
          </button>
        ))}
      </div>
      {open && (
        <div id={`${id}-pop`} className="tray-pop token-actions" role="group" aria-label={`${open.label} ${prop.label.toLowerCase()}`}>
          <p className="pop-head">
            <b>{open.label}</b>
            <Step
              label={`${name} ${prop.label} ${open.id}`} value={count(open.id)} canLower={count(open.id) > 0} editable
              canRaise={canTakeToken(prop, row, open.id, live.characters, live.tokens?.apart)}
              onChange={n => void table.change({ character: { id: row.characterId, set: { [prop.id]: stepTokens(held, open.id, n > count(open.id) ? 1 : -1) } } })}
            />
            <button type="button" className="pop-close" aria-label="Close" onClick={close}>×</button>
          </p>
          <ActionList key={open.id} from={open.id} def={def} character={row} name={name} busy={table.busy} act={a => void table.change({ tokens: a })} />
        </div>
      )}
    </div>
  )
}

/** The same, small, for the closed hand on a small screen. */
export function TokenPeek({ game, table }: { game: Game; table: Live }) {
  const mine = useMine(game, table)
  if (!mine) return null
  const { prop, held, colours } = mine
  const some = colours.filter(c => (held[c.id] ?? 0) > 0)
  return (
    <span className="peek-tokens">
      <span className="sr-only">{prop.label}: {tokenCount(prop, held)}</span>
      <span className="discs" aria-hidden="true">{some.length ? some.map(c => <i key={c.id} style={tint(c)} />) : <i className="none" />}</span>
      <b aria-hidden="true">{tokenCount(prop, held)}</b>
    </span>
  )
}

/** The pot, small, for the closed hand on a small screen. */
export function PotPeek({ table }: { table: Live }) {
  const pot = potOf(table)
  if (!pot) return null
  const some = pot.stacks.filter(s => s.n > 0)
  return (
    <span className="peek-tokens pot">
      <span className="sr-only">
        {pot.prop.label}: {pot.held ? some.map(s => `${s.n} ${s.label.toLowerCase()}`).join(', ') || 'none' : pot.total}
      </span>
      <span className="discs" aria-hidden="true">{some.length ? some.map(s => <i key={s.id} style={pot.held && tint(s)} />) : <i className="none" />}</span>
      <b aria-hidden="true">{pot.total}</b>
    </span>
  )
}
