// Compares two sets of pictures and says, screen by screen, what changed.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

const MARGIN = 40
const GAP = 16
/** The browser can round the edge of a letter differently from one run to the next. Fewer pixels than this is that. */
const NOISE = 5
/** How far apart, out of 255, two shades can be and still count as one. */
const SHADE = 2

/** The lines of an outline that went and came. Order is ignored, so a thing that only moved is in neither. */
export function outlineDiff(before, after) {
  const lines = text => text.split('\n').map(l => l.trim().replace(/^- /, '').replace(/:$/, '')).filter(l => l && !l.startsWith('/url'))
  const left = new Map()
  for (const l of lines(before)) left.set(l, (left.get(l) ?? 0) + 1)
  const added = []
  for (const l of lines(after)) {
    const n = left.get(l) ?? 0
    if (n) left.set(l, n - 1)
    else added.push(l)
  }
  return { removed: [...left].flatMap(([l, n]) => Array(n).fill(l)), added }
}

/** The picture on a canvas of this size, so two of different heights can be compared. */
function onCanvas(png, width, height) {
  if (png.width === width && png.height === height) return png
  const out = new PNG({ width, height })
  PNG.bitblt(png, out, 0, 0, png.width, png.height, 0, 0)
  return out
}

/** Whether two pictures of one page are the same to the eye. Chromium can shade a rounded corner behind a dialog a step
 * lighter or darker each time, on a page where nothing moves. Anything that moves or fades differs by more. */
export function sameToTheEye(before, after) {
  if (before.equals(after)) return true
  const a = PNG.sync.read(before)
  const b = PNG.sync.read(after)
  return a.width === b.width && a.height === b.height && a.data.every((v, i) => Math.abs(v - b.data[i]) <= SHADE)
}

/** How many pixels differ, and between which rows. */
export function pixelDiff(before, after) {
  const width = Math.max(before.width, after.width)
  const height = Math.max(before.height, after.height)
  const a = onCanvas(before, width, height)
  const b = onCanvas(after, width, height)
  const mask = new PNG({ width, height })
  const pixels = pixelmatch(a.data, b.data, mask.data, width, height, { threshold: 0.1, diffMask: true })
  let top = height, bottom = -1
  for (let y = 0; pixels && y < height; y++) {
    for (let x = 0; x < width; x++) if (mask.data[(y * width + x) * 4 + 3]) { top = Math.min(top, y); bottom = y; break }
  }
  return { pixels, a, b, top, bottom }
}

/** Before on the left and after on the right, cut to the rows that changed. */
function sideBySide({ a, b, top, bottom }) {
  const from = Math.max(0, top - MARGIN)
  const height = Math.min(a.height, bottom + MARGIN) - from
  const out = new PNG({ width: a.width * 2 + GAP, height, fill: true })
  out.data.fill(255)
  PNG.bitblt(a, out, 0, from, a.width, height, 0, 0)
  PNG.bitblt(b, out, 0, from, b.width, height, a.width + GAP, 0)
  return PNG.sync.write(out)
}

/** One row for each screen that isn't the same: `changed`, `new`, `gone` or `failed`. A new one is shown next to how far the
 * old version got, when that was pictured. */
export async function compareAll({ before, after, beforeDir, afterDir, outDir }) {
  const was = new Map(before.map(r => [r.id, r]))
  const rows = []
  for (const now of after) {
    const old = was.get(now.id)
    was.delete(now.id)
    if (now.failed) { rows.push({ id: now.id, path: now.path, kind: 'failed', why: now.failed, before: old?.failed ? 'failed too' : 'worked' }); continue }
    const errors = now.errors.filter(e => !old?.errors.includes(e))
    if (!old || (old.failed && !old.pictured)) { rows.push({ id: now.id, path: now.path, kind: 'new', errors }); continue }
    const read = (dir, ext) => readFile(join(dir, `${now.id}.${ext}`))
    const [pngA, pngB, textA, textB] = await Promise.all([read(beforeDir, 'png'), read(afterDir, 'png'), read(beforeDir, 'txt'), read(afterDir, 'txt')])
    const words = outlineDiff(String(textA), String(textB))
    const diff = pngA.equals(pngB) ? { pixels: 0 } : pixelDiff(PNG.sync.read(pngA), PNG.sync.read(pngB))
    if (diff.pixels < NOISE) diff.pixels = 0
    if (!old.failed && !diff.pixels && !words.removed.length && !words.added.length && !errors.length) continue
    const row = { id: now.id, path: now.path, kind: old.failed ? 'new' : 'changed', pixels: diff.pixels, ...words, errors }
    if (diff.pixels) {
      row.picture = join(outDir, `${now.id}.png`)
      await mkdir(dirname(row.picture), { recursive: true })
      await writeFile(row.picture, sideBySide(diff))
    }
    rows.push(row)
  }
  for (const old of was.values()) if (!old.failed) rows.push({ id: old.id, path: old.path, kind: 'gone' })
  return rows
}

/** The report Claude reads: short, with what went first. */
export function reportText({ rows, total, base, problems }) {
  const list = (title, lines, mark) => (lines.length ? [`  ${title}:`, ...lines.map(l => `    ${mark} ${l}`)] : [])
  const out = [`Screens: ${total} pictured, ${rows.length} not the same as ${base}.`]
  for (const p of problems.before) out.push(`${base} couldn't make some of its data: ${p}`)
  for (const p of problems.after) out.push(`THIS BRANCH couldn't make some of its data: ${p}`)
  const order = ['failed', 'gone', 'changed', 'new']
  for (const r of [...rows].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    out.push('', `${r.kind.toUpperCase()}  ${r.id}  (${r.path})`)
    if (r.why) out.push(`  ${r.why} (${r.before} before)`)
    if (r.errors?.length) out.push(...list('New page errors', r.errors, '!'))
    if (r.removed) out.push(...list('Removed', r.removed, '-'), ...list('Added', r.added, '+'))
    if (r.kind === 'changed' && !r.removed.length && !r.added.length && r.pixels) out.push('  Same words and controls. Only the look or the order changed.')
    if (r.picture) out.push(`  Before and after: ${r.picture}`)
  }
  return out.join('\n')
}

