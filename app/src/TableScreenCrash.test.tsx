// VTTER-335: one broken part of the table screen never takes the table with it. The frame wraps each of its
// regions, so this holds for every caller and every GameSet.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TableScreen from './TableScreen.tsx'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // A computer: one panel stands open beside the stage.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false, media: query,
    addEventListener: () => {}, removeEventListener: () => {},
  }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

function Boom(): React.ReactElement {
  throw new Error('boom')
}

describe('a crash on the table screen', () => {
  it('leaves the stage and the other panels working when one panel breaks', () => {
    render(
      <TableScreen
        stage={<p>The staged map</p>}
        panels={{
          sheet: () => <Boom />,
          chat: () => <p>The table chat</p>,
          table: () => <p>The table panel</p>,
        }}
      />,
    )
    // The Sheet panel is the one open on a computer, and it is the one that broke.
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong with the Sheet panel.')
    // The stage is untouched, and so are the tabs that reach everything else.
    expect(screen.getByText('The staged map')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Chat' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Table' })).toBeVisible()
  })

  it('still opens another panel after one has broken', () => {
    render(
      <TableScreen
        stage={<p>The staged map</p>}
        panels={{ sheet: () => <Boom />, chat: () => <p>The table chat</p> }}
      />,
    )
    expect(screen.getByRole('alert')).toBeVisible()
    act(() => { screen.getByRole('button', { name: 'Chat' }).click() })
    expect(screen.getByText('The table chat')).toBeVisible()
  })

  it('keeps the panels and the tabs when the stage breaks', () => {
    render(
      <TableScreen
        stage={<Boom />}
        panels={{ sheet: () => <p>Your character</p> }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong with the stage.')
    expect(screen.getByText('Your character')).toBeVisible()
  })

  it('keeps the stage when the bar across the top breaks', () => {
    render(
      <TableScreen
        top={() => <Boom />}
        stage={<p>The staged map</p>}
        panels={{ sheet: () => <p>Your character</p> }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('the bar across the top')
    expect(screen.getByText('The staged map')).toBeVisible()
    expect(screen.getByText('Your character')).toBeVisible()
  })

  it('keeps the stage when what you hold breaks', () => {
    render(
      <TableScreen
        stage={<p>The staged map</p>}
        panels={{ sheet: () => <p>Your character</p> }}
        bottom={{ summary: <span>Your hand</span>, content: <Boom /> }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('what you hold')
    expect(screen.getByText('The staged map')).toBeVisible()
  })

  it('keeps the stage when the people at the table break', () => {
    render(
      <TableScreen
        stage={<p>The staged map</p>}
        people={() => <Boom />}
        panels={{ sheet: () => <p>Your character</p> }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('the people at the table')
    expect(screen.getByText('The staged map')).toBeVisible()
  })

  it('shows nothing broken when nothing is', () => {
    render(
      <TableScreen
        stage={<p>The staged map</p>}
        panels={{ sheet: () => <p>Your character</p>, chat: () => <p>The table chat</p> }}
      />,
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
