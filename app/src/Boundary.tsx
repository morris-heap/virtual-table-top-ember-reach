// Catches an error thrown while drawing, so one broken part never leaves a blank screen (VTTER-335).
// React only reports these to a class component, so this is the app's one class.
//
// Two sizes. `whole` wraps the app in main.tsx: it fills the window and offers Home as well. Without it the message
// sits in place of one region of the table screen, so the stage, the other panels and the live connection carry on.
//
// Trying again re-draws the same region, which is enough for a one-off error and for a chunk that failed to
// download (a new version shipped mid-session). It never reloads the page by itself: a crash that repeats would
// reload for ever, so a second failure says so and stops offering the button.
import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react'
import Link from './Link.tsx'

interface Props {
  /** What broke, in the table's own words: "the stage", "the Sheet panel". Shown to the player. */
  label: string
  /** The whole window, rather than one region of it: adds a way back to Home. */
  whole?: boolean
  children: ReactNode
}

interface State {
  failed: boolean
  /** Goes up every time it is re-drawn, so a fresh try starts from new children. */
  tries: number
  /** A second failure after a try: re-drawing doesn't fix this one, so stop offering it. */
  stuck: boolean
}

export default class Boundary extends Component<Props, State> {
  override state: State = { failed: false, tries: 0, stuck: false }

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // The console only: a player is never shown this, and it must not reach the table log.
    console.error(`[${this.props.label}]`, error, info.componentStack)
    // Failing again after a try means trying again won't help.
    if (this.state.tries > 0) this.setState({ stuck: true })
  }

  private retry = () => {
    this.setState(s => ({ failed: false, tries: s.tries + 1, stuck: s.stuck }))
  }

  override render() {
    const { label, whole, children } = this.props
    const { failed, tries, stuck } = this.state
    // A keyed Fragment, so a fresh try starts from new children while adding no element of its own: the table screen's
    // CSS matches direct children (`.ts-hand > .fight`), which a wrapper would break even with `display: contents`.
    if (!failed) return <Fragment key={tries}>{children}</Fragment>
    return (
      <div className={`boundary${whole ? ' boundary-whole' : ''}`} role="alert">
        <p>Something went wrong with {label}.</p>
        {stuck
          ? <p className="muted">Reloading the page should put it right. Nothing at the table is lost.</p>
          : <p className="muted">Nothing at the table is lost.</p>}
        <div className="boundary-acts">
          {!stuck && <button type="button" className="account-btn primary" onClick={this.retry}>Reload</button>}
          {whole && <Link to="/" className="account-btn">Go to Home</Link>}
        </div>
      </div>
    )
  }
}
