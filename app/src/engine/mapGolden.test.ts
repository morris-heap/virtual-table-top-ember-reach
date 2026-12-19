// The generators keep their promise across refactors: the same kind, size and seed give the same map for ever
// (VTTER-74, VTTER-141). The hashes were recorded before the room plan moved into the GameSet. If one changes on
// purpose, say so in a decision, because every seed an author wrote down then gives another map.
import { describe, expect, it } from 'vitest'
import golden from './fixtures/generated-maps.json'
import { generateMap } from './mapGen.ts'

async function sha(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

describe('a seed an author wrote down', () => {
  it.each(Object.entries(golden.maps))('%s still gives the same map', async (key, hash) => {
    const [kind, size, w, h, seed] = key.split('|')
    const map = generateMap(kind, 'Golden', size, seed, Number(w), Number(h), 'emberreach')
    expect(await sha(JSON.stringify(map))).toBe(hash)
  })
})
