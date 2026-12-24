// Buttons that turn an adventure into a Game (VTTER-72): "Play solo" for anyone on a solo-playable built-in
// adventure, "Create game" for a Game Master. Both make a private Game and open it. When the adventure's GameSet has
// settings for the GM to pick (VTTER-220), "Create game" asks for them first.
import { useState } from 'react'
import { gameSettingsOf, settingValues } from '../../api/src/game-settings.ts'
import { gamesApi } from './api/client.ts'
import type { AdventureRef } from './api/types.ts'
import { newGame } from './engine/game.ts'
import GameSettingFields from './GameSettingFields.tsx'
import { navigate } from './nav.ts'

export default function StartGame({ adventure, gameSet, title, canSolo, isGm, big, turnOnGm }: {
  adventure: AdventureRef; /** Absent means the default GameSet. */ gameSet?: string; title: string; canSolo: boolean; isGm: boolean
  /** Home's banner (VTTER-320): bigger buttons that say more. */
  big?: boolean
  /** For someone who isn't a Game Master yet: "Create game" shows too, and says that it turns this on. */
  turnOnGm?: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [settings, setSettings] = useState(() => settingValues({ solo: false }, gameSet))
  const hasSettings = gameSettingsOf(gameSet).length > 0
  const becomesGm = !isGm && !!turnOnGm
  const asks = hasSettings || becomesGm

  async function start(solo: boolean) {
    setBusy(true)
    setError(null)
    try {
      if (!solo && becomesGm) await turnOnGm()
      const id = crypto.randomUUID()
      await gamesApi.save(id, newGame(solo ? `${title} (solo)` : title, adventure, solo, solo || !hasSettings ? undefined : settings))
      navigate(`/games/${id}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const canRun = isGm || becomesGm
  if (!canSolo && !canRun) return null
  return (
    <>
      <span className="row-actions">
        {canSolo && <button type="button" className={big ? 'account-btn primary' : 'account-btn'} disabled={busy} onClick={() => void start(true)}>{big ? 'Play it alone now' : 'Play solo'}</button>}
        {canRun && <button type="button" className="account-btn" disabled={busy} aria-expanded={asks ? picking : undefined} onClick={() => (asks ? setPicking(!picking) : void start(false))}>{big ? 'Run it for friends' : 'Create game'}</button>}
      </span>
      {picking && (
        <form className="form" aria-label={`New Game: ${title}`} onSubmit={e => { e.preventDefault(); void start(false) }}>
          {becomesGm && <p>This makes you a Game Master, so you can invite players. You can turn it off in Settings.</p>}
          <GameSettingFields gameSet={gameSet} values={settings} disabled={busy} onChange={setSettings} />
          <div className="form-actions">
            <button type="submit" className="account-btn primary" disabled={busy}>Create</button>
            <button type="button" className="account-btn" disabled={busy} onClick={() => setPicking(false)}>Cancel</button>
          </div>
        </form>
      )}
      {error && <span className="notice error" role="alert">{error}</span>}
    </>
  )
}
