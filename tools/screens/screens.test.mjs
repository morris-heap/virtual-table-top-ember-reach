import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { outlineDiff, pixelDiff, reportText } from './compare.mjs'
import { screens } from './screens.mjs'
import { PNG } from 'pngjs'

const ids = {
  playerIds: { gm: 'GM', player: 'PLAYER' }, characters: { player: ['c'], gm: [] }, slices: ['one'],
  sets: [{ id: 'one', map: 'm', adventure: 'a', builtIn: 'b', saga: 's', mythos: 'w', game: 'g', play: 'p' }],
}

test('every screen of the app is pictured', () => {
  const router = readFileSync(new URL('../../app/src/router.ts', import.meta.url), 'utf8')
  const type = router.slice(router.indexOf('export type Route'), router.indexOf('const UUID'))
  const routes = [...type.matchAll(/name: '(\w+)'/g)].map(m => m[1]).filter(n => n !== 'notFound')
  assert.ok(routes.length > 10)
  const pictured = new Set(screens(ids).map(s => s.route))
  assert.deepEqual(routes.filter(r => !pictured.has(r)), [], 'add these to tools/screens/screens.mjs')
})

test('each picture has its own name', () => {
  const names = screens(ids).flatMap(s => s.who.map(w => `${w}/${s.name}`))
  assert.equal(new Set(names).size, names.length)
})

test('a screen whose data could not be made is left out', () => {
  const some = screens({ ...ids, sets: [{ id: 'one', map: 'm' }] }).map(s => s.name)
  assert.ok(some.includes('map-one'))
  assert.ok(!some.includes('saga-one'))
})

test('the outline shows what went and what came, and ignores what only moved', () => {
  const before = '- heading "Friends"\n- button "Remove"\n- button "Chat"\n- button "Chat"\n'
  const after = '- button "Chat"\n- heading "Friends"\n- button "Invite"\n'
  assert.deepEqual(outlineDiff(before, after), { removed: ['button "Remove"', 'button "Chat"'], added: ['button "Invite"'] })
})

test('pictures of different heights are compared, and the changed rows found', () => {
  const picture = height => { const p = new PNG({ width: 10, height }); p.data.fill(255); return p }
  assert.equal(pixelDiff(picture(10), picture(10)).pixels, 0)
  const changed = picture(10)
  changed.data.set([0, 0, 0, 255], (4 * 10 + 3) * 4)
  assert.deepEqual((({ pixels, top, bottom }) => ({ pixels, top, bottom }))(pixelDiff(picture(10), changed)), { pixels: 1, top: 4, bottom: 4 })
  const taller = pixelDiff(picture(10), picture(14))
  assert.equal(taller.top, 10)
  assert.equal(taller.bottom, 13)
})

test('the report puts broken and missing screens first', () => {
  const text = reportText({
    rows: [{ id: 'gm/b', path: '/b', kind: 'new' }, { id: 'gm/a', path: '/a', kind: 'gone' }, { id: 'gm/c', path: '/c', kind: 'failed', why: 'x', before: 'worked' }],
    total: 3, base: 'main', problems: { before: [], after: [] },
  })
  assert.ok(text.indexOf('FAILED') < text.indexOf('GONE') && text.indexOf('GONE') < text.indexOf('NEW'))
})
