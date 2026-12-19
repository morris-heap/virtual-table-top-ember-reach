/** Counts for the labeled set, the no-copy check and the spot-check sheet. */
import { COVERAGE, GAPS, OWN_WORK, type Gap, type Rating, type RuleRecord } from './records.ts'
import { sha256, type Picked } from './sample.ts'

const percent = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : '–')
const table = (head: string[], rows: (string | number)[][]) =>
  [head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')

const unique = <T>(list: T[]) => [...new Set(list)]
/** The rating against the first draft of the format. */
export const draftRating = (record: RuleRecord): Rating => record.draft ?? record

export function coverageTable(records: RuleRecord[], by: (r: RuleRecord) => string, rating: (r: RuleRecord) => Rating) {
  const rows = [...unique(records.map(by)), 'All'].map((group) => {
    const own = group === 'All' ? records : records.filter((r) => by(r) === group)
    return [group, own.length, ...COVERAGE.map((c) => {
      const n = own.filter((r) => rating(r).coverage === c).length
      return `${n} (${percent(n, own.length)})`
    })]
  })
  return table(['Group', 'Rules', ...COVERAGE], rows)
}

export function gapTable(records: RuleRecord[], rating: (r: RuleRecord) => Rating) {
  const sources = unique(records.map((r) => r.sourceId))
  const has = (gap: Gap) => records.filter((r) => rating(r).gaps.includes(gap))
  const rows = (Object.keys(GAPS) as Gap[])
    .map((gap) => ({ gap, found: has(gap) }))
    .sort((a, b) => b.found.length - a.found.length)
    .map(({ gap, found }) => {
      // The only gap: closing it alone could make these rules full.
      const alone = found.filter((r) => rating(r).gaps.length === 1).length
      return [`\`${gap}\``, found.length, percent(found.length, records.length), alone,
        ...sources.map((s) => found.filter((r) => r.sourceId === s).length)]
    })
  return table(['Gap', 'Rules', 'Share', 'Only gap', ...sources], rows)
}

export function report(records: RuleRecord[]): string {
  const section = (title: string, rating: (r: RuleRecord) => Rating) =>
    [`## ${title}`, '### By game', coverageTable(records, (r) => r.sourceId, rating), '### By category',
      coverageTable(records, (r) => `${r.sourceId}: ${r.category}`, rating), '### Gaps', gapTable(records, rating)].join('\n\n')
  return [
    section('Round 1: the format as first drafted', draftRating),
    section('Round 2: the format as changed', (r) => r),
    '## Spot-check',
    spotCheck(records),
  ].join('\n\n') + '\n'
}

/** For each review round: how many records a person checked, and how many they disagreed with, by kind and by game. */
export function spotCheck(records: RuleRecord[]): string {
  const checked = records.filter((r) => r.reviewed)
  if (!checked.length) return 'No record has been checked by a person.'
  const rounds = unique(checked.map((r) => r.review?.round ?? 0)).sort((a, b) => a - b)
  const sources = unique(records.map((r) => r.sourceId))
  const cell = (own: RuleRecord[]) => {
    const no = own.filter((r) => r.reviewed === 'disagree').length
    return own.length ? `${no} of ${own.length} (${percent(no, own.length)})` : '–'
  }
  const rows = rounds.map((round) => {
    const own = checked.filter((r) => (r.review?.round ?? 0) === round)
    const kind = (k: string) => own.filter((r) => r.reviewed === 'disagree' && r.review?.kind === k).length
    return [`Round ${round}`, cell(own), kind('rating'), kind('rule'), ...sources.map((s) => cell(own.filter((r) => r.sourceId === s)))]
  })
  return [table(['Round', 'Disagreed', 'Wrong rating', 'Wrong rule', ...sources], rows), causes(checked, rounds, sources)]
    .join('\n\n')
}

/**
 * Splits each round's disagreements into labeling errors (the format could express it and the record got it wrong) and
 * format changes (a later design changed how it is written). A record can be both, so it counts in each column. The
 * labeling-error share measures label quality; the format-change count shows how far the design moved.
 */
function causes(checked: RuleRecord[], rounds: number[], sources: string[]): string {
  const split = rounds.filter((round) => checked.some((r) => r.review?.round === round && r.review.cause))
  const unsplit = rounds.filter((round) => !split.includes(round))
  const note = unsplit.length
    ? `${unsplit.map((r) => `Round ${r}`).join(', ')} ${unsplit.length > 1 ? 'were' : 'was'} not split by cause.`
    : ''
  if (!split.length) return note
  const has = (r: RuleRecord, cause: 'labeling' | 'format') => r.review?.cause === cause || r.review?.cause === 'both'
  const rows = split.map((round) => {
    const own = checked.filter((r) => r.review?.round === round)
    const count = (test: (r: RuleRecord) => boolean) => {
      const n = own.filter(test).length
      return `${n} of ${own.length} (${percent(n, own.length)})`
    }
    return [`Round ${round}`, count((r) => has(r, 'labeling')), count((r) => has(r, 'format')),
      own.filter((r) => r.review?.cause === 'both').length,
      ...sources.map((s) => {
        const game = own.filter((r) => r.sourceId === s)
        return game.length ? `${game.filter((r) => has(r, 'labeling')).length} / ${game.filter((r) => has(r, 'format')).length}` : '–'
      })]
  })
  return [
    '### Labeling errors and format changes',
    table(['Round', 'Labeling error', 'Format change', 'Both', ...sources.map((s) => `${s} (labeling / format)`)], rows),
    note,
  ].filter(Boolean).join('\n\n')
}

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? []
export const COPIED_WORDS = 8

/** Whether a record repeats a run of words from the text it was labeled from, in its locator, note or rule. */
export function copies(record: RuleRecord, text: string): boolean {
  const joined = ` ${words(text).join(' ')} `
  const own = words(JSON.stringify([record.locator, record.note ?? '', record.rule]))
  for (let i = 0; i + COPIED_WORDS <= own.length; i++) {
    if (joined.includes(` ${own.slice(i, i + COPIED_WORDS).join(' ')} `)) return true
  }
  return false
}

/** Compares the committed records with the downloaded text. Runs only where the sources are. */
export function verify(records: RuleRecord[], picked: Picked[]): string[] {
  const texts = new Map(picked.map((p) => [p.id, p]))
  const problems: string[] = []
  for (const record of records) {
    const found = texts.get(record.id)
    if (!found) problems.push(`${record.id}: not in the sample`)
    else if (found.sha256 !== record.sha256 || sha256(found.text) !== record.sha256) {
      problems.push(`${record.id}: the source text changed`)
    } else if (record.license !== OWN_WORK && copies(record, found.text)) {
      problems.push(`${record.id}: repeats ${COPIED_WORDS} words of the source text`)
    }
  }
  for (const p of picked) if (!records.some((r) => r.id === p.id)) problems.push(`${p.id}: sampled but not labeled`)
  return problems
}

export const REVIEW_SIZE = 30

/** A seeded draw of records no person has checked, with their source text, for the next review round. */
export function reviewSheet(seed: string, records: RuleRecord[], picked: Picked[], round = 1): string {
  const chosen = records
    .filter((record) => record.reviewed === false)
    .map((record) => ({ record, key: sha256(`review\n${seed}\n${record.id}`) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, REVIEW_SIZE)
  const entries = chosen.map(({ record }, index) => {
    const text = picked.find((p) => p.id === record.id)?.text ?? '(source text not found)'
    return [
      `## ${index + 1}. ${record.id}`,
      `Source: ${record.locator}`,
      ['```text', text, '```'].join('\n'),
      `**Rating: ${record.coverage}**${record.gaps.length ? `, gaps: ${record.gaps.join(', ')}` : ''}`,
      record.note ? `Note: ${record.note}` : '',
      ['```json', JSON.stringify(record.rule, null, 1), '```'].join('\n'),
      'Agree / disagree:',
    ].filter(Boolean).join('\n\n')
  })
  return [
    `# Spot-check, round ${round}: ${chosen.length} of ${records.length} records`,
    'The rubric and gap codes are in docs/object-model/rule-format.md. This file holds third-party text: do not commit it.',
    ...entries,
  ].join('\n\n') + '\n'
}
