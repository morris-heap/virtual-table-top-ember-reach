// Who signs in for the pictures, and when. All made up: nobody here has a real account.
export const CLOCK = Date.parse('2026-01-15T18:00:00Z')

export const PEOPLE = {
  gm: { sub: 'screens-gm', name: 'Morgan Vale' },
  player: { sub: 'screens-player', name: 'Robin Hart' },
  /** Only there to have a friend request waiting. */
  guest: { sub: 'screens-guest', name: 'Sam Ortega' },
}

/** An unsigned token. Only the stand-in for sign-in (auth-stand-in.mjs) accepts it. */
export function tokenFor(person) {
  const part = o => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${part({ alg: 'none' })}.${part({ sub: person.sub, name: person.name, exp: 4102444800 })}.screens`
}
