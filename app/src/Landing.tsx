// Landing page for signed-out visitors (VTTER-59). What it says about the game is the default GameSet's
// (data/gamesets/<id>/about.json, VTTER-251); what it says about the app and accounts is here. A GameSet whose landing page
// has a `dive` gets the page that scrolls through a 3D scene (front/DivePage.tsx, VTTER-321), any other the plain one.
import type { CSSProperties, ReactNode } from 'react'
import Link from './Link.tsx'
import { socialProviders } from './auth/config.ts'
import type { SocialProvider } from './auth/oauth.ts'
import type { SentTo } from './auth/returnTo.ts'
import type { Auth } from './auth/useAuth.ts'
import DivePage from './front/DivePage.tsx'
import { aboutOf, sampleRoll, startingCap, type PillarIcon, type SampleDef } from './engine/about.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { rollerOf, type RollerDef } from './engine/roller.ts'
import { PRODUCT_NAME, REPOSITORY } from './product.ts'
import { shelfOf } from './engine/books.ts'

export function Logo({ size = 32 }: { size?: number }) {
  // An ember inside a twenty-sided die silhouette.
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="logo-fill" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#d9531e" />
          <stop offset="1" stopColor="#ffb347" />
        </linearGradient>
      </defs>
      <path d="M32 3 57 17.5v29L32 61 7 46.5v-29Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M32 15c3 7 11 11 11 21a11 11 0 0 1-22 0c0-5 3-8 5-10 0 4 2 6 4 6-1-6 0-12 2-17Z" fill="url(#logo-fill)" />
    </svg>
  )
}

// Provider marks for the social sign-in buttons (each company's own logo colors).
const PROVIDER_ICON: Record<SocialProvider, ReactNode> = {
  Google: (
    <>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1a7 7 0 0 1-6.6-4.8h-4v3.1A12 12 0 0 0 12 24" />
      <path fill="#FBBC05" d="M5.4 14.4a7 7 0 0 1 0-4.6V6.7h-4a12 12 0 0 0 0 10.8z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.7l4 3.1A7 7 0 0 1 12 4.8" />
    </>
  ),
  Microsoft: (
    <>
      <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
      <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
      <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
      <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
    </>
  ),
  GitHub: (
    <path fill="#1f2328" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2 0 1.9 1.2 1.9 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8 0 3.2.9.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1 .9 2.2v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3" />
  ),
}

function SocialButtons({ auth }: { auth: Auth }) {
  if (socialProviders.length === 0) return null
  return (
    <div className="lp-social" role="group" aria-label="Continue with another account">
      <span className="lp-or">or continue with</span>
      <div className="lp-social-row">
        {socialProviders.map(p => (
          <button key={p} type="button" className="lp-social-btn" onClick={() => auth.signInWith(p)}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">{PROVIDER_ICON[p]}</svg>
            <span>{p}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

const PILLAR_ICON: Record<PillarIcon, ReactNode> = {
  die: <path d="M12 2 21 7v10l-9 5-9-5V7Zm0 5-4.5 7.5h9Z" />,
  pips: <path d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm1.5 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm7 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z" />,
  arrow: <path d="M4 12h12.2l-4.6-4.6L13 6l7 6-7 6-1.4-1.4 4.6-4.6H4Z" />,
  lock: <path d="M12 2a5 5 0 0 1 5 5v2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v2h6V7a3 3 0 0 0-3-3Z" />,
}

/** What the app itself offers, whatever the game. */
const APP_PILLAR = {
  icon: 'lock' as const,
  title: 'Your characters, on every device',
  body: 'Sign in and your saved characters follow you from your laptop at home to your phone at the table.',
}

/** An example roll of the game's own check. */
function SampleCard({ sample, roller }: { sample: SampleDef; roller: RollerDef }) {
  const result = sampleRoll(sample, roller)
  if (!result) return null
  const { check, tokens } = roller
  const { degree } = result
  return (
    <figure
      className="lp-card"
      aria-label={`Example ${check.name}: ${result.total} against ${check.targetLabel} ${result.target}, ${degree.label}`}
    >
      <div className="lp-card-head">
        <span>{sample.title}</span>
        <span className="lp-dc">{check.targetLabel} {result.target} · {sample.target}</span>
      </div>
      <div className="lp-card-roll">
        <div className="lp-die" aria-hidden="true">{result.natural}</div>
        <div>
          <div className="lp-total">{result.total}</div>
          <div className="lp-math">
            d{check.die} {result.natural}{check.inputs.map(i => ` + ${sample.inputs[i.id].label} ${sample.inputs[i.id].value}`).join('')}
          </div>
        </div>
      </div>
      <div className={`lp-card-result ${degree.tone}`}>
        <b>{degree.label}</b>
        <span>{result.margin >= 0 ? 'Beat' : 'Missed'} the {check.targetLabel} by {Math.abs(result.margin)}. {degree.hint}</span>
      </div>
      {tokens && sample.tokens !== undefined && (
        <>
          <div className="lp-pips" aria-hidden="true">
            {Array.from({ length: startingCap(roller) }, (_, i) => <span key={i} className={i < sample.tokens! ? 'on' : ''} />)}
          </div>
          <figcaption>Your {tokens.prop.label.toLowerCase()}</figcaption>
        </>
      )}
    </figure>
  )
}

/** "Google", "Google or Microsoft", "Google, Microsoft or GitHub". */
function listOr(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}

/** What someone who followed a link reads first (VTTER-334). It says nothing about what the link opens: they may not be allowed to know. */
const SENT: Record<SentTo, string> = {
  game: "You were sent to a Game. Sign in or create a free account to join it, and you'll go straight there.",
  page: "The page you opened needs an account. Sign in or create a free one, and you'll go straight there.",
}

interface LandingProps {
  auth: Auth
  onGuest: () => void
  /** What the visitor's link leads to, when it needs an account. */
  sent?: SentTo
}

export default function Landing({ auth, onGuest, sent }: LandingProps) {
  const { landing, rulesVersion } = aboutOf(DEFAULT_GAME_SET)
  if (!landing?.dive) return <PlainPage auth={auth} onGuest={onGuest} sent={sent} />
  const roller = rollerOf(DEFAULT_GAME_SET)
  return (
    <DivePage
      landing={landing}
      dive={landing.dive}
      rulesVersion={rulesVersion}
      error={errorOf(auth)}
      notice={sent && SENT[sent]}
      logo={<Logo size={30} />}
      social={<SocialButtons auth={auth} />}
      rollerName={roller ? `${roller.check.name} roller` : 'Dice tray'}
      onSignIn={auth.signIn}
      onSignUp={auth.signUp}
      onGuest={onGuest}
    />
  )
}

const errorOf = (auth: Auth) => (auth.state.status === 'signedOut' ? auth.state.error : undefined)

/** The landing page of a GameSet with no scene of its own. */
function PlainPage({ auth, onGuest, sent }: LandingProps) {
  const error = errorOf(auth)
  const { landing, rulesVersion } = aboutOf(DEFAULT_GAME_SET)
  const roller = rollerOf(DEFAULT_GAME_SET)
  const rules = rulesVersion ? ` · Rules v${rulesVersion}` : ''

  return (
    <div className="landing">
      <header className="lp-nav">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label={`${PRODUCT_NAME} home`}>
          <Logo size={30} />
          <span>{PRODUCT_NAME}</span>
        </a>
        <button type="button" className="lp-btn ghost small" onClick={auth.signIn}>Sign in</button>
      </header>

      <section className="lp-banner" aria-labelledby="lp-title">
        <div className="embers" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => <span key={i} style={{ '--i': i } as CSSProperties} />)}
        </div>
        <div className="lp-banner-inner">
          <div className="lp-copy">
            {landing?.eyebrow && <p className="lp-eyebrow">{landing.eyebrow}{rules}</p>}
            <h1 id="lp-title">{landing?.title ?? PRODUCT_NAME}</h1>
            {landing && <p className="lp-lead">{landing.lead}</p>}

            {error && <p className="lp-alert" role="alert">{error}</p>}
            {sent && <p className="lp-notice" role="status">{SENT[sent]}</p>}

            <div className="lp-ctas">
              <button type="button" className="lp-btn primary" onClick={auth.signUp}>Create free account</button>
              <button type="button" className="lp-btn secondary" onClick={auth.signIn}>Sign in</button>
            </div>
            <SocialButtons auth={auth} />
            <p className="lp-fine">
              Free while the game is in development. Sign in with your email address
              {socialProviders.length > 0 && ` or your ${listOr(socialProviders)} account`}.
            </p>
            <button type="button" className="lp-link" onClick={onGuest}>
              Just want to roll? Try the {roller ? `${roller.check.name} roller` : 'dice tray'} without an account <span aria-hidden="true">→</span>
            </button>
          </div>

          {landing?.sample && roller && <SampleCard sample={landing.sample} roller={roller} />}
        </div>
      </section>

      <section className="lp-section" aria-labelledby="lp-pillars">
        <p className="lp-eyebrow">Built for the table</p>
        <h2 id="lp-pillars">Fast to learn, deep to master</h2>
        <div className="lp-grid">
          {[...(landing?.pillars ?? []), APP_PILLAR].map(p => (
            <article key={p.title} className="lp-feature">
              <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">{PILLAR_ICON[p.icon]}</svg>
              <h3>{p.title}</h3>
              <p>{p.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section lp-companion" aria-labelledby="lp-app">
        <div>
          <p className="lp-eyebrow">The companion app</p>
          <h2 id="lp-app">Everything you need at the table</h2>
          <ul className="lp-list">
            {landing?.features?.map(f => <li key={f.title}><b>{f.title}</b> {f.body}</li>)}
            <li><b>Saved characters.</b> Your sheets, kept safe in your account.</li>
            <li><b>Character sheets.</b> A guide walks you through making a character.</li>
          </ul>
        </div>
        <div className="lp-cta-box">
          <h3>{landing?.callToAction ?? 'Ready to play?'}</h3>
          <button type="button" className="lp-btn primary" onClick={auth.signUp}>Create free account</button>
          <button type="button" className="lp-btn secondary" onClick={auth.signIn}>I already have an account</button>
        </div>
      </section>

      <p className="lp-trust">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5Zm-1 13.4-3.7-3.7 1.4-1.4 2.3 2.3 4.9-4.9 1.4 1.4Z" />
        </svg>
        Secure sign-in by Amazon Cognito. Your password never reaches {PRODUCT_NAME} servers.
      </p>

      <footer className="lp-footer">
        <span>{PRODUCT_NAME} (working title){rules}</span>
        {shelfOf() && <Link to="/library">Open the library</Link>}
        <Link to="/characters">Create or open local characters without signing in</Link>
        <a href={REPOSITORY}>GitHub</a>
      </footer>
    </div>
  )
}
