// The frame of a Game's table screen (VTTER-259): the stage fills the middle and everything else sits around it, all in
// one window with no scrolling between panels. What goes in each place is the Game page's; this only places it. On a
// computer one panel stands beside it at full height, with the tabs over it (VTTER-344). A phone on its side has one narrow
// drawer, and an upright phone slides one panel at a time over the stage (layoutOf in engine/tableScreen.ts).
//
// A panel stays mounted once it has been opened, so a half-written message or a roll is still there when it opens again. It
// also keeps its place on the page while it is hidden (`.ts-panel[hidden]` in index.css), so it stays scrolled where it was.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import Boundary from './Boundary.tsx'
import { firstPanel, layoutOf, PANELS, PHONE, SHORT, tabsOf, type PanelId } from './engine/tableScreen.ts'
import { useMedia } from './useMedia.ts'

/** How far a finger moves, in pixels, before it is a drag and not a tap. */
const DRAG = 24

/** Opens a panel. With `row`, the focus goes to what has that `data-row` in it. */
export type GoTo = (p: PanelId, row?: string) => void
type PanelBody = (open: boolean, goTo: GoTo) => ReactNode

interface Props {
  /** Across the top, only while there is something to show, such as a fight's turn. */
  top?: (goTo: GoTo) => ReactNode
  stage: ReactNode
  /** Beside the stage on a computer: what everyone else holds (VTTER-264). A small screen has it in a panel. */
  beside?: (goTo: GoTo) => ReactNode
  /** Everyone at the table, along the bottom (VTTER-348). */
  people?: (goTo: GoTo) => ReactNode
  /** Each panel's content, told whether it is on screen and how to go to another. */
  panels: Partial<Record<PanelId, PanelBody>>
  /** Along the bottom, only when the game has something to put there. `summary` peeks up in its place while it is closed on a small screen. */
  bottom?: { summary: ReactNode; content: ReactNode }
  /** What you must see to play, always over the bottom (VTTER-311): your turn, or what is asked of you. Told how to open the hand. */
  strip?: (openHand: () => void) => ReactNode
  /** The strip stands in for the hand, which is put away until it is opened from there. */
  tuck?: boolean
  /** While this names something, such as dice in your hand, the stage is needed: it changes, and a small screen puts away what covers it. */
  clearStage?: string
  /** Is there something new in the chat since it was last open? */
  unread?: boolean
}

export default function TableScreen({ top, stage, beside, people, panels, bottom, strip, tuck = false, clearStage, unread = false }: Props) {
  const layout = layoutOf(useMedia(PHONE), useMedia(SHORT))
  // Undefined until someone picks, so each layout starts its own way; null when they closed it.
  const [picked, setPicked] = useState<PanelId | null | undefined>(undefined)
  const [handOpen, setHandOpen] = useState(false)
  const id = useId()
  const [cleared, setCleared] = useState(clearStage)
  if (clearStage !== cleared) {
    setCleared(clearStage)
    if (clearStage && layout !== 'wide') {
      setHandOpen(false)
      if (layout === 'phone') setPicked(null)
    }
  }
  // A turn that begins puts the hand away, wherever it was played from.
  const [tucked, setTucked] = useState(tuck)
  if (tuck !== tucked) {
    setTucked(tuck)
    setHandOpen(false)
  }
  const tabs = tabsOf(panels)
  const first = firstPanel(layout)
  const compact = layout !== 'wide'
  // A computer always has one open, so a phone's closed panel means nothing there. A tab that has gone means nothing anywhere.
  const open = picked === undefined || (picked === null ? !compact : !tabs.some(t => t.id === picked)) ? first : picked
  const shown = (p: PanelId) => p === open

  // Panels that have been on screen, which stay mounted. The chat always is: it says when something new comes in.
  const [seen, setSeen] = useState<PanelId[]>(['chat'])
  const fresh = PANELS.map(p => p.id).filter(p => shown(p) && !seen.includes(p))
  if (fresh.length) setSeen([...seen, ...fresh])

  // The focus follows a panel its person opened, and goes back to its tab when they close it.
  const panelRefs = useRef<Partial<Record<PanelId, HTMLElement | null>>>({})
  const tabRefs = useRef<Partial<Record<PanelId, HTMLElement | null>>>({})
  const moveTo = useRef<PanelId | null>(null)
  useEffect(() => {
    if (moveTo.current) panelRefs.current[moveTo.current]?.focus({ preventScroll: true })
    moveTo.current = null
  }, [open])

  // Where a button inside a panel sent its person. A fresh object each time, so going to the same one twice works.
  const [sent, setSent] = useState<{ to: PanelId; row?: string } | null>(null)
  useEffect(() => {
    if (!sent) return
    const panel = panelRefs.current[sent.to]
    const row = sent.row !== undefined && [...panel?.querySelectorAll<HTMLElement>('[data-row]') ?? []].find(el => el.dataset.row === sent.row)
    if (row) row.focus()
    else panel?.focus({ preventScroll: true })
  }, [sent])

  function pick(p: PanelId | null) {
    if (p === null && open) tabRefs.current[open]?.focus()
    // On a computer it stays on the tab, to go on to the next one: the panel covers nothing there.
    moveTo.current = compact ? p : null
    setPicked(p)
    // An upright phone has room for one thing over the stage.
    if (p && layout === 'phone') setHandOpen(false)
  }

  /** For a button elsewhere on the table that opens a panel. */
  function goTo(p: PanelId, row?: string) {
    if (tabs.some(t => t.id === p)) {
      setPicked(p)
      if (layout === 'phone') setHandOpen(false)
    }
    setSent({ to: p, row })
  }

  function toggleHand() {
    if (!handOpen && layout === 'phone') setPicked(null)
    setHandOpen(!handOpen)
  }

  function onKeyDown(e: KeyboardEvent) {
    // Escape in the full-window dice tray only leaves the tray.
    if (e.key !== 'Escape' || !compact || e.nativeEvent.isComposing || (e.target as Element).closest('.tray.expanded')) return
    pick(null)
  }

  // The peeking hand opens and closes by a tap or a key, or by dragging it up or down. The click a drag ends in is not a tap.
  const drag = useRef<{ y: number; done: boolean } | null>(null)
  const peekRef = useRef<HTMLButtonElement>(null)
  function onDrag(e: PointerEvent) {
    const d = drag.current
    if (!d || d.done || Math.abs(e.clientY - d.y) < DRAG) return
    d.done = true
    if (e.clientY < d.y !== handOpen) toggleHand()
  }
  function onPeekClick(e: MouseEvent) {
    // A key press counts no clicks, so it is never the end of a drag.
    const dragged = e.detail > 0 && drag.current?.done
    drag.current = null
    if (!dragged) toggleHand()
  }
  function onHandKeyDown(e: KeyboardEvent) {
    // What is open inside the hand closes first, and says so by stopping the key.
    if (e.key !== 'Escape' || !(compact || tuck)) return
    setHandOpen(false)
    peekRef.current?.focus()
  }

  // The button that opens the hand comes and goes with the strip, so the keyboard follows it in.
  const handRef = useRef<HTMLDivElement>(null)
  const [toHand, setToHand] = useState(0)
  useEffect(() => { if (toHand) handRef.current?.focus({ preventScroll: true }) }, [toHand])
  function openHand() {
    if (layout === 'phone') setPicked(null)
    setHandOpen(true)
    setToHand(n => n + 1)
  }

  const panel = (p: PanelId) => panels[p] && (seen.includes(p) || shown(p)) && (
    <div
      key={p} id={`${id}-${p}`} ref={el => { panelRefs.current[p] = el }} className={`ts-panel ts-${p}`} hidden={!shown(p)}
      role="group" aria-label={PANELS.find(x => x.id === p)!.label} tabIndex={-1} onKeyDown={onKeyDown}
    >
      {layout === 'phone' && <button type="button" className="ts-close" aria-label="Close panel" onClick={() => pick(null)}>×</button>}
      <Boundary label={`the ${PANELS.find(x => x.id === p)!.label} panel`}>{panels[p]?.(shown(p), goTo)}</Boundary>
    </div>
  )

  // Beside what you hold on a computer, over the tabs on an upright phone, and down the side of one on its side, which has no
  // height to spare. An upright phone's open hand takes its place.
  const row = people && !(layout === 'phone' && handOpen) && <div className="ts-people"><Boundary label="the people at the table">{people(goTo)}</Boundary></div>

  return (
    <div className={`ts ts-${layout}${open ? ' ts-open' : ''}${beside && !compact ? ' ts-has-beside' : ''}${people ? ' ts-has-people' : ''}`}>
      {top && <div className="ts-top"><Boundary label="the bar across the top">{top(goTo)}</Boundary></div>}
      {beside && !compact && <div className="ts-beside"><Boundary label="what everyone holds">{beside(goTo)}</Boundary></div>}
      <div className="ts-stage"><Boundary label="the stage">{stage}</Boundary></div>
      {layout === 'side' && row}
      <div className="ts-dock">
        <div className="ts-tabs" role="group" aria-label="Panels">
          {tabs.map(t => {
            const news = t.id === 'chat' && unread && open !== 'chat'
            return (
              <button
                key={t.id} type="button" ref={el => { tabRefs.current[t.id] = el }} aria-controls={seen.includes(t.id) ? `${id}-${t.id}` : undefined}
                // Pressing the open one closes it on a phone. On a computer it is only the one that is on.
                {...(compact ? { 'aria-expanded': open === t.id } : { 'aria-pressed': open === t.id })}
                onClick={() => pick(compact && open === t.id ? null : t.id)}
              >
                {t.label}
                {news && <span className="unread-dot" role="img" aria-label="New messages" />}
              </button>
            )
          })}
        </div>
        {PANELS.map(p => panel(p.id))}
      </div>
      {(bottom || strip || (row && layout !== 'side')) && (
        <div className="ts-bottom">
          {layout === 'wide' && row}
          {(bottom || strip) && (
            <div className="ts-own">
              {strip && <Boundary label="your turn">{strip(openHand)}</Boundary>}
              {bottom && (tuck ? handOpen : compact) && (
                <button
                  type="button" ref={peekRef} className="ts-peek" aria-expanded={handOpen} aria-controls={`${id}-hand`} onClick={onPeekClick}
                  onPointerDown={e => { drag.current = { y: e.clientY, done: false }; e.currentTarget.setPointerCapture?.(e.pointerId) }}
                  onPointerMove={onDrag} onPointerCancel={() => { drag.current = null }}
                >
                  {handOpen ? <span>Put away</span> : bottom.summary}<span className="caret" aria-hidden="true">{handOpen ? '▾' : '▴'}</span>
                </button>
              )}
              {bottom && <div id={`${id}-hand`} ref={handRef} tabIndex={-1} className="ts-hand" hidden={(compact || tuck) && !handOpen} onKeyDown={onHandKeyDown}><Boundary label="what you hold">{bottom.content}</Boundary></div>}
            </div>
          )}
          {layout === 'phone' && row}
        </div>
      )}
    </div>
  )
}
