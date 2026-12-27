// A problem report (VTTER-336): what the app fills in by itself, and what each part may hold. The API imports this file, so
// what the form shows is what is stored. A report names no game: its GameSet comes from the Game it was sent from.
// It holds the page's address and never anything on the page, so no chat and no sheet.

export const REPORT_LIMITS = {
  /** The longest text, in characters. */
  textMax: 2000,
  /** How many one person may send in an hour. */
  perHour: 10,
  /** How long a report is kept. */
  keptDays: 180,
} as const

export const REPORT_KINDS = [
  { id: 'bug', label: 'Something broke' },
  { id: 'confusing', label: 'Something was confusing' },
  { id: 'idea', label: 'An idea' },
] as const
export type ReportKind = (typeof REPORT_KINDS)[number]['id']

export const isReportKind = (v: unknown): v is ReportKind => REPORT_KINDS.some(k => k.id === v)

/** What the app sends. Who sent it, when, and the Game's GameSet are the API's to say. */
export interface ReportDraft {
  kind: ReportKind
  text: string
  page: string
  appVersion: string
  browser: string
  screen: string
}

/** Stands for a part that can't be read. An odd value never stops a report. */
export const UNKNOWN = 'unknown'
const matching = (v: unknown, shape: RegExp) => (typeof v === 'string' && shape.test(v) ? v : UNKNOWN)

/** The page's address, with nothing after a `?` or `#`: a sign-in's code can be there. Every page's is letters, digits and dashes. */
export const pageOf = (address: unknown) => matching(typeof address === 'string' ? address.split(/[?#]/)[0] : address, /^\/[\w/-]{0,300}$/)

/** The build, a commit's short hash. */
export const appVersionOf = (v: unknown) => matching(v, /^[\w.-]{1,40}$/)

export const screenOf = (v: unknown) => matching(v, /^\d{1,5} × \d{1,5}$/)

/** The browser's own description of itself. */
export const browserOf = (v: unknown) => (typeof v === 'string' && v.trim() ? withoutPrivate(v.replace(/[^\x20-\x7e]/g, ' ').trim().slice(0, 300)) : UNKNOWN)

/** The id of the Game a page belongs to, or null. */
export const gameOfPage = (page: string): string | null =>
  /^\/games\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\/|$)/i.exec(page)?.[1].toLowerCase() ?? null

/** Takes out an email address or a sign-in token someone wrote or pasted in. */
export const withoutPrivate = (text: string) => text
  .replace(/\beyJ[\w-]+(?:\.[\w-]*)+/g, '[token removed]')
  .replace(/[^\s@<>()[\]",;:]+@[^\s@<>()[\]",;:]+\.[^\s@<>()[\]",;:]+/g, '[email removed]')
