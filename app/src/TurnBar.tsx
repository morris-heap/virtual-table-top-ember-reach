// Who goes when, across the top of a fight (VTTER-262): one card for each turn left in the round, with a small token above it
// for who acts. Pointing at one says whose it is and how far off, and lights their tokens on the map; picking a token on the
// map marks their cards here. The order comes from the API, which leaves out what this member may not know. A game whose
// turns aren't cards gets the same bar with names in place of the cards.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { FightView, LiveView } from './api/types.ts'
import { CardFace } from './Card.tsx'
import CastFace from './CastFace.tsx'
import { barTurns, fighterLook, playedOn, pointedAt, tokensOfFighters, whenText, whoText, isFoe, type Fighter } from './engine/turnBar.ts'
import { useDismiss } from './useDismiss.ts'
import { NO_PORTRAITS, type Portraits } from './usePortraits.ts'

/** The most small tokens above one card. The rest are a number. */
const FACES = 3

export interface TurnBarProps {
  view: FightView
  live: Pick<LiveView, 'characters' | 'pieces'>
  portraits?: Portraits
  /** The token picked on the map. */
  picked?: string | null
  /** The tokens to light on the map, or none. */
  onLight?: (tokens: string[]) => void
  /** Goes to this fighter's row in the Table panel. */
  onRow?: (fighter: string) => void
  /** Opens the sheet of a fighter who is someone's character (VTTER-344). */
  onSheet?: (characterId: string) => void
  /** A turn was tapped open, whose fighters these are: on a small screen, where their cards are a panel away (VTTER-264). */
  onTap?: (fighters: string[]) => void
  /** Takes a foe out of the fight: the GM's alone (VTTER-353). */
  onLeave?: (fighter: string) => void
}

interface Item { key: string; who: string[]; label: string; when: string; note?: string; point: string[]; body: ReactNode; className: string; tag?: string }

export default function TurnBar({ view, live, portraits = NO_PORTRAITS, picked = null, onLight, onRow, onSheet, onTap, onLeave }: TurnBarProps) {
  // Tapped, so it stays open; and pointed at with the mouse or the keyboard, which lasts only as long.
  const [pinned, setPinned] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [x, setX] = useState(0)
  const id = useId()
  const strip = useRef<HTMLUListElement>(null)
  const look = (f: string) => fighterLook(view, live, f)
  const name = (f: string) => look(f).name

  const turns = barTurns(view.order)
  const items: Item[] = [
    ...view.order.toDraw.map((who, i): Item => ({
      key: `draw ${i} ${who.join(' ')}`, who, point: who, label: who.map(name).join(', '), when: 'still to draw', className: 'to-draw',
      body: <CardFace labels={view.labels} card={null} mini />,
    })),
    ...turns.map((t): Item => ({
      key: t.key, who: t.who, point: pointedAt(t), label: whoText(t, name), when: whenText(t),
      note: [playedOn(t, view.labels), t.bonus && !t.due.length && !t.playing ? 'bonus action only' : ''].filter(Boolean).join(', '),
      className: t.away === 0 ? 'now' : t.playing ? 'held' : '',
      tag: t.away === 0 ? 'Now' : t.away === 1 ? 'Next' : undefined,
      body: t.cards
        ? <span className="turn-cards">{t.cards.map((c, i) => <CardFace key={i} labels={view.labels} card={c} mini />)}</span>
        : <span className="turn-name">{t.extra ? view.labels.extraTurn : whoText(t, name)}</span>,
    })),
    // Whoever joined during the round holds no turn in it yet (VTTER-353).
    ...(view.order.joining ?? []).map((f): Item => ({
      key: `joins ${f}`, who: [f], point: [f], label: name(f), when: 'joins next round', className: 'joins', tag: 'Next round',
      body: <span className="turn-name">{name(f)}</span>,
    })),
  ]
  const open = items.find(i => i.key === (over ?? pinned))
  const dismiss = useDismiss(strip, pinned !== null, () => setPinned(null))

  // The turn under way is the first, so it is in view whenever the order moves on.
  const first = items[0]?.key
  useEffect(() => { if (strip.current) strip.current.scrollLeft = 0 }, [first])

  // A token picked on the map brings the first of its cards into view.
  const mine = (i: Item) => picked !== null && tokensOfFighters(view, i.who).includes(picked)
  const found = items.find(mine)?.key
  useEffect(() => {
    const el = strip.current
    const card = found && el?.querySelector<HTMLElement>('.turn.picked')
    if (el && card) el.scrollLeft += card.getBoundingClientRect().left - el.getBoundingClientRect().left - 8
  }, [found])

  const lit = open ? tokensOfFighters(view, open.point).join('\n') : ''
  const light = useRef(onLight)
  useEffect(() => { light.current = onLight })
  useEffect(() => {
    light.current?.(lit ? lit.split('\n') : [])
    return () => light.current?.([])
  }, [lit])

  if (view.over) return null
  if (!items.length) return <p className="turn-none muted">No turns left this round.</p>

  const point = (key: string, el: HTMLElement) => {
    const bar = el.closest('.fight-bar')
    setX(bar ? el.getBoundingClientRect().left - bar.getBoundingClientRect().left : 0)
    setOver(key)
  }
  return (
    <ul ref={strip} className="turn-strip" aria-label={view.order.toDraw.length ? 'Still to draw' : 'Turns left this round'} onKeyDown={dismiss} onScroll={() => setOver(null)}>
      {items.map(i => {
        const isPicked = mine(i)
        const isOpen = open?.key === i.key
        const faces = i.point.slice(0, FACES)
        return (
          <li key={i.key} className={`turn ${i.className}${isPicked ? ' picked' : ''}`} aria-current={i.className === 'now' ? 'true' : undefined}>
            <button
              type="button" aria-label={`${i.label}: ${[i.when, i.note].filter(Boolean).join(', ')}${isPicked ? ', picked on the map' : ''}`}
              aria-expanded={pinned === i.key} aria-controls={pinned === i.key && isOpen ? id : undefined}
              onPointerEnter={e => { if (e.pointerType === 'mouse') point(i.key, e.currentTarget) }} onPointerLeave={() => setOver(null)}
              onFocus={e => point(i.key, e.currentTarget)} onBlur={() => setOver(null)}
              onClick={e => {
                if (pinned === i.key) { setPinned(null); setOver(null) } else { point(i.key, e.currentTarget); setPinned(i.key); onTap?.(i.point) }
              }}
            >
              <span className="turn-faces" aria-hidden="true">
                {faces.map(f => <Face key={f} fighter={look(f)} url={portraits.fighters[f]} onStale={portraits.stale} />)}
                {i.point.length > faces.length && <b>+{i.point.length - faces.length}</b>}
              </span>
              {i.body}
              {i.tag && <span className="turn-tag" aria-hidden="true">{i.tag}</span>}
            </button>
            {isOpen && (
              // What the button says already, so only what can be pressed is new to a screen reader.
              <div id={id} className="turn-about" style={{ '--x': `${x}px` } as CSSProperties} role={pinned === i.key ? 'group' : undefined} aria-label={pinned === i.key ? i.label : undefined} aria-hidden={pinned === i.key ? undefined : true}>
                <b>{i.label}</b>
                <span>{[i.when, i.note].filter(Boolean).join(' · ')}</span>
                {i.who.map(look).filter(f => f.onMap).map(f => <span key={f.id} className="muted">{f.name} is {f.onMap} on the map</span>)}
                {pinned === i.key && onSheet && i.who.filter(f => live.characters.some(c => c.characterId === f)).map(f => (
                  <button key={f} type="button" className="chip" onClick={() => { setPinned(null); setOver(null); onSheet(f) }}>{name(f)}: open the sheet</button>
                ))}
                {pinned === i.key && onRow && i.who.map(f => (
                  <button key={f} type="button" className="chip" onClick={() => { setPinned(null); setOver(null); onRow(f) }}>{name(f)} in the Table panel</button>
                ))}
                {pinned === i.key && onLeave && i.who.filter(f => isFoe(view, f)).map(f => (
                  <button key={f} type="button" className="chip" onClick={() => { setPinned(null); setOver(null); onLeave(f) }}>Take {name(f)} out of the fight</button>
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** A fighter's token, small: its portrait where it has one, else its colour and initials as on the map. */
function Face({ fighter, url, onStale }: { fighter: Fighter; url?: string; onStale: () => void }) {
  if (url) return <CastFace name={fighter.name} url={url} tone="hostile" onStale={onStale} />
  return <span className={`turn-face${fighter.square ? ' square' : ''}`} style={{ background: fighter.colour }}>{fighter.label}</span>
}
