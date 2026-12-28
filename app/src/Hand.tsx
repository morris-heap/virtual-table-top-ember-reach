// The cards you hold in a fight (VTTER-263): your sleeve, and your hand fanned out. Pick a card to see what it can do. What
// that is comes from the API's view, never worked out here, so a change to the rules needs no change to this page. The GM
// holds one hand for each group of foes, so one shows at a time.
//
// `children` sit between the sleeve and the hand: the tokens, which stay when there is no fight.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { FightBody, FightView } from './api/types.ts'
import { CardFace } from './Card.tsx'
import { faceOf, fanned, shortCard } from './engine/cardFace.ts'
import { handHasMove, handsOf, handToShow, yourMove } from './engine/tableScreen.ts'
import { useDismiss } from './useDismiss.ts'
import { sender } from './useAim.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

type HandOf = FightView['hands'][number]

/** `own` is the character this member brought, if any. With `byHand` they throw the dice their hand is drawn with (VTTER-360). */
export default function Hand({ view, table, own, byHand = false, children }: { view: FightView | null; table: Live; own?: string; byHand?: boolean; children?: ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null)
  const hand = view && handToShow(view, picked, own)
  if (!view || !hand) return children
  // Once a hand has done something, the next one with a move comes up by itself.
  const ask = sender(table, byHand)
  const send = (fight: FightBody) => { setPicked(null); ask(fight) }
  return <Held key={hand.key} view={view} hand={hand} own={own} busy={table.busy} send={send} onSwitch={setPicked}>{children}</Held>
}

function Held({ view, hand, own, busy, send, onSwitch, children }: {
  view: FightView; hand: HandOf; own?: string; busy: boolean; send: (f: FightBody) => void; onSwitch: (key: string) => void; children?: ReactNode
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const id = useId()
  const fan = useRef<HTMLDivElement>(null)
  const sleeve = useRef<HTMLDivElement>(null)
  const cards = hand.cards.filter(c => c !== null)
  const sleeved = hand.sleeved
  // A card that has been played, passed or put away lets go by itself.
  const inHand = picked !== null && cards.includes(picked)
  const inSleeve = picked !== null && !inHand && sleeved.includes(picked)
  const open = inHand || inSleeve
  const { mine, others } = handsOf(view, own)
  const choices = [...mine, ...others]
  const plays = (card: string | null, fromSleeve: boolean) => view.can.play.some(p => p.hand === hand.key && p.card === card && p.sleeved === fromSleeve)
  const name = (card: string) => faceOf(view.labels, card).name

  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) menu.current?.focus({ preventScroll: true }) }, [open, picked])
  const putBack = () => {
    if (picked !== null) buttons.current[picked]?.focus({ preventScroll: true })
    setPicked(null)
  }
  const letGo = () => setPicked(null)
  const onFanKey = useDismiss(fan, inHand, letGo)
  const onSleeveKey = useDismiss(sleeve, inSleeve, letGo)
  const keys = (dismiss: typeof onFanKey) => (e: Parameters<typeof onFanKey>[0]) => {
    if (e.key === 'Escape' && open) putBack()
    dismiss(e)
  }
  const act = (fight: FightBody) => { fan.current?.focus({ preventScroll: true }); setPicked(null); send(fight) }
  const card = (c: string) => ({
    ref: (el: HTMLButtonElement | null) => { buttons.current[c] = el },
    type: 'button' as const, 'aria-expanded': picked === c, 'aria-controls': picked === c ? `${id}-menu` : undefined,
    onClick: () => (picked === c ? setPicked(null) : setPicked(c)),
  })
  const menuOf = (fromSleeve: boolean) => picked !== null && (
    <div id={`${id}-menu`} ref={menu} className="tray-pop card-menu" role="group" aria-label={name(picked)} tabIndex={-1}>
      <b>{name(picked)}</b>
      <Offers view={view} hand={hand} card={picked} fromSleeve={fromSleeve} busy={busy} send={act} />
      <button type="button" className="btn ghost" onClick={putBack}>{fromSleeve ? 'Turn it back over' : 'Put it back'}</button>
    </div>
  )

  return (
    <>
      {(sleeved.length > 0 || view.sleeves > 0) && (
        <div ref={sleeve} className="sleeves" role="group" aria-label="Your sleeve" onKeyDown={keys(onSleeveKey)}>
          <span className="tray-label" aria-hidden="true">Sleeve</span>
          <div className="sleeve-row">
            {sleeved.map((c, i) => {
              const ready = plays(c, true)
              return (
                <div key={c ?? i} className={`sleeve${ready ? ' ready' : ''}${c !== null && picked === c ? ' up' : ''}`}>
                  {c === null
                    ? <CardFace labels={view.labels} card={null} />
                    : (
                      <button {...card(c)} className="card-btn" aria-label={picked === c ? `${name(c)}, up your sleeve` : 'Peek at the card up your sleeve'}>
                        <CardFace labels={view.labels} card={picked === c ? c : null} />
                      </button>
                    )}
                  {ready && c !== null && picked !== c && (
                    <button type="button" className="btn play-now" disabled={busy} onClick={() => act({ do: 'play', hand: hand.key, card: c })}>Play now</button>
                  )}
                </div>
              )
            })}
            {Array.from({ length: Math.max(0, (view.sleeves ?? 0) - sleeved.length) }, (_, i) => (
              <div key={`empty-${i}`} className="sleeve empty"><span className="sr-only">Empty</span></div>
            ))}
          </div>
          {inSleeve && menuOf(true)}
        </div>
      )}
      {children}
      <div ref={fan} className="fan-area" role="group" aria-label="Your hand" tabIndex={-1} onKeyDown={keys(onFanKey)}>
        {inHand && menuOf(false)}
        {choices.length > 1 && (
          <select className="hand-pick" aria-label="Whose cards" value={hand.key} onChange={e => onSwitch(e.target.value)}>
            {choices.map(h => (
              <option key={h.key} value={h.key}>
                {h.names}{view.can.draw.includes(h.key) ? ' · to draw' : handHasMove(view, h.key) ? ' · can play' : ''}
              </option>
            ))}
          </select>
        )}
        {!hand.drawn
          ? view.can.draw.includes(hand.key)
            ? (
              <button type="button" className="draw-pile" disabled={busy} onClick={() => act({ do: 'draw', hand: hand.key })}>
                <CardFace labels={view.labels} card={null} />
                <span>{view.labels.draw}</span>
              </button>
            )
            : <p className="muted">No cards drawn yet.</p>
          : cards.length === 0
            ? <p className="muted">No cards left in your hand.</p>
            : (
              <ul className="fan" aria-label="Your cards">
                {cards.map((c, i) => {
                  const { turn, drop } = fanned(i, cards.length)
                  const ready = plays(c, false)
                  return (
                    <li key={c} className={`${ready ? 'ready' : ''}${picked === c ? ' up' : ''}`} style={{ '--turn': `${turn}deg`, '--drop': `${drop}px` } as CSSProperties}>
                      <button {...card(c)} className="card-btn" aria-label={`${name(c)}${ready ? ', ready to play' : ''}`}>
                        <CardFace labels={view.labels} card={c} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
      </div>
    </>
  )
}

/** What the view says this card can do now. */
function Offers({ view, hand, card, fromSleeve, busy, send }: {
  view: FightView; hand: HandOf; card: string; fromSleeve: boolean; busy: boolean; send: (f: FightBody) => void
}) {
  const { can } = view
  const is = (x: { hand: string; card: string }) => x.hand === hand.key && x.card === card
  const names = (key: string) => view.hands.find(h => h.key === key)?.names ?? key
  const full = hand.sleeved.length >= (view.sleeves ?? 1)
  const offers: { key: string; text: string; body: FightBody; main?: boolean }[] = [
    ...(can.play.some(p => is(p) && p.sleeved === fromSleeve) ? [{ key: 'play', text: fromSleeve ? 'Play now' : 'Play', body: { do: 'play', hand: hand.key, card } as FightBody, main: true }] : []),
    ...can.combos.filter(c => c.cards.some(is)).map(c => ({ key: `combo-${c.text}`, text: `Combo: ${c.text}`, body: { do: 'combo', cards: c.cards } as FightBody })),
    ...(!can.hold.some(is) ? []
      : full
        ? hand.sleeved.flatMap(old => (old === null ? [] : [{
            key: `hold-${old}`, text: `Put it up your sleeve and discard ${shortCard(view.labels, old)}`, body: { do: 'hold', hand: hand.key, card, replace: old } as FightBody,
          }]))
        : [{ key: 'hold', text: 'Put it up your sleeve', body: { do: 'hold', hand: hand.key, card } as FightBody }]),
    ...can.pass.filter(is).flatMap(x => x.to.map(to => ({ key: `pass-${to}`, text: `Pass to ${names(to)}`, body: { do: 'pass', hand: hand.key, card, to } as FightBody }))),
  ]
  if (!offers.length) return <span className="muted">Nothing to do with it right now.</span>
  return offers.map(o => (
    <button key={o.key} type="button" className={`btn${o.main ? ' main' : ''}`} disabled={busy} onClick={() => send(o.body)}>{o.text}</button>
  ))
}

/** What peeks up from the bottom of a small screen while the hand is put away: the sleeve, the tokens and the tops of your cards. */
export function HandPeek({ view, own, tag = true, children }: { view: FightView | null; own?: string; /** Says when it is your move. */ tag?: boolean; children?: ReactNode }) {
  const hand = view && handToShow(view, null, own)
  if (!view) return children
  const cards = hand?.cards ?? []
  const waiting = hand?.sleeved.some(c => view.can.play.some(p => p.hand === hand.key && p.card === c && p.sleeved))
  return (
    <>
      {hand && hand.sleeved.length > 0 && (
        <span className={`peek-cards${waiting ? ' ready' : ''}`}>
          <span className="sr-only">{waiting ? 'You can play the card up your sleeve. ' : 'A card up your sleeve. '}</span>
          {hand.sleeved.map((c, i) => <CardFace key={c ?? i} labels={view.labels} card={null} mini />)}
        </span>
      )}
      {children}
      {hand
        ? (
          <span className="peek-cards">
            <span className="sr-only">Cards: {cards.length ? cards.map(c => shortCard(view.labels, c)).join(', ') : 'none yet'}</span>
            {cards.map((c, i) => <CardFace key={c ?? i} labels={view.labels} card={c} mini />)}
          </span>
        )
        : <span>Your moves</span>}
      {((tag && yourMove(view)) || waiting) && <b className="chip-tag">{tag && yourMove(view) ? 'Your move' : 'Play now'}</b>}
    </>
  )
}
