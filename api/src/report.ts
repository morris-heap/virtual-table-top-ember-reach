// Problem reports from the app's testers (VTTER-336). Pure: the store does the I/O. A report is written here and never sent
// back by any route: the project's owners read them with scripts/reports.ts.
import {
  appVersionOf, browserOf, isReportKind, pageOf, REPORT_LIMITS, screenOf, withoutPrivate, type ReportDraft,
} from '../../app/src/engine/report.ts'
import { fail, obj } from './sheet.ts'

/** A report as it is stored. `playerId` is the public one: the sender's Cognito id is never in it. */
export interface ReportRecord extends ReportDraft {
  playerId: string
  /** The Game's GameSet and its version, when it was sent from a Game the sender is in. */
  gameSet?: string
  gameSetVersion?: string
}

/** A POST body, checked and rebuilt field by field, so nothing else in it is kept. `sender` is taken out of the text too. */
export function parseReport(body: unknown, sender: string): ReportDraft {
  const b = obj(body, 'body')
  if (!isReportKind(b.kind)) fail('Say if it broke, was confusing or is an idea')
  if (typeof b.text !== 'string') fail('text must be a string')
  const text = b.text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, '').trim()
  if (text === '') fail('Say what happened')
  if (text.length > REPORT_LIMITS.textMax) fail(`A report can be at most ${REPORT_LIMITS.textMax} characters`)
  return {
    kind: b.kind,
    text: withoutPrivate(text.replaceAll(sender, '[id removed]')),
    page: pageOf(b.page),
    appVersion: appVersionOf(b.appVersion),
    browser: browserOf(b.browser),
    screen: screenOf(b.screen),
  }
}
