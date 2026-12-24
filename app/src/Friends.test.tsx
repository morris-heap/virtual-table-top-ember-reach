// The Friends screen and the Game page's friend picker (VTTER-73), rendered against a fake API client.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FriendsView } from './Friends.tsx'
import { InviteFriend } from './GamePage.tsx'
import type { FriendLists, GameMember, Person } from './api/types.ts'
import { friendsApi, playersApi, profileApi } from './api/client.ts'
import { NAME_SEARCH } from './engine/friends.ts'

vi.mock('./api/client.ts', () => ({
  friendsApi: { list: vi.fn(), request: vi.fn(), remove: vi.fn(), adventures: vi.fn(), adventure: vi.fn(), sagas: vi.fn(() => Promise.resolve([])), saga: vi.fn(), mythosList: vi.fn(() => Promise.resolve([])), mythos: vi.fn(), messages: vi.fn(), markRead: vi.fn(), send: vi.fn() },
  playersApi: { find: vi.fn() }, profileApi: { get: vi.fn() },
  gamesApi: {}, adventuresApi: {},
  ApiError: class extends Error {},
}))
// The Game page imports the offline-capable character repository; this screen never touches it.
vi.mock('./characters/current.ts', () => ({ characters: {}, characterRepository: () => ({}) }))

const api = vi.mocked(friendsApi)
const players = vi.mocked(playersApi)
const ana: Person = { playerId: 'EMBER-AAAAB', displayName: 'Ana' }
const ben: Person = { playerId: 'EMBER-AAAAC', displayName: 'Ben' }
const cal: Person = { playerId: 'EMBER-AAAAD', displayName: '' } // no display name: shows the player ID
const lists = (over: Partial<FriendLists> = {}): FriendLists => ({ friends: [], incoming: [], outgoing: [], ...over })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(profileApi.get).mockResolvedValue({ playerId: 'EMBER-MINE22', displayName: 'Me', gameMaster: false } as never)
  api.messages.mockResolvedValue({ messages: [], hasMore: false })
  api.markRead.mockResolvedValue(undefined)
  for (const list of [api.mythosList, api.sagas, api.adventures]) list.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

describe('FriendsView', () => {
  it('shows friends, requests for you, and requests waiting on them', () => {
    render(<FriendsView lists={lists({ friends: [ana], incoming: [ben], outgoing: [cal] })} onChange={vi.fn()} />)
    expect(within(screen.getByRole('region', { name: 'Your friends' })).getByText('Ana')).toBeVisible()
    expect(within(screen.getByRole('region', { name: 'Requests for you' })).getByText('Ben')).toBeVisible()
    // A person with no display name is listed by player ID, never as a blank row.
    expect(within(screen.getByRole('region', { name: 'Waiting for an answer' })).getAllByText('EMBER-AAAAD')).not.toHaveLength(0)
  })

  it('hides the request sections when they are empty and says so for friends', () => {
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Requests for you' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Waiting for an answer' })).toBeNull()
    expect(screen.getByText(/No friends yet/)).toBeVisible()
  })

  it('shows your own player ID to copy', async () => {
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    expect(await screen.findByText('EMBER-MINE22')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Copy your player ID' })).toBeVisible()
  })

  it('searches for text that is not a player ID, and never sends it as a request', async () => {
    players.find.mockResolvedValue([])
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Their player ID/), { target: { value: 'ana please' } })
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Find them' }))
    await waitFor(() => expect(players.find).toHaveBeenCalledWith('ana please'))
    expect(api.request).not.toHaveBeenCalled()
  })

  it('sends a request with the ID upper-cased and shows the new lists', async () => {
    const after = lists({ outgoing: [ana] })
    api.request.mockResolvedValue(after)
    const onChange = vi.fn()
    render(<FriendsView lists={lists()} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText(/Their player ID/), { target: { value: ' ember-aaaab ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(after))
    expect(api.request).toHaveBeenCalledWith('EMBER-AAAAB')
  })

  it('shows the API message when a request is refused', async () => {
    api.request.mockRejectedValue(new Error('No player has that ID'))
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Their player ID/), { target: { value: 'EMBER-AAAAB' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No player has that ID')
  })

  it('accepts a request by asking back, and declines with a delete then a refresh', async () => {
    const accepted = lists({ friends: [ben] })
    api.request.mockResolvedValue(accepted)
    api.remove.mockResolvedValue(undefined)
    api.list.mockResolvedValue(lists())
    const onChange = vi.fn()
    render(<FriendsView lists={lists({ incoming: [ben] })} onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: 'Accept Ben' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(accepted))
    expect(api.request).toHaveBeenCalledWith(ben.playerId)

    fireEvent.click(screen.getByRole('button', { name: 'Decline Ben' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(ben.playerId))
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(lists()))
  })

  it('cancels a request you sent', async () => {
    api.remove.mockResolvedValue(undefined)
    api.list.mockResolvedValue(lists())
    render(<FriendsView lists={lists({ outgoing: [ana] })} onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request to Ana' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(ana.playerId))
  })

  it('removes a friend only after you confirm', async () => {
    api.remove.mockResolvedValue(undefined)
    api.list.mockResolvedValue(lists())
    const confirm = vi.spyOn(window, 'confirm')
    window.history.replaceState(null, '', '/friends/EMBER-AAAAB/chat')
    render(<FriendsView lists={lists({ friends: [ana] })} onChange={vi.fn()} playerId={ana.playerId} />)
    const remove = () => {
      fireEvent.click(screen.getByRole('button', { name: 'More for Ana' }))
      fireEvent.click(screen.getByRole('button', { name: 'Remove from friends' }))
    }

    confirm.mockReturnValueOnce(false)
    remove()
    expect(api.remove).not.toHaveBeenCalled()

    confirm.mockReturnValueOnce(true)
    remove()
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(ana.playerId))
    // Their chat is gone too, so the page goes back to the list.
    await waitFor(() => expect(window.location.pathname).toBe('/friends'))
  })

  it('shows an open friend\'s shared adventures and links to each', async () => {
    api.sagas.mockResolvedValue([])
    api.adventures.mockResolvedValue([
      { id: '44444444-4444-4444-8444-444444444444', title: 'The Cold Hearth', summary: '', levelMin: 1, levelMax: 2, visibility: 'friends', updatedAt: 'x' },
    ])
    render(<FriendsView lists={lists({ friends: [ana] })} onChange={vi.fn()} playerId={ana.playerId} />)
    const link = await screen.findByRole('link', { name: /The Cold Hearth/ })
    expect(link).toHaveAttribute('href', '/friends/EMBER-AAAAB/adventures/44444444-4444-4444-8444-444444444444')
    expect(api.adventures).toHaveBeenCalledWith(ana.playerId)
  })

  it('lists a friend\'s shared Sagas beside their adventures (VTTER-236)', async () => {
    api.adventures.mockResolvedValue([])
    api.sagas.mockResolvedValue([
      { id: '11111111-1111-4111-8111-111111111111', title: 'The Long Dark', summary: '', gameSet: 'emberreach', visibility: 'friends', adventureCount: 3, updatedAt: 'x' },
    ])
    render(<FriendsView lists={lists({ friends: [ana] })} onChange={vi.fn()} playerId={ana.playerId} />)
    const link = await screen.findByRole('link', { name: /The Long Dark/ })
    expect(link).toHaveAttribute('href', '/friends/EMBER-AAAAB/sagas/11111111-1111-4111-8111-111111111111')
    expect(screen.getByText('3 adventures')).toBeInTheDocument()
  })
})

describe('InviteFriend (Game page)', () => {
  const seated = (...people: Person[]): GameMember[] =>
    people.map(p => ({ ...p, role: 'player' as const, character: null, mine: false }))

  it('offers only friends who are not already at the table, and invites the one picked', async () => {
    api.list.mockResolvedValue(lists({ friends: [ana, ben] }))
    const onInvite = vi.fn()
    render(<InviteFriend members={seated(ana)} busy={false} onInvite={onInvite} />)

    const pick = await screen.findByLabelText('Invite a friend')
    expect(within(pick).queryByText(/Ana/)).toBeNull()
    fireEvent.change(pick, { target: { value: ben.playerId } })
    fireEvent.click(screen.getByRole('button', { name: 'Invite friend' }))
    expect(onInvite).toHaveBeenCalledWith(ben.playerId)
  })

  it('points to the Friends page when there are no friends, and stays hidden if the list fails to load', async () => {
    api.list.mockResolvedValueOnce(lists())
    render(<InviteFriend members={[]} busy={false} onInvite={vi.fn()} />)
    expect(await screen.findByRole('link', { name: 'Friends' })).toHaveAttribute('href', '/friends')
    cleanup()

    api.list.mockRejectedValueOnce(new Error('down'))
    const { container } = render(<InviteFriend members={[]} busy={false} onInvite={vi.fn()} />)
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2))
    expect(container).toBeEmptyDOMElement()
  })
})

describe('FriendsView: find by display name (VTTER-108)', () => {
  const search = (name: string) => {
    fireEvent.change(screen.getByLabelText(/whole display name/), { target: { value: name } })
    fireEvent.click(screen.getByRole('button', { name: 'Find them' }))
  }

  it('searches with the name tidied up, and lists every match with its player ID so you can pick', async () => {
    players.find.mockResolvedValue([ana, { playerId: 'EMBER-AAAAE', displayName: 'Ana' }])
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    search('  Ana   ')
    const results = await screen.findByRole('list', { name: 'Search results' })
    expect(players.find).toHaveBeenCalledWith('Ana')
    // Same name twice: the player ID is what tells them apart.
    expect(within(results).getByText('EMBER-AAAAB')).toBeVisible()
    expect(within(results).getByText('EMBER-AAAAE')).toBeVisible()
    expect(within(results).getAllByRole('button')).toHaveLength(2)
  })

  it('sends the request for the one you pick', async () => {
    const after = lists({ outgoing: [ana] })
    players.find.mockResolvedValue([ana])
    api.request.mockResolvedValue(after)
    const onChange = vi.fn()
    render(<FriendsView lists={lists()} onChange={onChange} />)
    search('Ana')
    fireEvent.click(await screen.findByRole('button', { name: 'Send request to Ana (EMBER-AAAAB)' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(after))
    expect(api.request).toHaveBeenCalledWith('EMBER-AAAAB')
  })

  it('says where a match already stands instead of offering a second request', async () => {
    players.find.mockResolvedValue([ana, ben, cal])
    render(<FriendsView lists={lists({ friends: [ana], outgoing: [ben], incoming: [cal] })} onChange={vi.fn()} />)
    search('x')
    const results = await screen.findByRole('list', { name: 'Search results' })
    expect(within(results).getByText('Already friends')).toBeVisible()
    expect(within(results).getByText('Request sent')).toBeVisible()
    // Someone who already asked you is answered by accepting.
    expect(within(results).getByRole('button', { name: /^Accept/ })).toBeVisible()
    expect(within(results).queryByRole('button', { name: /^Send request/ })).toBeNull()
  })

  it('says so when no one is found', async () => {
    players.find.mockResolvedValue([])
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    search('Nobody')
    expect(await screen.findByText(/No one found called/)).toHaveTextContent('Nobody')
  })

  it('shows the API message, such as the rate limit, and keeps the search box', async () => {
    players.find.mockRejectedValue(new Error('You are searching too fast. Wait a moment.'))
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    search('Ana')
    expect(await screen.findByRole('alert')).toHaveTextContent('searching too fast')
    expect(screen.getByLabelText(/whole display name/)).toHaveValue('Ana')
  })

  it('tells you the result cap from /data, and does not search for blank text', () => {
    render(<FriendsView lists={lists()} onChange={vi.fn()} />)
    expect(screen.getByText(new RegExp(`up to ${NAME_SEARCH.maxResults} matches`))).toBeVisible()
    fireEvent.change(screen.getByLabelText(/whole display name/), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Find them' })).toBeDisabled()
    expect(players.find).not.toHaveBeenCalled()
  })
})

describe('FriendsView: the list and the open chat (VTTER-342)', () => {
  const at = '2026-12-23T18:00:00.000Z'
  const robin = { ...ana, displayName: 'Robin Hart', online: true, game: { id: 'g-1', name: 'Friday' }, unread: true, unreadCount: 2, last: { mine: false, text: 'We are late.', createdAt: at } }
  const theo = { ...ben, displayName: 'Theo Marsh', unread: false, unreadCount: 0, last: { mine: true, text: 'See you Tuesday', createdAt: at } }
  const phone = () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))

  it('says who is here, the last message and how many wait, and opens a chat from the row', () => {
    render(<FriendsView lists={lists({ friends: [theo, robin, cal] })} onChange={vi.fn()} />)
    const rows = within(screen.getByRole('region', { name: 'Your friends' })).getAllByRole('link')
    // Online friends come first.
    expect(rows[0]).toHaveTextContent('Robin Hart')
    expect(rows[0]).toHaveTextContent('Friday')
    expect(rows[0]).toHaveTextContent('We are late.')
    expect(within(rows[0]).getByRole('img', { name: '2 new messages' })).toBeVisible()
    expect(rows[0]).toHaveAttribute('href', '/friends/EMBER-AAAAB/chat')
    expect(rows[1]).toHaveTextContent('You: See you Tuesday')
    expect(within(rows[1]).queryByRole('img', { name: /new message/ })).toBeNull()
    expect(rows[2]).toHaveTextContent('No messages yet')
    // Nothing is read, or marked as read, until you pick someone.
    expect(api.messages).not.toHaveBeenCalled()
  })

  it('shows the open chat beside the list, with the table you share and what they shared', async () => {
    api.mythosList.mockResolvedValue([{ id: 'm-1', title: 'The Hollow Fair', entryCount: 1 }] as never)
    api.sagas.mockResolvedValue([{ id: 's-1', title: 'Closing Time', adventureCount: 2 }] as never)
    render(<FriendsView lists={lists({ friends: [robin, theo] })} onChange={vi.fn()} playerId={robin.playerId} />)
    const chat = screen.getByRole('region', { name: 'Robin Hart' })
    expect(within(chat).getByRole('link', { name: 'Go to the table' })).toHaveAttribute('href', '/games/g-1')
    expect(await within(chat).findByRole('link', { name: /The Hollow Fair/ })).toHaveAttribute('href', '/friends/EMBER-AAAAB/mythos/m-1')
    expect(within(chat).getByRole('link', { name: /Closing Time/ })).toHaveTextContent('2 adventures')
    expect(screen.getByRole('link', { name: /Robin Hart/, current: true })).toBeVisible()
    expect(await screen.findByLabelText('Message to Robin Hart')).toHaveFocus()
  })

  it('clears the count and moves the last message on as soon as the chat is read', async () => {
    api.messages.mockResolvedValue({ messages: [{ id: 'x', mine: false, text: 'Newest of all', createdAt: '2026-12-23T19:00:00.000Z' }], hasMore: false })
    render(<FriendsView lists={lists({ friends: [robin] })} onChange={vi.fn()} playerId={robin.playerId} />)
    const row = screen.getByRole('link', { name: /Robin Hart/, current: true })
    await waitFor(() => expect(row).toHaveTextContent('Newest of all'))
    expect(within(row).queryByRole('img', { name: /new message/ })).toBeNull()
  })

  it('keeps what you typed while you look at another chat', async () => {
    const props = { lists: lists({ friends: [robin, theo] }), onChange: vi.fn() }
    const { rerender } = render(<FriendsView {...props} playerId={robin.playerId} />)
    fireEvent.change(await screen.findByLabelText('Message to Robin Hart'), { target: { value: 'half a thou' } })
    rerender(<FriendsView {...props} playerId={theo.playerId} />)
    expect(await screen.findByLabelText('Message to Theo Marsh')).toHaveValue('')
    rerender(<FriendsView {...props} playerId={robin.playerId} />)
    expect(await screen.findByLabelText('Message to Robin Hart')).toHaveValue('half a thou')
  })

  it('shows one screen at a time on a phone', async () => {
    phone()
    const props = { lists: lists({ friends: [robin] }), onChange: vi.fn() }
    const { rerender } = render(<FriendsView {...props} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Friends' })).toBeVisible()
    rerender(<FriendsView {...props} playerId={robin.playerId} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Robin Hart' })).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Your friends' })).toBeNull()
    expect(screen.getByRole('link', { name: 'All friends' })).toHaveAttribute('href', '/friends')
    // The keyboard stays down until you tap the box.
    expect(await screen.findByLabelText('Message to Robin Hart')).not.toHaveFocus()
  })

  it('says so when the address names someone who is not a friend', () => {
    render(<FriendsView lists={lists()} onChange={vi.fn()} playerId="EMBER-AAAAB" />)
    expect(screen.getByRole('alert')).toHaveTextContent('EMBER-AAAAB is not one of your friends')
    expect(api.messages).not.toHaveBeenCalled()
  })
})
