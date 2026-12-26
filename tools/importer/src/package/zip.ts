/**
 * The ZIP container of a package (docs/package-format.md, VTTER-323). It has no library: the browser and Node both
 * compress and decompress by themselves, so only the headers around that are written here. It reads the plain ZIP files
 * every tool makes and refuses the rest (encrypted, split, ZIP64). Nothing here knows what a package is.
 */

/** Bytes that are never shared between threads, which is what the browser's own functions take. */
export type Bytes = Uint8Array<ArrayBuffer>

/** The file can't be read as a ZIP. The message is for the person who picked it. */
export class ZipError extends Error {}
/** An entry unpacks to more than it may. */
export class TooBigError extends Error {}

export interface ZipEntry {
  path: string
  method: number
  crc: number
  /** What the ZIP says it unpacks to. Never trusted: `unpack` counts. */
  claimed: number
  /** The compressed bytes. */
  data: Bytes
}

const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const END = 0x06054b50
const STORED = 0
const DEFLATED = 8
const UTF8 = 0x0800
/** 1 January 1980, the first day a ZIP can say, so the same content always makes the same file. */
const DATE = 0x0021
/**
 * How much is handed to the browser at once. Some browsers unpack a whole piece before anyone can stop them, and deflate
 * grows a piece about 1,000 times at most, so a small piece keeps a bomb small.
 */
const PIECE = 16 * 1024

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

function crc32(bytes: Bytes): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function join(parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** Runs bytes through a compressor or decompressor, and stops as soon as more than `max` have come out. */
async function through(stream: CompressionStream | DecompressionStream, data: Bytes, max: number): Promise<Bytes> {
  const writer = stream.writable.getWriter()
  const feed = async () => {
    for (let at = 0; at < data.length; at += PIECE) await writer.write(data.slice(at, at + PIECE))
    await writer.close()
  }
  // A failure to write shows up as a failure to read, below.
  const fed = feed().catch(() => {})
  const reader = (stream.readable as ReadableStream<Bytes>).getReader()
  const parts: Bytes[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      await reader.cancel().catch(() => {})
      throw new TooBigError()
    }
    parts.push(value)
  }
  await fed
  return join(parts)
}

/** Little-endian fields, each a size in bytes and a value. */
function header(fields: [2 | 4, number][]): Bytes {
  const out = new Uint8Array(fields.reduce((n, [size]) => n + size, 0))
  const view = new DataView(out.buffer)
  let at = 0
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += size
  }
  return out
}

/** A ZIP of these files, in this order. A file is compressed only when that makes it smaller. */
export async function zip(files: Iterable<[string, Bytes]>): Promise<Bytes> {
  const body: Bytes[] = []
  const central: Bytes[] = []
  let offset = 0
  let count = 0
  for (const [path, bytes] of files) {
    const name = new TextEncoder().encode(path)
    const deflated = await through(new CompressionStream('deflate-raw'), bytes, Infinity)
    const [method, data] = deflated.length < bytes.length ? [DEFLATED, deflated] : [STORED, bytes]
    const shared: [2 | 4, number][] = [
      [2, 20], [2, UTF8], [2, method], [2, 0], [2, DATE], [4, crc32(bytes)], [4, data.length], [4, bytes.length], [2, name.length], [2, 0],
    ]
    const local = header([[4, LOCAL], ...shared])
    body.push(local, name, data)
    central.push(header([[4, CENTRAL], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name)
    offset += local.length + name.length + data.length
    count++
  }
  const directory = join(central)
  const end = header([[4, END], [2, 0], [2, 0], [2, count], [2, count], [4, directory.length], [4, offset], [2, 0]])
  return join([...body, directory, end])
}

const NOT_ZIP = "This isn't a ZIP file, or part of it is missing."
const DAMAGED = 'The ZIP file is damaged.'

/**
 * What a ZIP holds, without unpacking any of it. Throws a ZipError for a file that isn't one, holds more than
 * `maxFiles` files, or says two different things about a file. Folder entries, which some tools add, are left out.
 */
export function openZip(bytes: Bytes, maxFiles: number): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The end record is the last thing in the file, but for a comment of up to 65,535 bytes.
  let end = bytes.length - 22
  while (end >= 0 && !(view.getUint32(end, true) === END && end + 22 + view.getUint16(end + 20, true) === bytes.length)) {
    if (--end < bytes.length - 22 - 0xffff) end = -1
  }
  if (end < 0) throw new ZipError(NOT_ZIP)
  const count = view.getUint16(end + 10, true)
  const size = view.getUint32(end + 12, true)
  const start = view.getUint32(end + 16, true)
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) throw new ZipError('This is a ZIP64 file, which packages never are.')
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true) || view.getUint16(end + 8, true) !== count) {
    throw new ZipError('This is one part of a split ZIP file.')
  }
  if (count > maxFiles) throw new ZipError(`It holds ${count} files. A package holds up to ${maxFiles}.`)
  if (start + size !== end) throw new ZipError(DAMAGED)

  const nameAt = (at: number, length: number) => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(at, at + length))
    } catch {
      throw new ZipError('A file name in the ZIP file is not readable text.')
    }
  }
  const entries: ZipEntry[] = []
  const seen = new Set<string>()
  let at = start
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || view.getUint32(at, true) !== CENTRAL) throw new ZipError(DAMAGED)
    const nameLength = view.getUint16(at + 28, true)
    const next = at + 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    if (next > end) throw new ZipError(DAMAGED)
    const path = nameAt(at + 46, nameLength)
    const method = view.getUint16(at + 10, true)
    const packed = view.getUint32(at + 20, true)
    const claimed = view.getUint32(at + 24, true)
    const local = view.getUint32(at + 42, true)
    if (view.getUint16(at + 8, true) & 1) throw new ZipError(`${path} is encrypted.`)
    if (method !== STORED && method !== DEFLATED) throw new ZipError(`${path} is compressed in a way the app doesn't read.`)
    // Two names that differ only in case are one file on some computers.
    if (seen.has(path.toLowerCase())) throw new ZipError(`${path} is in the ZIP file twice.`)
    seen.add(path.toLowerCase())
    // The file's own header must agree with the directory, so no other tool can see another file here.
    if (local + 30 > start || view.getUint32(local, true) !== LOCAL) throw new ZipError(DAMAGED)
    const localName = view.getUint16(local + 26, true)
    const data = local + 30 + localName + view.getUint16(local + 28, true)
    if (data + packed > start || nameAt(local + 30, localName) !== path || view.getUint16(local + 8, true) !== method) throw new ZipError(DAMAGED)
    if (!(path.endsWith('/') && claimed === 0)) {
      entries.push({ path, method, crc: view.getUint32(at + 16, true), claimed, data: bytes.subarray(data, data + packed) })
    }
    at = next
  }
  if (at !== end) throw new ZipError(DAMAGED)
  return entries
}

/**
 * One file's bytes. Throws a TooBigError once more than `max` bytes have come out, whatever size the ZIP claims, and a
 * ZipError when what comes out isn't what went in.
 */
export async function unpack(entry: ZipEntry, max: number): Promise<Bytes> {
  let bytes: Bytes
  if (entry.method === STORED) {
    if (entry.data.length > max) throw new TooBigError()
    bytes = entry.data.slice()
  } else {
    try {
      bytes = await through(new DecompressionStream('deflate-raw'), entry.data, max)
    } catch (err) {
      if (err instanceof TooBigError) throw err
      throw new ZipError(`${entry.path} is damaged.`)
    }
  }
  if (bytes.length !== entry.claimed || crc32(bytes) !== entry.crc) throw new ZipError(`${entry.path} is damaged.`)
  return bytes
}
