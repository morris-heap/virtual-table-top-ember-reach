import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { compareAll, outlineDiff, pixelDiff, reportText, sameToTheEye } from './compare.mjs'
import { canReachScreen, rawImports, screens } from './screens.mjs'
import { PNG } from 'pngjs'

const ids = {
  playerIds: { gm: 'GM', player: 'PLAYER' }, characters: { player: ['c'], gm: [] }, slices: ['one'], books: [{ key: 'one/a', name: 'a-one', to: 'c', warning: true }],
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

test('a page counts as still when only a shade is off, and not while anything moves or fades', () => {
  const picture = (shade, height = 10) => {
    const p = new PNG({ width: 10, height })
    p.data.fill(255)
    p.data.set([shade, shade, shade, 255], 0)
    return PNG.sync.write(p)
  }
  assert.ok(sameToTheEye(picture(100), picture(100)))
  assert.ok(sameToTheEye(picture(100), picture(101)))
  assert.ok(!sameToTheEye(picture(100), picture(110)))
  assert.ok(!sameToTheEye(picture(100), picture(100, 11)))
})

test('the report puts broken and missing screens first', () => {
  const text = reportText({
    rows: [{ id: 'gm/b', path: '/b', kind: 'new' }, { id: 'gm/a', path: '/a', kind: 'gone' }, { id: 'gm/c', path: '/c', kind: 'failed', why: 'x', before: 'worked' }],
    total: 3, base: 'main', problems: { before: [], after: [] },
  })
  assert.ok(text.indexOf('FAILED') < text.indexOf('GONE') && text.indexOf('GONE') < text.indexOf('NEW'))
})

test('tests, scripts and notes are not worth a picture, and anything else is', () => {
  const files = ['app/src/Home.test.tsx', 'app/e2e/a.spec.ts', 'app/CLAUDE.md', 'app/scripts/x.mjs', 'api/test/helper.ts',
    'app/src/Home.tsx', 'app/src/index.css', 'api/src/saga-store.ts', 'data/core.json']
  assert.deepEqual(files.filter(canReachScreen), files.slice(5))
})

test('a text file that a page shows counts as a source of its screen', () => {
  assert.deepEqual(rawImports('app/src/a/page.ts', "import t from '../../../rules/a-game.md?raw'\nimport x from './x.ts'"), ['rules/a-game.md'])
})

test('a feature the old version lacks is shown next to how the old version looked', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'screens-'))
  try {
    for (const [side, shade, words] of [['old', 255, '- button "Edit"'], ['now', 0, '- button "Edit"\n- dialog "Share"']]) {
      const png = new PNG({ width: 4, height: 4 })
      png.data.fill(shade)
      for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255
      mkdirSync(join(dir, side, 'gm'), { recursive: true })
      writeFileSync(join(dir, side, 'gm/share.png'), PNG.sync.write(png))
      writeFileSync(join(dir, side, 'gm/share.txt'), words)
    }
    const share = { id: 'gm/share', path: '/', errors: [] }
    const [row] = await compareAll({
      before: [{ ...share, failed: 'there is no "Share" to press', pictured: true }], after: [share],
      beforeDir: join(dir, 'old'), afterDir: join(dir, 'now'), outDir: join(dir, 'out'),
    })
    assert.equal(row.kind, 'new')
    assert.deepEqual(row.added, ['dialog "Share"'])
    assert.equal(PNG.sync.read(readFileSync(row.picture)).width, 4 * 2 + 16)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
