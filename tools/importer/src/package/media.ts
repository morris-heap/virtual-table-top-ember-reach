/**
 * The media files a package may hold (docs/package-format.md). Which of these types a kind of package accepts, and how
 * big one may be, are product settings (data/app.json). What each type looks like is here.
 */
import type { Bytes } from './zip.ts'

const startsWith = (bytes: Bytes, text: string, at = 0) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0))

interface MediaType {
  extensions: string[]
  /** What is wrong with a file of this type, or null. */
  problem(bytes: Bytes): string | null
}

const looksLike = (is: (bytes: Bytes) => boolean) => (bytes: Bytes) => (is(bytes) ? null : "isn't the type of file its name says")

export const MEDIA_TYPES: Record<string, MediaType> = {
  'image/webp': { extensions: ['webp'], problem: looksLike(b => startsWith(b, 'RIFF') && startsWith(b, 'WEBP', 8)) },
  'image/jpeg': { extensions: ['jpg', 'jpeg'], problem: looksLike(b => startsWith(b, '\xff\xd8\xff')) },
  'image/png': { extensions: ['png'], problem: looksLike(b => startsWith(b, '\x89PNG\r\n\x1a\n')) },
  'image/svg+xml': { extensions: ['svg'], problem: svgProblem },
}

/** The type a file's name says it is, or undefined. */
export function typeOfPath(path: string): string | undefined {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  return extension === 'json' ? 'application/json' : Object.keys(MEDIA_TYPES).find(t => MEDIA_TYPES[t].extensions.includes(extension))
}

/** What an SVG may be made of: shapes, colours and text. No script, link, animation, or HTML inside it. */
const SVG_ELEMENTS = new Set(['svg', 'g', 'defs', 'title', 'desc', 'style', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline',
  'polygon', 'text', 'tspan', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'symbol', 'use'])
const SVG_ATTRIBUTES = new Set(['xmlns', 'version', 'viewBox', 'preserveAspectRatio', 'id', 'class', 'style', 'width', 'height', 'x', 'y', 'dx',
  'dy', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'd', 'points', 'pathLength', 'transform', 'offset', 'href',
  'gradientUnits', 'gradientTransform', 'spreadMethod', 'clipPathUnits', 'maskUnits', 'maskContentUnits', 'patternUnits',
  'patternContentUnits', 'patternTransform', 'fill', 'stroke', 'color', 'opacity', 'display', 'visibility', 'mask', 'role',
  'text-anchor', 'dominant-baseline', 'letter-spacing', 'paint-order', 'vector-effect'])
const SVG_ATTRIBUTE_FAMILIES = /^(fill|stroke|stop|clip|font|aria)-[a-z-]+$/
/** One tag with its attributes in quotes. */
const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*\/?>/g
const ATTRIBUTE = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

/** The text without its comments, or null for one that never ends or that a browser might end elsewhere. */
function withoutComments(text: string): string | null {
  const [first, ...rest] = text.split('<!--')
  const kept = [first]
  for (const part of rest) {
    const end = part.indexOf('--')
    if (end < 0 || part[end + 2] !== '>') return null
    kept.push(part.slice(end + 3))
  }
  return kept.join('')
}

/** Styles can load things from elsewhere. An escape could hide that, so none is allowed. */
const unsafeStyle = (css: string) => /[\\&]|@import|@font-face|image-set|src\s*\(/i.test(css) || /url\(\s*(?!["']?#)/i.test(css)

/**
 * Why an SVG isn't accepted, or null. An SVG can hold a script, so one passes only when everything in it is on the lists
 * above. A list of what to refuse would always miss something.
 */
function svgProblem(bytes: Bytes): string | null {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return "isn't readable text"
  }
  const unread = "isn't an SVG file the app can read safely"
  const plain = withoutComments(text.replace(/^\s*<\?xml [^<>?]*\?>/, ''))
  if (plain === null) return unread
  let found: string | null = null
  let root = ''
  const rest = plain.replace(TAG, (_, closing: string, element: string, attributes: string) => {
    root ||= element
    if (!SVG_ELEMENTS.has(element)) found ??= `has a <${element}> in it, which an SVG file here may not`
    for (const [, name, double, single] of closing ? [] : attributes.matchAll(ATTRIBUTE)) {
      const value = double ?? single
      if (!SVG_ATTRIBUTES.has(name) && !SVG_ATTRIBUTE_FAMILIES.test(name)) found ??= `has "${name}" on a <${element}>, which an SVG file here may not`
      else if (name === 'xmlns' ? value !== 'http://www.w3.org/2000/svg' : name === 'href' ? !value.startsWith('#') : unsafeStyle(value)) found ??= `has a "${name}" that loads something from outside the file`
    }
    return ''
  })
  if (found) return found
  // What is left is the text between tags, styles included. A "<" there is markup this didn't understand.
  if (root !== 'svg' || rest.includes('<')) return unread
  return /<style[\s>]/.test(plain) && unsafeStyle(rest) ? 'has a style that loads something from outside the file' : null
}
