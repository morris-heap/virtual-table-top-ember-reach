// Report a problem (VTTER-336): a small form over the page, opened from the user menu, so it is on every signed-in screen and
// the table. The page under it stays mounted, so closing it is back to the same view. What the app fills in by itself is
// shown before it is sent, and is the page's address and never anything on the page.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { reportsApi } from './api/client.ts'
import { aboutOf, versionOf } from './engine/about.ts'
import { gameOfPage, pageOf, REPORT_KINDS, REPORT_LIMITS, type ReportDraft, type ReportKind } from './engine/report.ts'
import { showToast } from './engine/toast.ts'
import { useRoute } from './nav.ts'
import { storageKey } from './product.ts'

/** What is half written, for this visit: signing in again after a session ran out must not lose it. */
const draftKey = (account: string) => storageKey(`report.${account}`)
const readDraft = (account: string) => {
  try { return sessionStorage.getItem(draftKey(account)) ?? '' } catch { return '' }
}
const keepDraft = (account: string, text: string) => {
  try {
    if (text) sessionStorage.setItem(draftKey(account), text)
    else sessionStorage.removeItem(draftKey(account))
  } catch { /* Storage blocked: it stays only while the form is open. */ }
}

export default function ReportDialog({ account, gameSet, onClose }: { account: string; gameSet?: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [text, setText] = useState(() => readDraft(account))
  const [kind, setKind] = useState<ReportKind>('bug')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  useRoute() // The browser's Back button can change the page under the form.
  // A modal dialog keeps the focus inside, closes on Escape, and gives the focus back to what had it.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])

  const filled: Omit<ReportDraft, 'kind' | 'text'> = {
    page: pageOf(location.pathname),
    appVersion: __APP_VERSION__,
    browser: navigator.userAgent,
    screen: `${window.innerWidth} × ${window.innerHeight}`,
  }
  // The API reads it from the Game itself; this is the same answer, to show.
  const game = gameSet && gameOfPage(filled.page) ? `${aboutOf(gameSet).label} ${versionOf(gameSet) ?? ''}` : null

  function write(next: string) {
    setText(next)
    keepDraft(account, next)
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    if (sending || !text.trim()) return
    setSending(true)
    setError('')
    try {
      await reportsApi.send({ kind, text, ...filled })
      write('')
      showToast({ kind: 'success', title: 'Report sent. Thank you!' })
      dialog.current?.close()
    } catch (err) {
      const { message } = err as Error
      // Closed while it was sending: it is said where they are now, and the text waits in the form.
      if (!dialog.current?.open) { showToast({ kind: 'error', title: "Your report wasn't sent", body: `${message} Open Report a problem to try again.` }); return }
      setError(message)
      setSending(false)
    }
  }

  return (
    // No key pressed in here reaches the page: the map editor and the dice listen for some.
    <dialog ref={dialog} className="export-over" aria-labelledby={heading} onClose={onClose} onKeyDown={e => e.stopPropagation()}>
      <h2 id={heading}>Report a problem</h2>
      <form className="form" onSubmit={e => void send(e)}>
        <label className="field">
          <span>What happened?</span>
          <textarea rows={4} required maxLength={REPORT_LIMITS.textMax} value={text} readOnly={sending} onChange={e => write(e.target.value)} />
        </label>
        <fieldset className="report-kinds">
          <legend>What is it?</legend>
          {REPORT_KINDS.map(k => (
            <label key={k.id}><input type="radio" name={heading} checked={kind === k.id} onChange={() => setKind(k.id)} /> {k.label}</label>
          ))}
        </fieldset>
        <div className="report-sent">
          <b>Sent with it</b>
          <dl className="export-list">
            <div><dt>Page</dt><dd>{filled.page}</dd></div>
            {game && <div><dt>Game rules</dt><dd>{game}</dd></div>}
            <div><dt>App version</dt><dd>{filled.appVersion}</dd></div>
            <div><dt>Browser</dt><dd>{filled.browser}</dd></div>
            <div><dt>Screen</dt><dd>{filled.screen}</dd></div>
            <div><dt>From</dt><dd>Your player ID, and the time you send it</dd></div>
          </dl>
        </div>
        {error && <p className="notice error" role="alert">{error} What you wrote is still here.</p>}
        <div className="form-actions">
          <button type="submit" className="account-btn primary" disabled={sending || !text.trim()}>{sending ? 'Sending…' : 'Send'}</button>
          <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </form>
    </dialog>
  )
}
