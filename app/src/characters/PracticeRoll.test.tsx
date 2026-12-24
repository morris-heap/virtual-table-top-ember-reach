// The practice roll on the sheet page (VTTER-89): offered on each weapon attack, rolled against a typed number, and saved
// nowhere.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import pregens from '../../../data/pregens.json'
import type { Character } from '../api/types.ts'
import type { Auth } from '../auth/useAuth.ts'
import type { CharacterSheet } from '../engine/sheet.ts'
import PracticeRoll from './PracticeRoll.tsx'
import SheetEditor from './SheetEditor.tsx'

const { repo } = vi.hoisted(() => {
  const state = { message: 'Saved', error: undefined }
  return { repo: { subscribe: () => () => {}, snapshot: () => state, save: vi.fn(() => Promise.resolve()), flush: vi.fn() } }
})
vi.mock('./current.ts', () => ({ characterRepository: () => repo, characters: {} }))
vi.mock('./Portrait.tsx', () => ({ default: () => null }))
afterEach(() => { cleanup(); repo.save.mockClear() })

const auth = { state: { status: 'signedOut' }, signIn: () => {} } as unknown as Auth
const sheet = (name: string) => parseSheet({ ...pregens.heroes.find(h => h.name === name), spark: 'Gnaw' }) as CharacterSheet
const open = (name: string) => render(<SheetEditor auth={auth} character={{ ...sheet(name), id: 'c1' } as unknown as Character} />)
const dice = (...rolls: [number, number][]) => () => {
  const [face, die] = rolls.shift()!
  return (face - 0.5) / die
}

describe('a practice roll from the sheet', () => {
  it('opens from an attack, rolls, and saves nothing', async () => {
    open('Bram Ashguard')
    fireEvent.click(within(screen.getByRole('region', { name: 'Attacks' })).getByRole('button', { name: 'Roll Sword' }))
    const panel = within(await screen.findByRole('region', { name: 'Practice roll: Sword' }, { timeout: 10_000 }))
    expect(panel.getByText('A practice roll. It changes nothing on the sheet.')).toBeInTheDocument()
    fireEvent.change(panel.getByLabelText('Defense'), { target: { value: '1' } })
    fireEvent.click(panel.getByRole('button', { name: 'Roll' }))
    expect(panel.getByText(/damage to the target|misses the target/)).toBeInTheDocument()
    expect(repo.save).not.toHaveBeenCalled()
    fireEvent.click(panel.getByRole('button', { name: 'Close practice roll' }))
    expect(screen.queryByRole('region', { name: 'Practice roll: Sword' })).toBeNull()
  }, 20_000)

  it('is offered on a weapon and not on a spell', () => {
    open('Tally Brasswick')
    expect(within(screen.getByRole('region', { name: 'Attacks' })).getAllByRole('button', { name: /^Roll / }).map(b => b.getAttribute('aria-label'))).toEqual(['Roll Dagger'])
    // One cell for the button and one for each column, on every row.
    const table = screen.getByRole('region', { name: 'Attacks' }).querySelector('table')!
    const heads = table.querySelectorAll('th').length
    for (const row of table.querySelectorAll('tbody > tr')) expect(row.querySelectorAll(':scope > td')).toHaveLength(heads)
    expect(table.querySelector('td td')).toBeNull()
  })

  it('asks what a rule asks and goes on from the same dice', () => {
    render(<PracticeRoll sheet={sheet('Bram Ashguard')} gameSet="emberreach" row={0} name="Sword" close={() => {}} rng={dice([2, 20], [5, 8])} />)
    fireEvent.change(screen.getByLabelText('Chip'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Answer' })).getByRole('button', { name: 'blue' }))
    expect(screen.getByText('9 damage to the target.')).toBeInTheDocument()
    expect(screen.getByText('Success')).toBeInTheDocument()
  })

  it.each([
    // A natural 20 is a Strong success too: both dice and Might, then doubled.
    ['a critical', [[20, 20], [5, 8], [7, 8]], '32 damage to', '(5+7Strong success+4Might)×2critical= 32'],
    // 5 + 6 misses 12 by 1, so half of 9.
    ['a Glancing hit', [[5, 20], [5, 8]], '4 damage to', '(5+4Might)÷2Glancing hit= 4rounded down'],
  ])('adds up the damage of %s', (_name, rolls, dealt, sum) => {
    render(<PracticeRoll sheet={sheet('Bram Ashguard')} gameSet="emberreach" row={0} name="Sword" close={() => {}} rng={dice(...rolls as [number, number][])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(screen.getByText(new RegExp(dealt))).toBeInTheDocument()
    expect(screen.getByText('Damage').parentElement!.textContent).toBe(`Damage${sum}`)
    expect(screen.queryByText('Also rolled')).toBeNull()
  })

  it('shows where the sheet and the rules differ', () => {
    const odd = { ...sheet('Bram Ashguard'), attacks: [{ name: 'Sword', toHit: '+9', damage: 'd8 + 4', properties: 'Versatile', notes: '' }] } as CharacterSheet
    render(<PracticeRoll sheet={odd} gameSet="emberreach" row={0} name="Sword" close={() => {}} />)
    expect(screen.getByText(/the sheet says d20 \+ 9 and the rules give d20 \+ 6/)).toBeInTheDocument()
  })

  it('says so for a game with no practice rolls', () => {
    render(<PracticeRoll sheet={sheet('Bram Ashguard')} gameSet="another-game" row={0} name="Sword" close={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('no practice rolls')
  })
})
