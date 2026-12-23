// Draws The Pocketwarden's pictures (VTTER-226). Every shape is written here by hand: no photo, font, brush or other
// artwork goes in. See README.md for the licence, and how to run it.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const publicDir = join(dirname(fileURLToPath(import.meta.url)), '../../../app/public')

// A seeded random number generator, so a picture comes out the same each time.
function seeded(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- Cut-paper helpers -------------------------------------------------------------------------------------------

/** One sheet of cut paper: a shape with a rough edge and a soft shadow on what is under it. */
const cut = (d, fill, more = '') => `<path d="${d}" fill="${fill}" filter="url(#cut)" ${more}/>`
const flat = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
const line = (d, stroke, width, more = '') =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
const dot = (x, y, rx, fill, ry = rx, more = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${more}/>`
const group = (transform, body, more = '') => `<g transform="${transform}" ${more}>${body}</g>`
const glow = (x, y, r, colour, opacity = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}" opacity="${opacity}" filter="url(#glow)"/>`

/** A lumpy closed outline round a point: rocks, snow, foam, hailstones. */
function lump(x, y, rx, ry, seed, points = 11, rough = 0.22) {
  const random = seeded(seed)
  const p = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2
    const r = 1 - rough / 2 + random() * rough
    return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r]
  })
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2].map((n) => n.toFixed(1)).join(' ')
  return `M${mid(p[points - 1], p[0])}` + p.map((q, i) => `Q${q.map((n) => n.toFixed(1)).join(' ')} ${mid(q, p[(i + 1) % points])}`).join('') + 'Z'
}

function flakes(width, height, count, seed, size = 2.2) {
  const random = seeded(seed)
  return Array.from({ length: count }, () =>
    dot((random() * width).toFixed(1), (random() * height).toFixed(1), (size * (0.4 + random())).toFixed(1), '#eef6f8', undefined,
      `opacity="${(0.3 + random() * 0.6).toFixed(2)}"`)).join('')
}

function page(width, height, scale, body, warm = '#ffd9a0') {
  return `<!doctype html><style>*{margin:0}body{background:#000}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}">
<defs>
  <filter id="cut" x="-20%" y="-20%" width="140%" height="140%">
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="3.5" result="edge"/>
    <feDropShadow in="edge" dx="1.5" dy="4" stdDeviation="4" flood-color="#0a0d18" flood-opacity="0.5"/>
  </filter>
  <filter id="glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="16"/></filter>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="mist" x="-20%" y="-20%" width="140%" height="140%">
    <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="3" seed="9" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="26" result="d"/><feGaussianBlur in="d" stdDeviation="1.6"/>
  </filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="2"/>
    <feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0.9 0.9 0 0 -0.72"/>
  </filter>
  <radialGradient id="vignette" cx="50%" cy="44%" r="72%"><stop offset="0.55" stop-color="#080a14" stop-opacity="0"/><stop offset="1" stop-color="#080a14" stop-opacity="0.62"/></radialGradient>
  <linearGradient id="light" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${warm}" stop-opacity="0.32"/><stop offset="0.5" stop-color="${warm}" stop-opacity="0"/><stop offset="1" stop-color="#1a2444" stop-opacity="0.38"/></linearGradient>
</defs>
${body}
<rect width="${width}" height="${height}" fill="url(#light)" style="mix-blend-mode:soft-light"/>
<rect width="${width}" height="${height}" filter="url(#grain)" opacity="0.5" style="mix-blend-mode:overlay"/>
<rect width="${width}" height="${height}" fill="url(#vignette)"/>
</svg>`
}

/** A portrait's backdrop: three torn rings of one colour, lighter toward the middle. */
const backdrop = (dark, mid, pale, seed = 1) =>
  `<rect width="400" height="400" fill="${dark}"/>` +
  cut(lump(200, 185, 195, 190, seed, 13, 0.16), mid) + cut(lump(200, 175, 148, 145, seed + 5, 12, 0.16), pale)

const eye = (x, y, r = 7, look = 0, colour = '#2b2320') =>
  dot(x, y, r * 1.35, '#f7efe0', r) + dot(x + look, y + 0.5, r * 0.72, colour) + dot(x + look - 2, y - 2, r * 0.22, '#fff')

const face = (skin, shade, cx = 200, cy = 165, rx = 58, ry = 72) =>
  cut(`M${cx - rx} ${cy - 10}C${cx - rx} ${cy - ry * 1.1} ${cx + rx} ${cy - ry * 1.1} ${cx + rx} ${cy - 10}C${cx + rx} ${cy + ry * 0.6} ${cx + rx * 0.5} ${cy + ry} ${cx} ${cy + ry}C${cx - rx * 0.5} ${cy + ry} ${cx - rx} ${cy + ry * 0.6} ${cx - rx} ${cy - 10}Z`, skin) +
  flat(`M${cx + rx * 0.45} ${cy - ry * 0.75}C${cx + rx * 1.05} ${cy - ry * 0.5} ${cx + rx} ${cy + ry * 0.5} ${cx + rx * 0.25} ${cy + ry * 0.97}C${cx + rx * 0.6} ${cy + ry * 0.3} ${cx + rx * 0.62} ${cy - ry * 0.2} ${cx + rx * 0.45} ${cy - ry * 0.75}Z`, shade, 'opacity="0.55"')

// ---- The people and creatures ------------------------------------------------------------------------------------

const goose = group('translate(292 262)',
  cut('M-14 62C-18 20 -22 -6 -6 -22C6 -34 26 -28 26 -10C26 4 14 6 12 16C10 32 16 44 20 62Z', '#f3efe4') +
  cut('M22 -18L52 -8L24 0Z', '#e08a35') + line('M26 -9L46 -7', '#9c5519', 2) + dot(10, -14, 4, '#1d1a1a') + dot(9, -15.5, 1.2, '#fff') +
  line('M0 -24L16 -20', '#4b4038', 3.4))

const spoons = group('translate(108 268) rotate(-14)',
  cut('M-4 60L-3 2C-14 -4 -14 -30 0 -31C14 -30 14 -4 4 2L5 60Z', '#c3ccd0') + dot(0, -16, 6, '#94a2aa', 9)) +
  group('translate(132 276) rotate(8)', cut('M-4 60L-3 2C-13 -4 -13 -28 0 -29C13 -28 13 -4 4 2L5 60Z', '#aeb9be') + dot(0, -14, 5.5, '#8695a0', 8))

/** Hollis, or the fog that wears his shape: the same drawing, with nothing in its pockets and no light. */
function warden(c, mimic) {
  const coat = 'M26 410C30 320 70 268 140 246L200 268L260 246C330 268 370 320 374 410Z'
  return cut(coat, c.coat) +
    flat('M200 268L260 246C330 268 370 320 374 410L292 410C286 340 262 296 200 268Z', c.coatDark, 'opacity="0.7"') +
    cut('M140 246L118 214C150 224 170 232 200 268L186 330L128 268Z', c.lapel) + cut('M260 246L282 214C250 224 230 232 200 268L214 330L272 268Z', c.lapelDark) +
    line('M200 300V410', c.seam, 3) + [322, 356, 390].map((y) => dot(188, y, 6, c.button) + dot(186, y - 2, 2, '#fff', 2, 'opacity="0.4"')).join('') +
    (mimic ? '' : spoons + goose) +
    // The pockets, patched on in rows.
    [[82, 318, 78, 62], [262, 318, 80, 62]].map(([x, y, w, h], i) =>
      cut(`M${x} ${y}h${w}v${h}q-${w / 2} 14 -${w} 0Z`, i ? c.coatDark : c.pocket) + cut(`M${x - 4} ${y - 4}h${w + 8}v16h-${w + 8}Z`, c.flap) +
      line(`M${x + 6} ${y + 20}v${h - 26}M${x + w - 6} ${y + 20}v${h - 26}`, c.seam, 2, 'stroke-dasharray="5 6"')).join('') +
    (mimic ? '' : glow(122, 356, 24, '#ffb648', 0.95) + flat(lump(122, 354, 13, 17, 5), '#ffe3a1', 'opacity="0.85" filter="url(#soft)"')) +
    // Hair behind, face, hair in front.
    cut('M118 176C92 116 132 62 196 60C268 58 308 112 284 178C300 200 282 224 268 216L132 216C112 220 104 198 118 176Z', c.hairDark) +
    dot(140, 170, 15, c.shade, 21) + dot(260, 170, 15, c.shade, 21) + face(c.skin, c.shade, 200, 158, 58, 78) +
    cut('M140 118C132 82 162 58 200 60C182 74 160 86 154 116Z', c.hair) + cut('M260 118C270 84 238 56 206 62C228 74 242 90 248 118Z', c.hair) +
    line('M160 112Q200 102 238 112M168 98Q200 90 230 98', c.shade, 3, 'opacity="0.8"') +
    // Eyes that look past you, under heavy brows.
    (mimic
      ? dot(176, 152, 11, '#26313c', 8) + dot(224, 152, 11, '#26313c', 8) + dot(176, 152, 3, '#dfeef0') + dot(224, 152, 3, '#dfeef0')
      : eye(176, 152, 8, 3, '#4c6a78') + eye(224, 152, 8, 3, '#4c6a78')) +
    line('M164 165Q176 171 187 165M213 165Q224 171 236 165', c.shade, 3) +
    cut('M152 140Q172 122 194 138L190 144Q172 134 155 148Z', c.hair) + cut('M248 140Q228 122 206 138L210 144Q228 134 245 148Z', c.hair) +
    cut('M192 150Q182 184 186 190Q200 200 214 190Q218 182 208 150Z', c.nose) +
    // A long beard, combed by nobody.
    cut('M138 178C146 206 168 204 184 200Q200 192 216 200C232 204 254 206 262 178C280 232 262 288 236 306C228 330 208 346 200 352C190 342 170 330 164 304C136 288 122 230 138 178Z', c.hair) +
    line('M160 222Q168 262 186 304M200 226V330M240 222Q232 262 214 304M178 222Q184 254 194 276', c.hairDark, 3) +
    cut('M150 200Q178 186 200 200Q222 186 250 200Q226 220 200 210Q174 220 150 200Z', c.hairPale) +
    line('M184 218Q200 223 216 218', c.mouth, 4)
}

const hollis = backdrop('#2a2f49', '#3f4869', '#6d7893', 3) + flakes(400, 170, 26, 8) + warden({
  coat: '#6b4a34', coatDark: '#4a3126', lapel: '#835c3f', lapelDark: '#6d4932', pocket: '#7a5540', flap: '#94694a', seam: '#38241b',
  button: '#d3a24c', hair: '#dcd7cb', hairDark: '#a9a69f', hairPale: '#f1ede2', skin: '#d9a988', shade: '#b27a62', nose: '#d0957a', mouth: '#7a4238',
}, false)

const mistmimic = backdrop('#232c3b', '#374758', '#5d7383', 3) +
  `<g filter="url(#mist)">${warden({
    coat: '#7d909c', coatDark: '#5b6e7c', lapel: '#92a5af', lapelDark: '#758995', pocket: '#889ba6', flap: '#9fb1ba', seam: '#4b5c69',
    button: '#b9c8ce', hair: '#dfe8ea', hairDark: '#a8bac1', hairPale: '#f0f6f6', skin: '#b5c6cc', shade: '#849aa5', nose: '#a6b9c1', mouth: '#46545f',
  }, true)}</g>` +
  [[60, 372, 120, 34], [210, 392, 150, 34], [346, 364, 110, 32], [40, 250, 50, 14], [360, 230, 54, 14]].map(([x, y, rx, ry], i) =>
    flat(lump(x, y, rx, ry, 20 + i, 12, 0.4), '#d5e3e6', 'opacity="0.62" filter="url(#soft)"')).join('')

const maren = backdrop('#33293f', '#5a4560', '#93708a', 11) + flakes(400, 190, 22, 3) +
  // Every coat she owns, one over another.
  cut('M36 410C40 316 96 262 200 256C304 262 360 316 364 410Z', '#3d5a5b') + cut('M70 410C80 326 120 276 200 268C280 276 320 326 330 410Z', '#8b4a3b') +
  cut('M106 410C112 340 146 292 200 284C254 292 288 340 294 410Z', '#c79a4e') + line('M200 300V410', '#7d5a26', 4) +
  [326, 362].map((y) => cut(lump(200, y, 9, 9, y), '#5b3b22')).join('') +
  cut('M108 252C120 214 280 214 292 252C304 286 262 304 200 304C138 304 96 286 108 252Z', '#e4dccb') +
  line('M124 262Q200 296 276 262M136 280Q200 306 264 280M150 240Q200 262 250 240', '#bdb29b', 4) +
  cut(lump(204, 66, 34, 28, 8), '#b9b7b8') + line('M182 62Q204 44 228 64M188 74Q206 60 224 76', '#8f8d92', 3) +
  cut('M134 168C122 104 152 76 202 76C252 76 280 104 266 168C262 190 138 190 134 168Z', '#a5a3a7') +
  dot(142, 172, 12, '#8a5240', 17) + dot(258, 172, 12, '#8a5240', 17) + face('#a9694f', '#7d4736', 200, 164, 56, 72) +
  cut('M144 144C142 108 170 90 200 92C184 104 164 114 158 142Z', '#c6c4c5') + cut('M256 144C258 108 230 90 200 92C216 104 238 114 242 142Z', '#c6c4c5') +
  eye(178, 164, 7.5, 0, '#3a2a1c') + eye(222, 164, 7.5, 0, '#3a2a1c') +
  line('M165 150Q178 143 190 150M210 150Q222 143 235 150', '#dedbd8', 5) +
  line('M166 176Q178 182 190 176M210 176Q222 182 234 176M158 160L148 156M242 160L252 156M176 126Q200 120 224 126', '#7d4736', 2.6) +
  cut('M194 164Q186 188 192 194Q200 200 208 194Q214 188 206 164Z', '#97583f') + line('M180 211Q200 222 220 211', '#6b2f28', 4) +
  line('M172 200Q167 210 172 220M228 200Q233 210 228 220', '#7d4736', 2.6) +
  // The Wayflame, leaning straight down.
  glow(318, 320, 44, '#ffab3d', 0.75) + line('M318 246V278', '#3a2a20', 6) + cut('M288 278H348L340 292H296Z', '#40302a') +
  flat('M294 292H342L346 362H290Z', '#ffd98a', 'opacity="0.4"') +
  cut('M318 356C302 340 302 322 314 300C318 310 322 306 324 298C336 322 334 342 318 356Z', '#ff9a2e') + cut('M318 348C311 338 312 326 318 314C325 328 325 338 318 348Z', '#fff0b8') +
  line('M294 292L290 362M342 292L346 362M318 292V298', '#40302a', 5) + cut('M284 360H352V376H284Z', '#40302a') +
  cut('M296 246C300 226 338 226 342 246C344 262 330 266 318 262C306 266 294 262 296 246Z', '#a9694f')

const oswin = backdrop('#1f3b3f', '#356062', '#659089', 21) + flakes(400, 170, 18, 12) +
  cut('M40 410C46 318 104 270 200 262C296 270 354 318 360 410Z', '#a4512f') + flat('M210 264C296 270 354 318 360 410H270C274 340 262 292 210 264Z', '#7f3a25', 'opacity="0.7"') +
  // The Flamekeepers' collar and its small flame.
  cut('M118 278C132 250 268 250 282 278L262 324Q200 296 138 324Z', '#e1a83e') + line('M134 290Q200 266 266 290', '#a8752a', 3) +
  // His hood, up.
  cut('M104 252C82 130 130 54 200 52C270 54 318 130 296 252C276 280 124 280 104 252Z', '#b85f36') + flat('M206 53C270 56 318 130 296 252C288 262 270 268 250 270C288 200 270 90 206 53Z', '#8d4428', 'opacity="0.75"') +
  cut('M128 236C112 146 146 86 200 84C254 86 288 146 272 236C252 262 148 262 128 236Z', '#4b2219') +
  face('#e8bd98', '#c08a6c', 200, 172, 52, 70) +
  cut('M148 152C142 108 174 92 206 96C238 96 262 118 252 158C246 138 232 128 222 130C214 118 196 124 186 134C172 128 156 134 148 152Z', '#7a3b1d') +
  line('M176 102Q168 116 170 128M204 100Q200 110 202 122M228 108Q232 118 230 128', '#54250f', 3) +
  // Eyes on anything but you.
  eye(180, 170, 8.5, 6, '#3f5a33') + eye(224, 170, 8.5, 6, '#3f5a33') +
  line('M166 158Q176 148 190 152M212 152Q226 146 238 156', '#5d2a14', 5) + line('M168 184Q180 189 192 184M212 184Q224 189 236 184', '#c08a6c', 2.6) +
  cut('M197 170Q190 192 196 197Q204 201 210 195Q213 188 206 170Z', '#dda683') +
  line('M186 217Q194 212 201 217Q208 221 217 215', '#8a4636', 4) + [[160, 192], [167, 198], [174, 193], [228, 193], [235, 198], [241, 192]].map(([x, y]) => dot(x, y, 1.8, '#b4704f')).join('') +
  // One hand on the cord round his neck, and whatever hangs from it.
  line('M150 262Q166 300 194 326M250 262Q234 300 208 326', '#33241d', 5) +
  cut('M164 410C160 372 166 346 184 330C198 318 226 320 236 336C246 354 238 380 240 410Z', '#a4512f') +
  cut('M170 350C166 326 184 310 204 312C228 312 240 328 234 350C228 368 178 370 170 350Z', '#e8bd98') + line('M184 352Q180 336 186 324M200 356Q196 338 200 322M216 354Q214 338 215 324', '#c08a6c', 3.4)

const kid = (x, y, s, skin, shade, hair, coat, coat2, look, more = '') => group(`translate(${x} ${y}) scale(${s})`,
  cut('M-96 270C-90 120 -54 78 0 74C54 78 90 120 96 270Z', coat) + line('M0 96V270', coat2, 5) + dot(12, 124, 6, coat2) + dot(12, 160, 6, coat2) +
  cut('M-62 84C-50 58 50 58 62 84C68 106 34 114 0 114C-34 114 -68 106 -62 84Z', coat2) +
  dot(-56, 12, 11, shade, 15) + dot(56, 12, 11, shade, 15) + face(skin, shade, 0, 8, 55, 62) + hair +
  eye(-22, 14, 9.5, look) + eye(22, 14, 9.5, look) + cut('M-6 24Q-10 36 0 39Q10 36 6 24Z', shade) + more)

const children = backdrop('#27324f', '#44588a', '#7b94b8', 31) + flakes(400, 200, 26, 4) +
  kid(266, 150, 1.05, '#8e5a3f', '#6b3f2b',
    cut('M-62 -2C-70 -62 -30 -76 0 -76C30 -76 70 -62 62 -2Q34 -26 0 -24Q-34 -26 -62 -2Z', '#d1583a') + cut(lump(0, -82, 15, 14, 6), '#f0e6d2') +
    cut('M-66 -14C-40 -32 40 -32 66 -14L64 4C36 -12 -36 -12 -64 4Z', '#f0e6d2'), '#38665c', '#e0b04c', -3,
    line('M-34 -4Q-22 -11 -12 -5M12 -5Q22 -11 34 -4', '#33201a', 4) + cut('M-14 48Q0 44 14 48Q10 62 0 62Q-10 62 -14 48Z', '#5a2420')) +
  kid(136, 214, 1.12, '#efc7a2', '#cc9672',
    cut('M-60 6C-74 -58 -34 -72 0 -70C38 -72 72 -54 60 8C50 -10 44 -24 30 -32C8 -18 -34 -20 -44 -26C-52 -14 -56 -4 -60 6Z', '#d9a441') +
    cut('M-58 -8C-92 -20 -98 20 -84 44C-74 30 -62 18 -56 14Z', '#d9a441') + cut('M58 -8C92 -20 98 20 84 44C74 30 62 18 56 14Z', '#c08d33') +
    line('M-20 -62Q-30 -44 -28 -30M10 -64Q14 -48 8 -32', '#a87724', 3), '#a4425a', '#efe3cc', 3,
    line('M-34 -4Q-24 -10 -12 -8M12 -8Q24 -10 34 -4', '#a87724', 4) + line('M-14 48Q0 58 16 46', '#8f4637', 4) +
    [[-34, 32], [-28, 37], [-39, 38], [30, 35], [37, 32]].map(([a, b]) => dot(a, b, 1.8, '#c07f58')).join('')) +
  // A hand held up to show how long the coat was.
  cut('M44 410C36 366 24 330 34 306C40 292 58 294 62 306C70 336 84 376 86 410Z', '#a4425a') + cut('M30 312C18 292 22 272 34 262C40 256 46 262 44 270C54 260 64 266 60 276C70 274 72 284 66 292C68 304 56 318 44 318Z', '#efc7a2')

const grubbin = backdrop('#2b2a22', '#4f4a2e', '#8f7f45', 41) +
  // A spear with a spoon for a point.
  line('M330 410L306 96', '#6a4a2c', 13) + cut('M296 100C274 84 276 30 300 24C326 26 334 80 316 100Z', '#c9d1d2') + dot(304, 60, 12, '#97a5aa', 25, 'transform="rotate(-6 304 60)"') + line('M298 104L318 102M299 114L319 112', '#a23b2a', 6) +
  cut('M88 410C92 336 134 300 200 298C266 300 308 336 312 410Z', '#5e4630') + cut('M124 326C150 298 250 298 276 326L258 362Q200 334 142 362Z', '#a23b2a') +
  // Ears first, then the head, wide as a loaf.
  cut('M112 214C62 206 22 160 14 118C56 126 112 148 134 184Z', '#a58a4c') + flat('M106 200C74 192 46 164 36 138C64 148 98 164 118 186Z', '#d79b7c') +
  cut('M288 214C338 206 378 160 386 118C344 126 288 148 266 184Z', '#94793f') + flat('M294 200C326 192 354 164 364 138C336 148 302 164 282 186Z', '#c4876a') +
  cut('M102 222C96 160 142 128 200 128C258 128 304 160 298 222C294 284 252 314 200 314C148 314 106 284 102 222Z', '#b99c58') +
  flat('M240 136C290 150 304 200 296 236C286 284 250 312 206 314C264 280 270 200 240 136Z', '#8f7539', 'opacity="0.6"') +
  dot(158, 212, 30, '#fbf3d6') + dot(242, 212, 30, '#fbf3d6') + dot(163, 214, 17, '#c96f1e') + dot(237, 214, 17, '#c96f1e') +
  dot(164, 215, 10, '#1c1512') + dot(236, 215, 10, '#1c1512') + dot(158, 207, 5, '#fff') + dot(230, 207, 5, '#fff') +
  line('M126 188Q152 170 182 186M218 186Q248 170 274 188', '#6b5526', 7) +
  cut('M190 226Q168 256 184 264Q200 272 216 264Q232 256 210 226Z', '#a07e41') + dot(192, 260, 3.4, '#4b3718') + dot(208, 260, 3.4, '#4b3718') +
  line('M154 284Q200 304 246 280', '#4b2c18', 5) + flat('M176 289L182 303L189 292Z', '#fbf3d6') + flat('M212 293L220 305L226 289Z', '#fbf3d6') +
  line('M120 246L142 250M122 260L142 260M280 246L258 250M278 260L258 260', '#8f7539', 3) +
  // The teacup, worn upside down.
  line('M276 66C322 58 326 118 272 122', '#e8e0d0', 13) + line('M276 66C322 58 326 118 272 122', '#b9ad97', 3) +
  cut('M104 158C110 150 120 148 126 146C120 92 142 40 156 34H244C258 40 280 92 274 146C280 148 290 150 296 158C260 176 140 176 104 158Z', '#f3ecdf') +
  cut('M158 36C166 24 234 24 242 36L238 44H162Z', '#d8cdb9') + flat('M246 42C262 70 278 110 274 148C284 150 290 154 296 158C284 164 264 168 244 170C258 120 256 76 246 42Z', '#c9bda6', 'opacity="0.7"') +
  line('M124 128Q200 150 274 128', '#3f6f96', 6) + line('M130 104Q200 122 270 104', '#3f6f96', 3) +
  [[166, 78], [200, 84], [234, 78]].map(([x, y]) => dot(x, y, 7, '#3f6f96') + [0, 1, 2, 3, 4].map((i) => dot((x + Math.cos(i * 1.257) * 10).toFixed(1), (y + Math.sin(i * 1.257) * 10).toFixed(1), 4.4, '#6f9cbd')).join('')).join('') +
  line('M148 36L156 62L148 76L158 96', '#a89c86', 2.5)

const mouse = (x, y, s, turn, body, belly, shade, startled) => group(`translate(${x} ${y}) rotate(${turn}) scale(${s})`,
  line('M62 40C116 60 96 110 134 104', '#d79a8c', 7) + cut(lump(-46, -62, 30, 30, 3, 10, 0.08), body) + dot(-46, -61, 18, '#e3a99a') +
  cut(lump(42, -66, 32, 32, 4, 10, 0.08), body) + dot(42, -65, 19, '#e3a99a') +
  cut(lump(0, 4, 84, 80, 7, 14, 0.06), body) + flat('M42 -64C92 -34 96 52 34 80C64 40 66 -20 42 -64Z', shade, 'opacity="0.6"') + dot(-6, 36, 48, belly, 38, 'opacity="0.85"') +
  // Small paws, a long way from the floor.
  [[-52, 74, 20], [36, 80, -14]].map(([a, b, t]) => group(`translate(${a} ${b}) rotate(${t})`, cut('M-10 -4C-14 14 -8 20 0 20C8 20 14 14 10 -4Z', '#e3a99a'))).join('') +
  [[-80, 8, 70], [76, 14, -70]].map(([a, b, t]) => group(`translate(${a} ${b}) rotate(${t})`, cut('M-7 -4C-10 12 -6 16 0 16C6 16 10 12 7 -4Z', '#e3a99a'))).join('') +
  (startled ? dot(-28, -20, 13, '#fff') + dot(16, -20, 13, '#fff') + dot(-27, -18, 6.5, '#1a1516') + dot(15, -18, 6.5, '#1a1516') + dot(-30, -22, 2.2, '#fff') + dot(12, -22, 2.2, '#fff')
    : dot(-28, -18, 8, '#1a1516') + dot(16, -18, 8, '#1a1516') + dot(-31, -21, 2.6, '#fff') + dot(13, -21, 2.6, '#fff')) +
  cut('M-16 -2Q-6 -9 4 -2Q0 9 -6 9Q-12 9 -16 -2Z', '#c96a63') +
  (startled ? dot(-6, 23, 8, '#6d2b2b', 10) : line('M-16 16Q-11 22 -6 15Q-1 22 6 16', '#5d3b35', 3.4)) +
  line('M-26 4L-60 -4M-26 9L-62 14M14 4L48 -4M14 9L50 14', '#f0e6da', 2))

const bloatmice = backdrop('#25303a', '#3f5563', '#7d9aa0', 51) +
  mouse(292, 118, 0.66, 14, '#8d7a72', '#cbb9ab', '#64534e', false) + mouse(98, 122, 0.58, -20, '#a08a74', '#dccab4', '#75614e', true) +
  mouse(196, 236, 1.22, -4, '#b09a88', '#ece0cf', '#82695a', true) +
  dot(150, 384, 60, '#0f161d', 8, 'opacity="0.45" filter="url(#soft)"') + mouse(330, 346, 0.36, 8, '#8d7a72', '#cbb9ab', '#64534e', false)

const rivets = (list, colour = '#5b3f1c') => list.map(([x, y]) => dot(x, y, 5, colour) + dot(x - 1.4, y - 1.6, 1.8, '#f0cd8a')).join('')

const sentry = backdrop('#1f2a30', '#34474c', '#5f7a78', 61) + flakes(400, 400, 26, 9) +
  // Slumped to one side, with one hand still out.
  group('rotate(5 200 380)',
    cut('M54 410C54 326 96 284 200 280C304 284 346 326 346 410Z', '#8f6a35') + flat('M216 281C304 286 346 326 346 410H286C292 340 270 300 216 281Z', '#5d4322', 'opacity="0.75"') +
    cut('M120 320Q200 296 280 320L262 410H138Z', '#b08542') + line('M200 312V410M132 356H268', '#6b4d25', 4) +
    cut(lump(88, 318, 50, 44, 3, 12, 0.06), '#a87e3e') + cut(lump(312, 318, 50, 44, 5, 12, 0.06), '#8a6531') + rivets([[66, 304], [84, 292], [106, 298], [296, 296], [318, 292], [334, 306], [148, 336], [252, 336]]) +
    cut('M168 262H232V296H168Z', '#4c3a22') + line('M168 272H232M168 284H232', '#7a5e34', 4)) +
  group('translate(-14 14) rotate(-9 200 200)',
    cut('M118 172C116 96 150 66 200 66C250 66 284 96 282 172L270 250C262 272 138 272 130 250Z', '#c0924b') +
    flat('M214 67C254 72 284 98 282 172L270 250C266 262 240 268 214 267C250 210 250 120 214 67Z', '#7d5a2c', 'opacity="0.7"') +
    cut('M186 40H214L210 72H190Z', '#8a6531') + cut(lump(200, 36, 15, 14, 4, 10, 0.06), '#d8ad62') + cut('M112 150H288V172H112Z', '#8a6531') + rivets([[126, 161], [152, 161], [248, 161], [274, 161], [146, 246], [254, 246], [200, 90], [168, 98], [232, 98]]) +
    // Two dark windows with nobody behind them.
    cut('M138 180H188V210Q163 220 138 210Z', '#4c3a22') + cut('M212 180H262V210Q237 220 212 210Z', '#4c3a22') + flat('M144 185H182V206Q163 213 144 206Z', '#12161a') + flat('M218 185H256V206Q237 213 218 206Z', '#12161a') +
    line('M148 189L158 189M222 189L232 189', '#6f8a8c', 3) +
    [[166], [183], [200], [217], [234]].map(([x]) => line(`M${x} 228V250`, '#4c3a22', 7)).join('') +
    flat('M118 128C122 100 134 84 152 74C140 100 142 116 128 142Z', '#6fa391', 'opacity="0.75"') + flat('M262 196C274 206 274 236 268 250L254 254C262 236 258 214 262 196Z', '#6fa391', 'opacity="0.6"') +
    // Frost along the brow.
    cut('M116 150C130 134 146 150 160 142C178 132 190 150 206 142C224 132 240 150 256 142C270 136 280 142 284 152C262 158 140 158 116 150Z', '#e6f1f3')) +
  cut('M66 410C64 380 76 356 98 350L150 352C160 366 156 392 156 410Z', '#a87e3e') +
  cut('M80 356C70 336 76 322 90 324L92 302C94 290 108 290 110 302L112 318L114 294C116 284 130 284 130 296L130 318L136 302C140 292 152 296 150 308L144 336C162 326 172 336 162 346L142 364C126 376 92 374 80 356Z', '#c99c55') +
  line('M92 326V340M112 322V340M130 322V340', '#6b4d25', 3.4) + rivets([[100, 354], [128, 354]])

// ---- The scenes --------------------------------------------------------------------------------------------------

const wave = (y, height, seed, colour, step = 70) => {
  const random = seeded(seed)
  let d = `M-40 ${y}`
  for (let x = -40; x < 1640; x += step) d += `q${step * 0.3} ${(-height * (0.5 + random())).toFixed(1)} ${step * 0.62} ${(-height * 0.1).toFixed(1)}t${step * 0.38} ${(height * 0.1).toFixed(1)}`
  return cut(`${d}V960H-40Z`, colour)
}

const house = (x, y, s, wall, wallDark, roof, lit = true) => group(`translate(${x} ${y}) scale(${s})`,
  cut('M-62 0V-70L-58 -76H58L62 -70V0Z', wall) + flat('M14 -76H58L62 -70V0H14Z', wallDark, 'opacity="0.7"') +
  cut('M34 -150H54V-96H34Z', '#4d4a55') + cut('M-80 -66L-44 -142H44L80 -66Q0 -78 -80 -66Z', roof) +
  // Snow on the roof, and icicles under it.
  cut('M-84 -70L-46 -146Q0 -154 46 -146L62 -114Q40 -104 24 -118Q6 -100 -14 -112Q-30 -94 -48 -100Q-58 -76 -84 -70Z', '#e9f1f3') +
  flat('M-70 -68L-66 -48L-62 -69ZM-46 -70L-43 -56L-39 -71ZM30 -72L34 -54L38 -72ZM56 -70L59 -52L64 -68Z', '#dcebef') +
  cut('M-14 0V-40Q0 -54 14 -40V0Z', '#4a3026') +
  [-40, 40].map((a) => (lit ? glow(a, -42, 10, '#ffb14a', 0.6) : '') + flat(`M${a - 10} -52H${a + 10}V-30H${a - 10}Z`, lit ? '#ffcf73' : '#39485c') + line(`M${a} -52V-30M${a - 10} -41H${a + 10}`, '#4a3a36', 2.4)).join(''))

/** Someone wearing every coat they own, seen from behind or far off. */
const villager = (x, y, s, coat, scarf, hat, turn = 1) => group(`translate(${x} ${y}) scale(${s * turn} ${s})`,
  dot(0, 2, 34, '#1b2136', 6, 'opacity="0.35"') + cut('M-32 0C-36 -50 -26 -82 0 -84C26 -82 36 -50 32 0Z', coat) + cut('M-24 0C-26 -34 -18 -58 -4 -62L4 0Z', scarf, 'opacity="0.55"') +
  dot(6, -96, 15, '#d8a27f', 17) + cut('M-14 -92C-18 -124 22 -126 22 -100Q4 -108 -14 -92Z', hat) + cut('M-20 -80C-14 -92 18 -92 22 -80C18 -70 -14 -70 -20 -80Z', scarf))

/** The Hammerhail: a grey wall of storm, with things falling in it that are much too big to be hail. */
const storm = (x, seed, bigness) => {
  const random = seeded(seed)
  const banks = ['#565d72', '#4a5066', '#3e4459', '#33384c'].map((c, i) =>
    cut(Array.from({ length: 9 }, (_, j) => lump(x + i * 95 + random() * 130, 40 + j * 72, 185, 95, seed + i * 20 + j, 12, 0.3)).join(''), c)).join('') +
    `<rect x="${x + 330}" y="-20" width="1300" height="700" fill="#33384c"/>`
  const stones = Array.from({ length: 11 }, (_, i) => {
    const sx = x + 40 + random() * 520
    const sy = 50 + i * 42 + random() * 30
    const r = bigness * (0.5 + random() * 0.9)
    return line(`M${sx + r * 0.9} ${sy - r * 3.6}L${sx + r * 0.3} ${sy - r}M${sx + r * 1.5} ${sy - r * 2.8}L${sx + r * 0.9} ${sy - r * 0.8}`, '#8f9ab0', 3, 'opacity="0.55"') +
      cut(lump(sx, sy, r, r * 0.94, seed + 70 + i, 9, 0.2), '#c8d6e0') + flat(lump(sx - r * 0.2, sy - r * 0.24, r * 0.52, r * 0.44, seed + 90 + i, 8, 0.3), '#f1f7f8') +
      flat(lump(sx + r * 0.42, sy + r * 0.42, r * 0.36, r * 0.3, seed + 40 + i, 8, 0.3), '#93a5b8', 'opacity="0.7"')
  }).join('')
  return banks + stones
}

const drift = `<defs><linearGradient id="sky" x2="0" y2="1"><stop offset="0" stop-color="#3f5f86"/><stop offset="0.6" stop-color="#c49a92"/><stop offset="1" stop-color="#f0c48a"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#sky)"/>` +
  glow(250, 400, 90, '#ffe2a6', 0.9) + dot(250, 402, 46, '#fff0c9') +
  [[180, 130, 210, 32], [500, 205, 240, 28], [720, 95, 190, 26], [60, 285, 170, 22]].map(([x, y, rx, ry], i) => cut(lump(x, y, rx, ry, i + 2, 13, 0.3), i % 2 ? '#d9b3a8' : '#a4a2b8', 'opacity="0.85"')).join('') +
  storm(1010, 13, 40) + wave(500, 16, 1, '#4e7488') + wave(545, 20, 2, '#416579') +
  // The island: rock below, green above, houses in a ring round a shrine, and frost coming up from the harbour.
  group('translate(860 545)',
    cut('M-300 20C-270 -40 -200 -80 -120 -112C-60 -160 60 -166 124 -120C200 -92 262 -44 290 20C250 62 -250 62 -300 20Z', '#59524f') +
    cut('M-268 -10C-230 -66 -170 -98 -112 -128C-50 -176 56 -180 118 -136C190 -104 236 -62 258 -12C190 -34 120 -20 40 -34C-60 -20 -180 -34 -268 -10Z', '#6c9a55') +
    flat('M10 -170C60 -172 100 -152 118 -136C190 -104 236 -62 258 -12C220 -24 180 -28 140 -28C120 -90 70 -140 10 -170Z', '#466f43', 'opacity="0.8"') +
    cut('M-288 12C-262 -18 -226 -30 -190 -22C-160 -34 -128 -8 -92 -14C-60 -22 -30 0 8 -8C48 -20 78 2 116 -8C150 -22 186 -6 214 -14C246 -20 268 -4 284 14C240 8 200 18 160 12C110 22 60 10 10 18C-40 10 -90 22 -140 12C-190 20 -240 8 -288 12Z', '#dfeaec') +
    house(-150, -46, 0.4, '#a79c93', '#7d747a', '#6a4a47') + house(-78, -84, 0.38, '#b3a79b', '#857b7e', '#59555f') + house(92, -82, 0.38, '#a79c93', '#7d747a', '#6a4a47') + house(158, -42, 0.4, '#b3a79b', '#857b7e', '#59555f') + house(-40, -34, 0.42, '#a79c93', '#7d747a', '#59555f') + house(66, -30, 0.42, '#b3a79b', '#857b7e', '#6a4a47') +
    group('translate(8 -92) scale(0.52)', cut('M-60 0V-70H60V0Z', '#c3b9a8') + cut('M-78 -66Q0 -170 78 -66Z', '#a4512f') + cut('M-8 -122H8V-150H-8Z', '#e1a83e') + cut('M-16 0V-36Q0 -52 16 -36V0Z', '#2e2430')) +
    [[-196, -56], [-116, -118], [40, -148], [196, -72], [132, -110]].map(([x, y], i) => cut(`M${x - 13} ${y + 12}L${x} ${y - 26}L${x + 13} ${y + 12}Z`, i % 2 ? '#3c6440' : '#4c7848')).join('')) +
  // The wake it ploughs: a bow wave ahead, and foam spreading out behind, with your boat in it.
  cut('M1120 556C1160 520 1216 524 1206 556C1236 548 1254 576 1214 588C1120 604 1010 612 900 610C760 614 620 604 548 572C640 586 760 590 880 588C980 586 1070 580 1120 556Z', '#f1f7f7') +
  [[560, 584, 300, 13, -4], [470, 606, 250, 11, -8], [330, 634, 270, 13, -11], [610, 616, 200, 9, -9], [500, 668, 220, 12, -20], [330, 720, 200, 13, -22], [560, 640, 130, 8, -18]].map(([x, y, rx, ry, turn], i) =>
    group(`rotate(${turn} ${x} ${y})`, cut(lump(x, y, rx, ry, 60 + i, 17, 0.7), i % 2 ? '#c3d8de' : '#e6f0f2', 'opacity="0.92"'))).join('') +
  wave(690, 24, 3, '#34566c', 90) +
  [[330, 712, 210, 12, -8], [560, 724, 120, 9, -14], [240, 758, 170, 10, -4]].map(([x, y, rx, ry, turn], i) =>
    group(`rotate(${turn} ${x} ${y})`, cut(lump(x, y, rx, ry, 80 + i, 17, 0.7), '#d5e5e9', 'opacity="0.9"'))).join('') +
  // Your boat, dragged along like a leaf behind a cart.
  group('translate(400 730) rotate(-9)',
    line('M10 -20V-226', '#5a3c28', 11) + cut('M18 -216C96 -190 112 -110 92 -48L18 -40Z', '#efe2c6') + flat('M60 -190C104 -150 108 -96 92 -48L62 -45C80 -90 80 -140 60 -190Z', '#cdb68f') + cut('M2 -206C-46 -170 -66 -110 -72 -56L2 -46Z', '#d9c5a0') + cut('M10 -226L56 -240L12 -250Z', '#c0492f') +
    [[-62, '#38665c'], [-26, '#a4425a'], [30, '#c79a4e'], [66, '#4a5d92']].map(([x, c], i) => cut(`M${x - 17} -4C${x - 20} -44 ${x + 20} -44 ${x + 17} -4Z`, c) + dot(x, -48, 10, i % 2 ? '#8e5a3f' : '#dba884', 11.5) + cut(`M${x - 12} -50C${x - 10} -68 ${x + 12} -68 ${x + 12} -48Q${x} -58 ${x - 12} -50Z`, ['#4a2d1f', '#d9a441', '#2c2530', '#8f3d25'][i])).join('') +
    cut('M-134 -28C-90 -6 90 -6 140 -34C128 30 88 52 0 54C-84 52 -122 24 -134 -28Z', '#8a5a38') + flat('M20 -10C70 -12 110 -20 140 -34C128 30 88 52 10 54C60 40 60 10 20 -10Z', '#5e3a26', 'opacity="0.75"') + line('M-122 -4C-70 18 70 18 128 -8M-108 18C-60 36 60 36 112 16', '#4a2d1f', 4)) +
  wave(800, 30, 6, '#274459', 110) + cut(lump(410, 800, 190, 15, 91, 17, 0.6), '#dbe9ec', 'opacity="0.9"') + wave(868, 26, 8, '#1d3448', 120) +
  flakes(1600, 760, 110, 77, 3)

const village = `<defs><linearGradient id="dusk" x2="0" y2="1"><stop offset="0" stop-color="#2f3b5c"/><stop offset="0.7" stop-color="#8d8fae"/><stop offset="1" stop-color="#d5b4a8"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#dusk)"/>` +
  [[260, 120, 280, 40], [620, 200, 260, 30]].map(([x, y, rx, ry], i) => cut(lump(x, y, rx, ry, i + 7, 13, 0.3), '#6f7696', 'opacity="0.7"')).join('') +
  storm(1120, 31, 32) + cut('M900 520H1640V640H900Z', '#4a6478') +
  cut('M-40 520C160 430 380 450 560 430C760 400 1000 430 1180 480C1360 510 1500 500 1640 540V960H-40Z', '#9fb4bf') +
  house(170, 560, 1.15, '#8e8790', '#676270', '#56434a') + house(420, 520, 0.95, '#a09793', '#75707a', '#4d4e60', false) + house(1090, 520, 0.95, '#8e8790', '#676270', '#4d4e60') + house(1310, 560, 1.12, '#a09793', '#75707a', '#56434a', false) +
  cut('M-40 600C200 540 500 580 780 560C1080 540 1400 570 1640 610V960H-40Z', '#c9d9df') +
  // The Flamekeepers' shrine, dark where it should glow.
  group('translate(770 640)',
    dot(0, 6, 250, '#3b4866', 26, 'opacity="0.35"') + cut('M-216 0H216V-26H-216Z', '#b5ab9f') + cut('M-190 -26H190V-50H-190Z', '#c6bcae') + cut('M-150 -50V-190H150V-50Z', '#4b4152') +
    cut('M-60 -50V-134Q0 -186 60 -134V-50Z', '#1c1a29') + dot(0, -58, 40, '#0d0d17', 9) +
    [-148, -84, 84, 148].map((x) => cut(`M${x - 15} -50V-192H${x + 15}V-50Z`, '#d4cabb') + flat(`M${x + 4} -50V-192H${x + 15}V-50Z`, '#9c9292', 'opacity="0.7"') + cut(`M${x - 21} -190H${x + 21}V-204H${x - 21}Z`, '#e3d9c8')).join('') +
    cut('M-206 -202C-140 -300 -60 -344 0 -372C60 -344 140 -300 206 -202Q0 -226 -206 -202Z', '#a4512f') + flat('M0 -372C60 -344 140 -300 206 -202Q140 -212 90 -214C80 -280 40 -340 0 -372Z', '#74351f', 'opacity="0.75"') +
    cut('M-212 -198C-150 -292 -70 -338 -8 -368C-20 -330 -52 -330 -66 -300C-90 -300 -96 -264 -124 -262C-138 -232 -170 -240 -180 -214Z', '#edf4f5') +
    flat('M-180 -206L-174 -176L-166 -207ZM-110 -212L-104 -184L-97 -213ZM-20 -216L-15 -194L-9 -216ZM60 -215L66 -188L73 -214ZM130 -211L136 -180L143 -209Z', '#e3eff2') +
    cut('M0 -372C-24 -396 -16 -424 0 -444C16 -424 24 -396 0 -372Z', '#c99a45') +
    cut('M-34 -238C-34 -270 -14 -270 0 -296C14 -270 34 -270 34 -238C20 -222 -20 -222 -34 -238Z', '#e1a83e')) +
  cut('M-40 660C240 620 520 664 800 650C1100 636 1380 650 1640 680V960H-40Z', '#dce8eb') +
  // Frozen puddles, and cracks where the ground shudders.
  flat(lump(520, 780, 150, 24, 5), '#a9c6d3', 'opacity="0.8"') + flat(lump(1060, 740, 120, 18, 6), '#a9c6d3', 'opacity="0.8"') +
  line('M700 700L740 730L726 764L790 800L776 850L830 900M740 730L800 742M790 800L860 806', '#5f7288', 5) +
  // People stop and stare: some at you, some at the storm.
  villager(330, 700, 1, '#8b4a3b', '#c79a4e', '#3d5a5b') + villager(404, 712, 0.86, '#4a5d92', '#d1583a', '#8b4a3b') + villager(452, 716, 0.58, '#a4425a', '#efe3cc', '#d9a441') +
  villager(1010, 690, 0.9, '#3d5a5b', '#e4dccb', '#a4425a') + villager(1150, 706, 1, '#6a4a7a', '#c79a4e', '#4d4e60', -1) + villager(1216, 716, 0.6, '#38665c', '#e0b04c', '#d1583a', -1) +
  villager(130, 830, 1.5, '#5d5470', '#b9a27c', '#38465c') + villager(1430, 850, 1.65, '#7a4a38', '#8fa9ae', '#3f3a4c', -1) +
  cut(lump(60, 900, 260, 60, 3), '#f2f7f8') + cut(lump(1560, 915, 300, 66, 4), '#f2f7f8') + cut(lump(800, 950, 420, 50, 9), '#edf4f5') +
  flakes(1600, 900, 170, 19, 3.6)

// ---- Draw them ---------------------------------------------------------------------------------------------------

// A player's browser is sent the file's name with the picture, so no name gives a secret away.
const portraits = { pocketwarden: hollis, oswin, maren, children, grubbin, bloatmice, 'man-in-a-long-coat': mistmimic, 'unwoken-sentry': sentry }
const scenes = { 'caught-in-the-drift': drift, 'cold-village': village }

const browser = await chromium.launch()
const tab = await browser.newPage()

async function save(dir, name, width, height, scale, body, quality) {
  await tab.setViewportSize({ width: width * scale, height: height * scale })
  await tab.setContent(page(width, height, scale, body))
  const png = (await tab.screenshot({ type: 'png' })).toString('base64')
  // The browser turns its own screenshot into WebP, so nothing else needs installing.
  const webp = await tab.evaluate(async ({ png, quality }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL('image/webp', quality).split(',')[1]
  }, { png, quality })
  const bytes = Buffer.from(webp, 'base64')
  mkdirSync(join(publicDir, dir), { recursive: true })
  writeFileSync(join(publicDir, dir, `${name}.webp`), bytes)
  console.log(`${dir}/${name}.webp`, `${Math.round(bytes.length / 1024)} KB`)
}

const only = process.argv.slice(2)
const wanted = (name) => only.length === 0 || only.includes(name)
for (const [name, body] of Object.entries(portraits)) if (wanted(name)) await save('portraits/pocketwarden', name, 400, 400, 1.28, body, 0.82)
for (const [name, body] of Object.entries(scenes)) if (wanted(name)) await save('scenes/pocketwarden', name, 1600, 900, 1, body, 0.8)
await browser.close()
