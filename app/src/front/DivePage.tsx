// The landing page that scrolls through a 3D scene (VTTER-321): sky and sea at the top, down to the sea bed at the end.
// Its words, pictures and choice of scene are the GameSet's (about.json `landing.dive`). The page is ordinary text in order,
// so it reads the same with no 3D, with less motion, and to a screen reader; dive.ts plays the scene behind it.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from '../Link.tsx'
import { PRODUCT_NAME, REPOSITORY } from '../product.ts'
import { shelfOf } from '../engine/books.ts'
import type { DiveDef, DivePart, LandingDef } from '../engine/about.ts'
import { startDive, type Dive } from './dive.ts'
import { SCENES, type SceneDef } from './scenes.ts'
import './front.css'

// How each panel swings in and away (scroll.ts, Swing). The page takes them in turn, so neighbours never move alike.
const SWINGS: Record<DivePart['kind'] | 'join', string[]> = {
  panels: ['6,-34,-5,-160,0,-200', '-8,38,6,190,0,-240', '10,-28,4,-120,40,-260'],
  line: ['30,0,0,0,60,-200', '-14,0,0,0,80,-160'],
  card: ['38,-70,-26,-220,0,-500', '-30,80,28,240,0,-520', '44,-60,20,-200,0,-560'],
  columns: ['10,46,-6,-160,0,-260', '10,-46,6,160,0,-260'],
  picture: ['24,-40,5,180,0,-320'],
  join: ['-10,14,0,-40,60,-120'],
}
const swingOf = (kind: keyof typeof SWINGS, n: number) => SWINGS[kind][n % SWINGS[kind].length]

/** One stretch of the page. `n` counts the parts of its kind, so cards sit left and right in turn. */
function Part({ part, n }: { part: DivePart; n: number }) {
  switch (part.kind) {
    case 'panels':
      return (
        <section className="fd-panels" data-at={part.at}>
          {part.items.map((p, i) => (
            <div key={p.title} className="fd-pane" data-swing={swingOf('panels', i)}><h2>{p.title}</h2><p>{p.body}</p></div>
          ))}
        </section>
      )
    case 'line':
      return (
        <section className={part.body ? 'fd-low' : undefined} data-at={part.at}>
          <div className="fd-line" data-swing={swingOf('line', n)}><h2>{part.title}</h2>{part.body && <p>{part.body}</p>}</div>
        </section>
      )
    case 'card':
      return (
        <section data-at={part.at}>
          <div className={`fd-card${part.red ? ' red' : ''}${n % 2 ? ' right' : ''}`} data-swing={swingOf('card', n)}>
            {['top', 'foot'].map(end => <span key={end} className={`fd-corner ${end}`} aria-hidden="true">{[...part.corner].join('\n')}</span>)}
            <h2>{part.title}</h2>
            <p>{part.body}</p>
          </div>
        </section>
      )
    case 'columns':
      return (
        <section className="fd-tall" data-at={part.at}>
          <div className="fd-columns">
            {part.items.map((c, i) => (
              <div key={c.title} className="fd-pane" data-swing={swingOf('columns', i)}>
                <h2>{c.title}</h2>
                <ul>{c.points.map(p => <li key={p.title}><b>{p.title}</b> {p.body}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>
      )
    case 'picture':
      return (
        <section data-at={part.at}>
          <figure className="fd-pane fd-picture" data-swing={swingOf('picture', n)}>
            <img src={import.meta.env.BASE_URL + part.image} width={part.width} height={part.height} alt={part.alt} loading="lazy" />
            <figcaption><h2>{part.title}</h2><p>{part.body}</p></figcaption>
          </figure>
        </section>
      )
  }
}

function Credits({ credits }: { credits: SceneDef['credits'] }) {
  return (
    <span>
      {credits.label}:{' '}
      {credits.by.map((c, i) => (
        <span key={c.name}>
          {i > 0 && ', '}
          {c.href ? <a href={c.href}>{c.name}</a> : c.name}
          {c.licence && <> (<a href={c.licence.href}>{c.licence.name}</a>)</>}
        </span>
      ))}
    </span>
  )
}

const CALM = '(prefers-reduced-motion: reduce)'
/** Whether the visitor asks for less motion, which leaves nothing to pause. */
function useCalm(): boolean {
  const [calm, setCalm] = useState(() => matchMedia(CALM).matches)
  useEffect(() => {
    const query = matchMedia(CALM)
    const change = () => setCalm(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return calm
}

export interface DivePageProps {
  landing: LandingDef
  dive: DiveDef
  rulesVersion?: string
  /** Why the last sign-in failed. */
  error?: string
  /** Why someone who followed a link is seeing this page. */
  notice?: string
  logo: ReactNode
  social: ReactNode
  /** What the page calls trying the dice without an account. */
  rollerName: string
  onSignIn: () => void
  onSignUp: () => void
  onGuest: () => void
}

export default function DivePage({ landing, dive, rulesVersion, error, notice, logo, social, rollerName, onSignIn, onSignUp, onGuest }: DivePageProps) {
  const page = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const poster = useRef<HTMLElement>(null)
  const running = useRef<Dive | null>(null)
  const [paused, setPaused] = useState(false)
  const [sound, setSound] = useState(false)
  const calm = useCalm()
  const scene = SCENES[dive.scene]

  useEffect(() => {
    const d = startDive({ page: page.current!, stage: stage.current!, poster: poster.current!, scene })
    running.current = d
    return () => {
      running.current = null
      d.stop()
    }
  }, [scene])
  useEffect(() => running.current?.pause(paused), [paused, scene])

  const toggleSound = () => {
    running.current?.sound().then(setSound, (e: Error) => console.warn('The sound did not start:', e.message))
  }
  const soundLabel = sound ? 'Turn off the sound' : 'Turn on the sound'
  const pauseLabel = paused ? 'Start the motion' : 'Pause the motion'
  const seen: Partial<Record<DivePart['kind'], number>> = {}

  return (
    <div className="fd" ref={page}>
      <picture className="fd-poster" ref={poster} aria-hidden="true">
        <source media="(max-width: 760px) and (orientation: portrait)" srcSet={scene.poster.tall} />
        <img src={scene.poster.wide} alt="" fetchPriority="high" />
      </picture>
      <div className="fd-stage" ref={stage} aria-hidden="true" />

      <header className="fd-bar">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label={`${PRODUCT_NAME} home`}>{logo}<span>{PRODUCT_NAME}</span></a>
        <div className="fd-row">
          <button type="button" className="fd-btn quiet icon" aria-label={soundLabel} title={soundLabel} onClick={toggleSound}>
            <svg width="20" height="18" viewBox="0 0 20 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 6.5h3.2L10 2.5v13l-4.8-4H2z" fill="currentColor" />
              <path d={sound ? 'M13 6.2a4 4 0 010 5.6M15.6 3.8a7.4 7.4 0 010 10.4' : 'M13.5 6.7l4.6 4.6M18.1 6.7l-4.6 4.6'} />
            </svg>
          </button>
          {!calm && (
            <button type="button" className="fd-btn quiet icon" aria-label={pauseLabel} title={pauseLabel} onClick={() => setPaused(!paused)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d={paused ? 'M4 2l10 6-10 6z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z'} />
              </svg>
            </button>
          )}
          <button type="button" className="fd-btn quiet" onClick={onSignIn}>Sign in</button>
        </div>
      </header>

      <main className="fd-main">
        <section className="fd-first" data-at={0}>
          <div className="fd-first-in">
            <h1>{landing.title}</h1>
            <div className="fd-say">
              {error && <p className="fd-alert" role="alert">{error}</p>}
              {notice && <p className="fd-notice" role="status">{notice}</p>}
              <p>{landing.lead}</p>
              <div className="fd-row"><button type="button" className="fd-btn" onClick={onSignUp}>Create free account</button>{shelfOf() && <Link to="/library" className="fd-btn quiet">Open the library</Link>}</div>
            </div>
          </div>
          <div className="fd-cue">
            <svg width="18" height="22" viewBox="0 0 18 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 2v17M2 12l7 7 7-7" /></svg>
            <span>{dive.cue}</span>
            {!sound && <button type="button" className="fd-btn quiet" onClick={toggleSound}>Play with sound</button>}
          </div>
        </section>

        {dive.parts.map(part => {
          const n = seen[part.kind] ?? 0
          seen[part.kind] = n + 1
          return <Part key={part.at} part={part} n={n} />
        })}

        <section className="fd-join" data-at={10}>
          <div className="fd-pane" data-swing={swingOf('join', 0)}>
            <h2>{landing.callToAction}</h2>
            <p>Free while the game is being made, and players never pay to join a friend’s Game.</p>
            <button type="button" className="fd-btn" onClick={onSignUp}>Create free account</button>
            {social}
          </div>
          <footer className="fd-footer">
            <span>{PRODUCT_NAME} (working title){rulesVersion && ` · Rules v${rulesVersion}`}</span>
            <button type="button" className="fd-link" onClick={onGuest}>{rollerName}, no account needed</button>
            {shelfOf() && <Link to="/library">Library</Link>}
            <Link to="/characters">Characters without an account</Link>
            <a href={REPOSITORY}>GitHub</a>
            <Credits credits={scene.credits} />
          </footer>
        </section>
      </main>
    </div>
  )
}
