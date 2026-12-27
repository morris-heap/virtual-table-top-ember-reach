import { expect, it } from 'vitest'
import { appVersionOf, browserOf, gameOfPage, isReportKind, pageOf, REPORT_KINDS, screenOf, UNKNOWN, withoutPrivate } from './report.ts'

const ID = '11111111-1111-4111-8111-111111111111'

it('keeps a page address without anything after a ? or #', () => {
  expect(pageOf(`/games/${ID}?code=abc&state=x`)).toBe(`/games/${ID}`)
  expect(pageOf('/library/a-game/rulebook#combat')).toBe('/library/a-game/rulebook')
  expect(pageOf('/')).toBe('/')
})

it('takes no whole address, no email in one, and nothing that is not one', () => {
  for (const odd of ['https://example.com/a', '/ana@example.com', '/a b', '', undefined, 7, `/${'a'.repeat(301)}`]) expect(pageOf(odd)).toBe(UNKNOWN)
})

it('finds the Game a page belongs to, its settings included, and no other page', () => {
  expect(gameOfPage(`/games/${ID}`)).toBe(ID)
  expect(gameOfPage(`/games/${ID.toUpperCase()}/settings`)).toBe(ID)
  for (const page of ['/games', '/', `/maps/${ID}`, `/games/${ID}0`]) expect(gameOfPage(page)).toBeNull()
})

it('takes out an email address and a sign-in token, and leaves the rest', () => {
  expect(withoutPrivate('Mail ana.b+x@example.co.uk, or (ben@example.com).')).toBe('Mail [email removed], or ([email removed]).')
  expect(withoutPrivate('it said eyJhbGciOi.eyJzdWIiOi.c2ln_-x then stopped')).toBe('it said [token removed] then stopped')
  const plain = 'I rolled a 7 @ the door. Nothing happened.\nThen it did.'
  expect(withoutPrivate(plain)).toBe(plain)
})

it('says unknown for a part it cannot read', () => {
  expect([appVersionOf('d384579'), appVersionOf('<b>'), appVersionOf(null)]).toEqual(['d384579', UNKNOWN, UNKNOWN])
  expect([screenOf('390 × 844'), screenOf('wide')]).toEqual(['390 × 844', UNKNOWN])
  expect([browserOf('Mozilla/5.0 (X)'), browserOf('x'.repeat(900)).length, browserOf(' ')]).toEqual(['Mozilla/5.0 (X)', 300, UNKNOWN])
})

it('has three kinds, and knows no other', () => {
  expect(REPORT_KINDS.map(k => k.id)).toEqual(['bug', 'confusing', 'idea'])
  expect(isReportKind('idea')).toBe(true)
  expect(isReportKind('toString')).toBe(false)
})
