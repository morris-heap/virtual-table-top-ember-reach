/** Counts for the labeled set, the no-copy check and the spot-check sheet. */
import { COVERAGE, GAPS, type Gap, type Rating, type RuleRecord } from './records.ts'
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
  const reviewed = records.filter((r) => r.reviewed)
  const disagreed = reviewed.filter((r) => r.reviewed === 'disagree').length
  return [
    section('Round 1: the format as first drafted', draftRating),
    section('Round 2: the format as changed', (r) => r),
    '## Spot-check',
    reviewed.length
      ? `${reviewed.length} records checked by a person. They disagreed with ${disagreed} (${percent(disagreed, reviewed.length)}).`
      : 'No record has been checked by a person.',
  ].join('\n\n') + '\n'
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
    } else if (record.sourceId !== 'emberreach' && copies(record, found.text)) {
      problems.push(`${record.id}: repeats ${COPIED_WORDS} words of the source text`)
    }
  }
  for (const p of picked) if (!records.some((r) => r.id === p.id)) problems.push(`${p.id}: sampled but not labeled`)
  return problems
}

export const REVIEW_SIZE = 30

export function reviewSheet(seed: string, records: RuleRecord[], picked: Picked[]): string {
  const chosen = records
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
    `# Spot-check: ${chosen.length} of ${records.length} records`,
    'The rubric and gap codes are in docs/object-model/rule-format.md. This file holds third-party text: do not commit it.',
    ...entries,
  ].join('\n\n') + '\n'
}
