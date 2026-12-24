// What the GM picks for a whole Game (VTTER-220), such as who rolls when a foe attacks. The Game's GameSet lists the settings,
// their options and their words, so this page names none, and a GameSet with none shows nothing.
import { gameSettingsOf, type GameSetting, settingValues } from '../../api/src/game-settings.ts'
import type { Game } from './api/types.ts'

/** A picker for each setting. `note` says why those that can't change just now are locked: one that may change at any time never is. */
export default function GameSettingFields({ gameSet, values, disabled, note, onChange }: {
  gameSet?: string; values: Record<string, string>; disabled: boolean; note?: string; onChange: (values: Record<string, string>) => void
}) {
  const locked = (s: GameSetting) => (s.anyTime ? undefined : note)
  return gameSettingsOf(gameSet).map(s => (
    <label key={s.id} className="field">
      <span>{s.label}</span>
      <select value={values[s.id]} disabled={disabled || locked(s) !== undefined} onChange={e => onChange({ ...values, [s.id]: e.target.value })}>
        {s.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {(locked(s) ?? s.help) && <small className="muted">{locked(s) ?? s.help}</small>}
    </label>
  ))
}

/** What the Game's settings are, for every member to read. */
export function GameSettingLines({ game }: { game: Game }) {
  const values = settingValues(game, game.gameSet)
  return gameSettingsOf(game.gameSet).map(s => (
    <p key={s.id} className="muted">{s.label}: {s.options.find(o => o.id === values[s.id])?.label}</p>
  ))
}
