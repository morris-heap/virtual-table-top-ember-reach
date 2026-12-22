// The tokens your character holds, as a stack for each colour beside your hand (VTTER-263), and the GM's pot as a stack of
// its own (VTTER-280), where the Game's GameSet has token rules. Colours, words, the most you may hold and the actions all come from those rules (tokens.json).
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

/** The pot of a GM, who is the only one that may change it. Null for everyone else. */
function potOf(table: Live) {
  const { live } = table
  const def = live?.canSetTable ? tokensDefinition(live.gameSet) : undefined
  const value = def && live!.table[def.pot.id]
  return def ? { def, live: live!, value: typeof value === 'number' ? value : 0 } : null
}

export function PotStack({ game, table }: { game: Game; table: Live }) {
  const pot = potOf(table)
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = () => {
    if (holdsFocus(area.current)) button.current?.focus({ preventScroll: true })
    setOpen(false)
  }
  const onKeyDown = useDismiss(area, open, close)
  if (!pot) return null
  const { def, live, value } = pot
  const { id: property, label, limit } = def.pot
  const names = new Map(game.members.filter(m => m.character).map(m => [m.character!.id, m.character!.name]))
  return (
    <div ref={area} className="stacks pot" role="group" aria-label={`Your ${label}`} onKeyDown={onKeyDown}>
      <span className="tray-label">{label}</span>
      <div className="stack-row">
        <button
          ref={button} type="button" className="stack" aria-label={`${label}: ${value}`} aria-expanded={open}
          aria-controls={open ? `${id}-pop` : undefined} onClick={() => setOpen(!open)}
        >
          <Discs n={value} />
          <b aria-hidden="true">{value}</b>
        </button>
      </div>
      {open && (
        <div id={`${id}-pop`} className="tray-pop token-actions" role="group" aria-label={`${label} actions`}>
          <p className="pop-head">
            <b>{label}</b>
            <Step
              label={label} value={value} canLower={value > 0} canRaise={value < limit} editable
              onChange={n => void table.change({ table: { [property]: n } })}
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

/** The GM's pot, small, for the closed hand on a small screen. */
export function PotPeek({ table }: { table: Live }) {
  const pot = potOf(table)
  if (!pot) return null
  return (
    <span className="peek-tokens pot">
      <span className="sr-only">{pot.def.pot.label}: {pot.value}</span>
      <span className="discs" aria-hidden="true"><i className={pot.value ? undefined : 'none'} /></span>
      <b aria-hidden="true">{pot.value}</b>
    </span>
  )
}
