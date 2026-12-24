// The screen check: pictures every screen of this branch and of the version it started from, and says what changed.
//   node check.mjs                compare this branch, uncommitted changes included, with where it left origin/main
//   node check.mjs --save         put the accepted pictures in docs/screens (no retake)
// Each version runs whole on this machine with made-up data (stack.mjs). It never touches the live site.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
// The packages are loaded where they are used, so a branch with nothing to see needs none installed.
import { canReachScreen, rawImports } from './screens.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '../..')
const OUT = join(HERE, 'out')
const SAVED = join(ROOT, 'docs/screens')
/** What can change a screen. */
const SOURCES = ['app', 'api', 'data', 'tools/importer/src']
const COLORS = 128

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 12)
const files = (dir, ext) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith(ext)) : [])

/** Files elsewhere that the app shows as they are: a text a page imports with `?raw`, and the files a Library book is built from (VTTER-315). */
function shownFiles() {
  const from = readdirSync(join(ROOT, 'app/src'), { recursive: true }).map(f => f.replaceAll('\\', '/'))
    .filter(f => /\.tsx?$/.test(f) && canReachScreen(f))
  const books = Object.values(readJson(join(ROOT, 'data/gamesets/shipped.json')).gameSets).flatMap(g => [g.rulebook, ...(g.books?.books ?? [])].flatMap(b => b?.files ?? []))
    .map(({ file }) => (file.includes('/') ? file : `rules/${file}`))
  return [...books, ...from.flatMap(f => rawImports(`app/src/${f}`, readFileSync(join(ROOT, 'app/src', f), 'utf8')))]
}

/** Changes when this tool or the packages do, so old pictures are never compared with ones taken another way. */
const toolKey = () => hash(readdirSync(HERE).filter(f => /\.(mjs|json)$/.test(f)).sort().map(f => readFileSync(join(HERE, f), 'utf8')).join('\0'))

/** Changes when any code or data a screen comes from does. Committing it changes nothing. */
function codeKey() {
  const paths = git('ls-files', '--cached', '--others', '--exclude-standard', '--', ...SOURCES, ...shownFiles()).split('\n').filter(f => f && existsSync(join(ROOT, f)))
  return hash([...new Set(paths)].sort().map(f => f + hash(readFileSync(join(ROOT, f)))).join('\0'))
}

/** What this branch changed that could show on a screen, committed or not. */
function canShow(sha) {
  const shown = shownFiles()
  const where = ['--', ...SOURCES, ...shown]
  const names = [git('diff', '--name-only', sha, ...where), git('ls-files', '--others', '--exclude-standard', ...where)]
  return names.join('\n').split('\n').filter(f => f && (shown.includes(f) || canReachScreen(f)))
}

function needPackages(root) {
  for (const p of ['app', 'api']) if (!existsSync(join(root, p, 'node_modules'))) throw new Error(`Run \`npm ci\` in ${p}/ first.`)
}

/** The base version's files, with this checkout's packages where they are the same ones. */
function checkOut(sha, root) {
  mkdirSync(root, { recursive: true })
  const tar = `${root}.tar`
  git('archive', '--format=tar', '-o', tar, sha, ...SOURCES, 'rules', 'docs/lore')
  execFileSync('tar', ['-xf', tar, '-C', root])
  rmSync(tar)
  for (const p of ['app', 'api']) {
    const lock = join(p, 'package-lock.json')
    if (readFileSync(join(root, lock), 'utf8') === readFileSync(join(ROOT, lock), 'utf8')) symlinkSync(join(ROOT, p, 'node_modules'), join(root, p, 'node_modules'), 'junction')
    else execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: join(root, p), stdio: 'ignore', shell: process.platform === 'win32' })
  }
}

async function picture(root, work) {
  const dir = join(work, 'pictures')
  rmSync(dir, { recursive: true, force: true })
  const [{ capture }, { startStack }] = await Promise.all([import('./capture.mjs'), import('./stack.mjs')])
  const stack = await startStack(root, work)
  try {
    return { records: await capture({ root, stack, dir }), problems: stack.ids.problems }
  } finally {
    await stack.stop()
  }
}

/** Pictures of the version this branch started from. Kept until the branch moves to a newer one. */
async function before(sha) {
  const work = join(OUT, 'before')
  const key = `${sha}-${toolKey()}`
  const index = join(work, 'index.json')
  if (existsSync(index) && readJson(index).key === key) return readJson(index)
  rmSync(work, { recursive: true, force: true })
  const root = join(work, 'code')
  checkOut(sha, root)
  const taken = { key, ...await picture(root, work) }
  rmSync(root, { recursive: true, force: true })
  writeFileSync(index, JSON.stringify(taken))
  return taken
}

async function check() {
  const sha = git('merge-base', 'origin/main', 'HEAD').trim()
  if (!canShow(sha).length) {
    console.log('Nothing to check: this branch changes nothing that can show on a screen.')
    return 0
  }
  needPackages(ROOT)
  const work = join(OUT, 'after')
  const code = codeKey()
  const [old, now] = await Promise.all([before(sha), picture(ROOT, work)])
  const changed = join(OUT, 'changed')
  rmSync(changed, { recursive: true, force: true })
  const { compareAll, reportText } = await import('./compare.mjs')
  const rows = await compareAll({
    before: old.records, after: now.records,
    beforeDir: join(OUT, 'before/pictures'), afterDir: join(work, 'pictures'), outDir: changed,
  })
  const text = reportText({ rows, total: now.records.length, base: `main (${sha.slice(0, 7)})`, problems: { before: old.problems, after: now.problems } })
  writeFileSync(join(OUT, 'report.txt'), `${text}\n`)
  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ code, tool: toolKey(), rows, ids: now.records.filter(r => !r.failed).map(r => r.id) }))
  console.log(text)
  return rows.some(r => r.kind === 'failed') || now.problems.length ? 1 : 0
}

/** Copies the accepted pictures into docs/screens: those that changed, are new or were never saved. Takes out the ones that are gone. */
async function save() {
  const path = join(OUT, 'report.json')
  const report = existsSync(path) ? readJson(path) : null
  if (!report || report.code !== codeKey() || report.tool !== toolKey()) {
    throw new Error('The code has changed since the last full check, or there was none. Run `node check.mjs` first.')
  }
  const { default: UPNG } = await import('upng-js')
  const from = join(OUT, 'after/pictures')
  const differs = new Set(report.rows.map(r => r.id))
  let written = 0
  for (const id of report.ids) {
    const to = join(SAVED, `${id}.png`)
    if (!differs.has(id) && existsSync(to)) continue
    mkdirSync(dirname(to), { recursive: true })
    const png = UPNG.decode(readFileSync(join(from, `${id}.png`)))
    writeFileSync(to, Buffer.from(UPNG.encode(UPNG.toRGBA8(png), png.width, png.height, COLORS)))
    cpSync(join(from, `${id}.txt`), join(SAVED, `${id}.txt`))
    written++
  }
  const failed = new Set(report.rows.filter(r => r.kind === 'failed').map(r => r.id))
  const gone = files(SAVED, '.png').map(f => f.slice(0, -4)).filter(id => !report.ids.includes(id) && !failed.has(id))
  for (const id of gone) for (const ext of ['png', 'txt']) rmSync(join(SAVED, `${id}.${ext}`), { force: true })
  console.log(`docs/screens: ${written} pictures saved, ${gone.length} removed.`)
  return 0
}

try {
  process.exit(process.argv.includes('--save') ? await save() : await check())
} catch (err) {
  console.error(err.message)
  process.exit(2)
}
