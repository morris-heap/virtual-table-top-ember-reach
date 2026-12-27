// The Export button on the Mythos, Saga and adventure editors (VTTER-324), and the box it opens: what goes in the file, what
// can't, and that it holds the GM's secrets, before anything is downloaded. The code that reads and packs loads when it opens.
import { useEffect, useRef, useState } from 'react'
import type { Story } from './engine/storyPackage.ts'
import type { StoryStart } from './storyExport.ts'

type Ready = { status: 'ready'; story: Story; missing: string[]; url: string; file: string }
type State = { status: 'working'; step: string } | { status: 'failed'; problems: string[] } | Ready

const WHAT = { mythos: 'this Mythos', saga: 'this Saga', adventure: 'this adventure' }

/** Everything in the file by name, one line for each sort of thing. */
function contentsOf({ mythos, sagas, adventures, maps }: Story): { label: string; text: string }[] {
  const count = (list: { bytes: unknown }[]) => list.filter(x => x.bytes).length
  const images = adventures.reduce((n, a) => n + count(a.images), 0)
  const portraits = adventures.reduce((n, a) => n + count(a.portraits), 0)
  return [
    { label: 'Mythos', text: mythos?.draft.title ?? '' },
    { label: 'Sagas', text: sagas.map(s => s.title).join(', ') },
    { label: 'Adventures', text: adventures.map(a => a.draft.title).join(', ') },
    { label: 'Maps', text: maps.map(m => m.name).join(', ') },
    { label: 'Scene images', text: images ? String(images) : '' },
    { label: 'Portraits', text: portraits ? String(portraits) : '' },
  ].filter(x => x.text)
}

const usesBuiltIns = (story: Story) => story.sagas.some(s => s.adventures.some(a => a.source === 'builtin'))
  || story.adventures.some(a => a.draft.scenes.some(s => s.stage.kind === 'map' && s.stage.map.source === 'builtin'))

function Contents({ story, missing, kind }: { story: Story; missing: string[]; kind: StoryStart['kind'] }) {
  return (
    <>
      <dl className="export-list">
        {contentsOf(story).map(x => <div key={x.label}><dt>{x.label}</dt><dd>{x.text}</dd></div>)}
      </dl>
      {usesBuiltIns(story) && <p className="muted">Built-in adventures and maps are only named in it, because every copy of the app has them.</p>}
      {kind === 'mythos' && <p className="muted">An adventure in no Saga, or a map no scene uses, isn't part of it. You can export an adventure by itself from its own page.</p>}
      {story.leftOut.length > 0 && (
        <div className="notice warn" role="note">
          <b>Deleted, so not in the file:</b>
          <ul>{story.leftOut.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      {missing.length > 0 && (
        <div className="notice error" role="alert">
          <b>Couldn't be fetched, so not in the file:</b>
          <ul>{missing.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      <p className="notice warn"><b>This file holds your GM notes and secrets.</b> Anyone you give it to can read them.</p>
    </>
  )
}

function ExportDialog({ start, onClose }: { start: StoryStart; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState<State>({ status: 'working', step: 'Loading what goes in…' })
  const [attempt, setAttempt] = useState(0)
  const { kind, id } = start
  // A modal dialog keeps the focus inside, closes on Escape, and gives the focus back to what opened it.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])

  useEffect(() => {
    const stop = new AbortController()
    let url = ''
    const show = (next: State) => { if (!stop.signal.aborted) setState(next) }
    async function run() {
      show({ status: 'working', step: 'Loading what goes in…' })
      try {
        const [{ gatherStory, packStory }, { fileName, missingImages }] = await Promise.all([import('./storyExport.ts'), import('./engine/storyPackage.ts')])
        const story = await gatherStory({ kind, id }, stop.signal, step => show({ status: 'working', step }))
        const bytes = await packStory(story)
        if (stop.signal.aborted) return
        url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }))
        show({ status: 'ready', story, missing: missingImages(story), url, file: fileName(story) })
      } catch (e) {
        const { message, problems } = e as Error & { problems?: string[] }
        show({ status: 'failed', problems: problems ?? [message] })
      }
    }
    void run()
    return () => {
      stop.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [kind, id, attempt])

  const again = <button type="button" className="account-btn" onClick={() => setAttempt(n => n + 1)}>Try again</button>
  return (
    <dialog ref={dialog} className="export-over" aria-label={`Export ${WHAT[kind]}`} onClose={onClose}>
      <h2>Export {WHAT[kind]}</h2>
      <p className="muted">One file to keep as a backup, move or give to someone. It holds what you last saved.</p>
      {state.status === 'working' && <p role="status">{state.step}</p>}
      {state.status === 'failed' && (
        <div className="notice error" role="alert">
          <b>It couldn't be exported:</b>
          <ul>{state.problems.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </div>
      )}
      {state.status === 'ready' && <Contents story={state.story} missing={state.missing} kind={kind} />}
      <div className="form-actions">
        {state.status === 'ready' && <a className="account-btn primary" href={state.url} download={state.file}>{state.missing.length ? 'Download without them' : 'Download'}</a>}
        {(state.status === 'failed' || (state.status === 'ready' && state.missing.length > 0)) && again}
        <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  )
}

/** Only for something of your own that is saved: the editors are the only pages that show it. */
export default function ExportStory({ kind, id }: StoryStart) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="account-btn" onClick={() => setOpen(true)}>Export</button>
      {open && <ExportDialog start={{ kind, id }} onClose={() => setOpen(false)} />}
    </>
  )
}
