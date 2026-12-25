// VTTER-335: a crash shows a message and a way back, never a blank screen, and never reloads in a loop.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { lazy, Suspense, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Boundary from './Boundary.tsx'

// React reports a caught error to the console as well; the test asserts on it where it matters.
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

/** Throws while drawing until `fixed` is set, standing in for any broken component. */
function Boom({ fixed = false, what = 'boom' }: { fixed?: boolean; what?: string }): React.ReactElement {
  if (!fixed) throw new Error(what)
  return <p>It works now</p>
}

describe('Boundary', () => {
  it('draws its children while nothing is wrong', () => {
    render(<Boundary label="the stage"><p>The stage</p></Boundary>)
    expect(screen.getByText('The stage')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('adds no element of its own, so a parent\'s direct-child CSS still matches', () => {
    // `.ts-hand > .fight` and the like are real selectors on the table screen. A wrapper would break them,
    // and `display: contents` would not save it: that hides an element from layout, not from a selector.
    const { container } = render(
      <div className="ts-hand"><Boundary label="what you hold"><p className="fight">Your moves</p></Boundary></div>,
    )
    expect(container.querySelector('.ts-hand > .fight')).not.toBeNull()
  })

  it('shows a message naming what broke, instead of a blank screen', () => {
    const { container } = render(<Boundary label="the stage"><Boom /></Boundary>)
    expect(container).not.toBeEmptyDOMElement()
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong with the stage.')
  })

  it('announces the message to a screen reader', () => {
    render(<Boundary label="the stage"><Boom /></Boundary>)
    // role="alert" interrupts, so a player hears it without moving focus.
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('never shows the error itself, which could say something a player should not see', () => {
    render(<Boundary label="the stage"><Boom what="Grit of the hidden foe is 105" /></Boundary>)
    const alert = screen.getByRole('alert')
    expect(alert).not.toHaveTextContent('Grit')
    expect(alert).not.toHaveTextContent('105')
    expect(alert).not.toHaveTextContent('Error')
  })

  it('offers Home only for the whole page', () => {
    render(<Boundary label="this page" whole><Boom /></Boundary>)
    expect(screen.getByRole('link', { name: 'Go to Home' })).toBeVisible()
    cleanup()
    render(<Boundary label="the Sheet panel"><Boom /></Boundary>)
    expect(screen.queryByRole('link', { name: 'Go to Home' })).toBeNull()
  })

  it('draws the region again when Reload is pressed, and comes back', () => {
    function Fixable() {
      const [fixed, setFixed] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setFixed(true)}>Mend</button>
          <Boundary label="the stage"><Boom fixed={fixed} /></Boundary>
        </>
      )
    }
    render(<Fixable />)
    expect(screen.getByRole('alert')).toBeVisible()
    // Whatever made it fail has passed, as a one-off error or a chunk that downloads on the second try.
    fireEvent.click(screen.getByRole('button', { name: 'Mend' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(screen.getByText('It works now')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('stops offering Reload when it breaks again, so it never loops', () => {
    render(<Boundary label="the stage"><Boom /></Boundary>)
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    // Still broken: pressing it again would be the start of a loop.
    expect(screen.getByRole('alert')).toHaveTextContent('Reloading the page should put it right')
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull()
  })

  it('does not reload the page by itself', () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload } as Location)
    render(<Boundary label="the stage"><Boom /></Boundary>)
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reload).not.toHaveBeenCalled()
  })

  it('catches a page whose code fails to download', async () => {
    // A new version shipped mid-session, so the old chunk is gone.
    const Gone = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')))
    render(
      <Boundary label="the map editor">
        <Suspense fallback={<p>Loading…</p>}><Gone /></Suspense>
      </Boundary>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong with the map editor.')
  })

  it('logs the error for us, under the name of what broke', () => {
    render(<Boundary label="the Sheet panel"><Boom what="kaboom" /></Boundary>)
    const logged = vi.mocked(console.error).mock.calls.flat().join(' ')
    expect(logged).toContain('[the Sheet panel]')
    expect(logged).toContain('kaboom')
  })
})
