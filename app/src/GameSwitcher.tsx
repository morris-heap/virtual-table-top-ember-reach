// The name at the top left (VTTER-343). With more than one game to pick it opens the list of them, each with the line and
// picture its GameSet gives. With one it is the app's own name, and leads Home.
import { useId, useRef, useState } from 'react'
import { aboutOf } from './engine/about.ts'
import { afterSwitch } from './engine/gameChoice.ts'
import { useGame } from './gameContext.ts'
import { Logo } from './Landing.tsx'
import Link from './Link.tsx'
import { navigate, useRoute } from './nav.ts'
import { portraitSrc } from './portraitSrc.ts'
import { PRODUCT_NAME } from './product.ts'
import { useDismiss } from './useDismiss.ts'

/** Decoration: the name is always beside it. */
const GameIcon = ({ gameSet }: { gameSet: string }) => {
  const { icon } = aboutOf(gameSet)
  return icon ? <img className="game-icon" src={portraitSrc(icon)} alt="" width={28} height={28} /> : <Logo size={28} />
}

const Mark = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

/** `home` is for a Game's table: it has its own game whatever is picked, so the name only leads Home. */
export default function GameSwitcher({ home = false }: { home?: boolean }) {
  const { canSwitch } = useGame()
  return canSwitch && !home
    ? <Switcher />
    : <Link to="/" className="brand" aria-label={`${PRODUCT_NAME} home`}><Logo size={26} /><span>{PRODUCT_NAME}</span></Link>
}

function Switcher() {
  const { current, offered, pick } = useGame()
  const route = useRoute()
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const onKey = useDismiss(area, open, () => setOpen(false))

  function choose(gameSet: string) {
    setOpen(false)
    trigger.current?.focus()
    if (gameSet === current) return
    pick(gameSet)
    const to = afterSwitch(route, gameSet)
    if (to) navigate(to)
  }

  return (
    <div
      className="game-switch"
      ref={area}
      onKeyDown={e => { if (open && e.key === 'Escape') trigger.current?.focus(); onKey(e) }}
      onBlur={e => { if (e.relatedTarget && !area.current?.contains(e.relatedTarget)) setOpen(false) }}
    >
      <button ref={trigger} type="button" className="brand" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${aboutOf(current).label}, switch game`} onClick={() => setOpen(!open)}>
        <GameIcon gameSet={current} /><span>{aboutOf(current).label}</span><Mark d={open ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} />
      </button>
      {open && (
        <div className="game-list" id={id}>
          <p id={`${id}-title`}>Switch game</p>
          <ul aria-labelledby={`${id}-title`}>
            {offered.map(g => (
              <li key={g}>
                <button type="button" aria-current={g === current ? 'true' : undefined} onClick={() => choose(g)}>
                  <GameIcon gameSet={g} />
                  <span><b>{aboutOf(g).label}</b><small>{aboutOf(g).tagline}</small></span>
                  {g === current && <Mark d="M3 8.5l3.2 3.2L13 4.5" />}
                </button>
              </li>
            ))}
          </ul>
          <p>Your characters, maps and Mythos are kept separately for each game. Friends are the same in all of them.</p>
        </div>
      )}
    </div>
  )
}
