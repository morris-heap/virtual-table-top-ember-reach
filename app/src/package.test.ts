// The package file (VTTER-323) is written once, in the importer, for the browser too. This holds it to the app's own
// types, which are the browser's, and shows it needs nothing that only Node has.
import { expect, it } from 'vitest'
import { jsonFile, readPackage, writePackage } from '../../tools/importer/src/package/package.ts'

it('writes and reads a package in the app', async () => {
  const saga = jsonFile({ gameSet: 'tidewrack', title: 'Low water', adventures: [{ source: 'builtin', id: 'the-lamp' }] })
  const file = await writePackage({ kind: 'story', name: 'Low water', gameSet: { id: 'tidewrack', version: '1.0.0' }, files: new Map([['content/sagas/low.json', saga]]) })
  const read = await readPackage(file)
  expect(read.ok && read.package.files.get('content/sagas/low.json')).toEqual(saga)
})

it('imports nothing from Node and no library', () => {
  const files = import.meta.glob<string>('../../tools/importer/src/package/*.ts', { query: '?raw', import: 'default', eager: true })
  expect(Object.keys(files).length).toBeGreaterThan(0)
  for (const [name, text] of Object.entries(files)) {
    const from = [...text.matchAll(/^(?:import|export) .*from '([^']+)'/gm)].map(m => m[1])
    expect(from.filter(f => !f.startsWith('.')), name).toEqual([])
  }
})
