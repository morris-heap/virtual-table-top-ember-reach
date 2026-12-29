// The tokens your character holds, as a stack for each colour beside your hand (VTTER-263), and the pot (VTTER-280), a stack for each
// colour that everyone sees where the pot holds tokens (VTTER-281), where the Game's GameSet has token rules. Colours, words, the most you may hold and the actions all come from those rules (tokens.json).
import { Fragment, useId, useRef, useState } from 'react'
import { tokensDefinition } from '../../api/src/tokens.ts'
import type { FightView, Game } from './api/types.ts'
import { canTakeToken, maySet, myLiveCharacter, stepTokens, tokenCount, tokensOf, tokenWorth } from './engine/live.ts'
import { heldTogether, potOf } from './engine/others.ts'
import { allInOptions, tokenOptions, type TokenOption } from './engine/tokenMenu.ts'
import { Step } from './LiveTable.tsx'
import { tint } from './tint.ts'
import { PotActions } from './TokenActions.tsx'
import type { Aiming } from './useAim.ts'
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

const Discs = ({ n }: { n: number }) => (
  <span className="discs" aria-hidden="true">
    {n === 0 ? <i className="none" /> : Array.from({ length: Math.min(DRAWN, n) }, (_, i) => <i key={i} />)}
  </span>
)

/**
 * What everyone holds together and the pot, on the bar across the top where the whole table reads them (VTTER-374). The GM taps a
 * stack to do something with it.
 */
export function PotStack({ game, table }: { game: Game; table: Live }) {
  const pot = potOf(table.live)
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
  const all = heldTogether(live)
  const open = edit ? stacks.find(s => s.id === picked) : undefined
  const names = new Map(game.members.filter(m => m.character).map(m => [m.character!.id, m.character!.name]))
  const step = (s: (typeof stacks)[number], n: number) => (held ? stepTokens(held, s.id, n > s.n ? 1 : -1) : n)
  const face = (s: (typeof stacks)[number]) => <><Discs n={s.n} />{edit && <b aria-hidden="true">{s.n}</b>}</>
  return (
    <div ref={area} className="pot pot-now" role="group" aria-label={edit ? `Your ${label}` : label} onKeyDown={onKeyDown}>
      <span className="tray-label">{all && <>{all.label} <b>{all.n}</b> · </>}{label} <b>{pot.total}</b></span>
      <div className="stack-row">
        {stacks.map(s => (edit
          ? (
            <button
              key={s.id} ref={el => { buttons.current[s.id] = el }} type="button" className="stack" style={held && tint(s)}
              aria-label={`${s.label}: ${s.n}`} aria-expanded={open?.id === s.id} aria-controls={open?.id === s.id ? `${id}-pop` : undefined}
              onClick={() => setPicked(picked === s.id ? null : s.id)}
            >
              {face(s)}
            </button>
          )
          : held && s.n > 0 && <span key={s.id} className="stack" style={tint(s)} role="img" aria-label={`${s.label}: ${s.n}`}>{face(s)}</span>))}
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

/** What is open: one colour's uses, or the ways to stake everything. */
const EVERYTHING = '*'

/**
 * Your tokens (VTTER-374): tap a stack for everything that colour does, now or not and why. Choosing one does it: in a fight it is
 * aimed and the dice decide, and anywhere else its effect is applied at once. Only the GM, playing a character too, may set a count.
 */
export function TokenStacks({ game, table, fight = null, aiming }: { game: Game; table: Live; fight?: FightView | null; aiming?: Aiming }) {
  const mine = useMine(game, table)
  const [picked, setPicked] = useState<string | null>(null)
  /** The use that asks something first, by its key. */
  const [asking, setAsking] = useState<string | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})
  const id = useId()
  const close = () => {
    setAsking(null)
    if (picked && holdsFocus(area.current)) buttons.current[picked]?.focus({ preventScroll: true })
    setPicked(null)
  }
  const onKeyDown = useDismiss(area, picked !== null, close)
  if (!mine) return null
  const { def, prop, live, row, name, held, max, colours } = mine
  const colour = row.canEdit ? colours.find(c => c.id === picked) : undefined
  const everything = row.canEdit && picked === EVERYTHING
  const count = (c: string) => held[c] ?? 0
  const { menu } = live.tokens ?? {}
  const why = menu?.characterId === row.characterId ? menu.why : undefined
  const ways = menu?.characterId === row.characterId ? menu.ways : undefined
  const uses = colour && tokenOptions(def, colour.id, held, why)
  const canSet = maySet(row, prop.id)
  // The one on the next roll is out of the hand, so its stack says where it went.
  const staked = fight?.turn?.entity === row.characterId ? fight.turn.beside?.options.find(o => o.on)?.is : undefined
  const actionOf = (action: string | undefined) => fight?.can.actions.find(a => a.entity === row.characterId && a.action === action)
  const take = (o: Pick<TokenOption, 'action' | 'use'>, answers?: string[]) => {
    close()
    const a = actionOf(o.action)
    if (a && aiming) aiming.choose(a, !a.area && !a.far?.length && a.targets?.length === 1 && a.targets[0] === row.characterId ? row.characterId : undefined)
    else if (o.use) void table.change({ tokens: { action: 'use', characterId: row.characterId, ...o.use, ...(answers ? { answers } : {}) } })
  }
  const line = (o: TokenOption) => {
    const asks = o.why === undefined && !actionOf(o.action) ? ways?.[o.key] : undefined
    return (
      <Fragment key={o.key}>
        <button type="button" className="turn-option" aria-expanded={asks && asking === o.key} disabled={table.busy || o.why !== undefined} onClick={() => (asks ? setAsking(asking === o.key ? null : o.key) : take(o))}>
          <span><b>{o.label}</b>{(o.why ?? o.about) && <small>{o.why ?? o.about}</small>}</span>
        </button>
        {asks && asking === o.key && (
          <div className="fight-buttons token-ways" role="group" aria-label={`${o.label}: which`}>
            {asks.map(a => <button key={a.join()} type="button" className="chip" disabled={table.busy} onClick={() => take(o, a)}>{a.join(', ')}</button>)}
          </div>
        )}
      </Fragment>
    )
  }
  const list = (title: string, options: TokenOption[]) => options.length > 0 && (
    <div role="group" aria-label={title}><h3 className="turn-group">{title}</h3>{options.map(line)}</div>
  )
  const toggle = (what: string) => ({
    ref: (el: HTMLButtonElement | null) => { buttons.current[what] = el }, type: 'button' as const, disabled: !row.canEdit,
    'aria-expanded': picked === what && row.canEdit, 'aria-controls': picked === what && row.canEdit ? `${id}-pop` : undefined,
    onClick: () => setPicked(picked === what ? null : what),
  })
  return (
    <div ref={area} className="stacks" role="group" aria-label={`Your ${prop.label.toLowerCase()}`} onKeyDown={onKeyDown}>
      <span className="tray-label">
        {prop.label} <b>{tokenCount(prop, held)}{max === null ? '' : ` / ${max}`}</b>
        {prop.worthLabel && <span className="muted"> · {tokenWorth(prop, held)} {prop.worthLabel}</span>}
      </span>
      <div className="stack-row">
        {colours.map(c => (
          <button key={c.id} {...toggle(c.id)} className={`stack${staked === c.id ? ' staked' : ''}`} style={tint(c)} aria-label={`${c.label}: ${count(c.id)}${staked === c.id ? ', and one on your roll' : ''}`}>
            <Discs n={count(c.id)} />
            <span aria-hidden="true"><b>{count(c.id)}</b> {c.label}</span>
          </button>
        ))}
        <button {...toggle(EVERYTHING)} className="btn all-in">{def.allIn.label}</button>
      </div>
      {(uses || everything) && (
        <div id={`${id}-pop`} className="tray-pop token-menu" role="group" aria-label={colour ? `${colour.label} ${prop.label.toLowerCase()}` : def.allIn.label}>
          <p className="pop-head">
            <b>{colour?.label ?? def.allIn.label}</b>
            {colour && canSet && (
              <Step
                label={`${name} ${prop.label} ${colour.id}`} value={count(colour.id)} canLower={count(colour.id) > 0} editable
                canRaise={canTakeToken(prop, row, colour.id, live.characters, live.tokens?.apart)}
                onChange={n => void table.change({ character: { id: row.characterId, set: { [prop.id]: stepTokens(held, colour.id, n > count(colour.id) ? 1 : -1) } } })}
              />
            )}
            <button type="button" className="pop-close" aria-label="Close" onClick={close}>×</button>
          </p>
          {uses?.pays && <p className="muted">You have none, so {uses.pays.toLowerCase()} pays for it.</p>}
          {uses && colour && list(colour.id === prop.apart?.id ? def.menu.heading ?? def.menu.label : def.spend.heading ?? def.spend.label, uses.spend)}
          {uses && list(def.bet.heading ?? def.bet.label, uses.gamble)}
          {uses?.never && <p className="muted">{uses.never}</p>}
          {everything && allInOptions(def, why).map(line)}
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
