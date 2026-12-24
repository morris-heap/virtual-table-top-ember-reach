// Loaded before the API's own dev server (api/src/dev.ts) when it runs for pictures. It changes nothing in api/:
// - sign-in is a stand-in that trusts the token's `sub`. This only ever faces a throwaway database on this machine;
// - the clock and the random numbers are the same on every run, so two runs of the same code give the same pictures.
import crypto from 'node:crypto'
import http from 'node:http'
import { registerHooks, syncBuiltinESMExports } from 'node:module'
import { CLOCK } from './people.mjs'

const db = new URL(process.env.AWS_ENDPOINT_URL_DYNAMODB ?? 'http://unset.invalid')
if (db.hostname !== '127.0.0.1') throw new Error('The screen check only runs on its own throwaway database')

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './auth.ts' && context.parentURL?.includes('/api/src/dev.ts')) {
      return { url: new URL('./auth-stand-in.mjs', import.meta.url).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})

// One second passes at every reading while the data is made, so things keep their order.
const RealDate = Date
let ticks = 0
const now = () => CLOCK + (process.env.SCREENS_TICK_MS ? ticks++ * Number(process.env.SCREENS_TICK_MS) : 0)
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now()])) }
  static now() { return now() }
}

const numbers = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
// What the table draws has its own run of numbers. Ids use the other, and every database call takes one, so a change that
// only reads more would otherwise deal other cards than main did.
// This one leaves the player with a card up their sleeve and two in hand, which the screens need.
const drawn = numbers(20261225)
const random = numbers(20261222)
// A log entry's id is no draw either: a change that logs more, or less, would deal other cards too.
Math.random = () => (new Error().stack.includes('newMessageId') ? random() : drawn())
const fill = (a, random) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) b[i] = Math.floor(random() * 256); return a }
const uuid = () => {
  const b = fill(new Uint8Array(16), random)
  b[6] = (b[6] & 15) | 64
  b[8] = (b[8] & 63) | 128
  return Buffer.from(b).toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}
// The next draw, from 0 up to 1, that a request asks for in this header, so a picture can have the roll it is of.
let next
const { emit } = http.Server.prototype
http.Server.prototype.emit = function (event, req, ...rest) {
  if (event === 'request') next = req.headers['x-next-draw'] === undefined ? undefined : Number(req.headers['x-next-draw'])
  return emit.call(this, event, req, ...rest)
}
Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: a => (a instanceof Uint32Array && a.length === 1 && next !== undefined ? (a[0] = Math.floor(next * 2 ** 32), next = undefined, a) : fill(a, drawn)) })
Object.defineProperty(globalThis.crypto, 'randomUUID', { value: uuid })
crypto.randomInt = (min, max) => (max === undefined ? Math.floor(random() * min) : min + Math.floor(random() * (max - min)))
crypto.randomBytes = n => Buffer.from(fill(new Uint8Array(n), random))
syncBuiltinESMExports()
