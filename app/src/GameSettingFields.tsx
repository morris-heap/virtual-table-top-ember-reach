// What the GM picks for a whole Game (VTTER-220), such as who rolls when a foe attacks. The Game's GameSet lists the settings,
// their options and their words, so this page names none, and a GameSet with none shows nothing.
import { gameSettingsOf, settingValues } from '../../api/src/game-settings.ts'
import type { Game } from './api/types.ts'

/** A picker for each setting. `note` says why they can't be changed now. */
export default function GameSettingFields({ gameSet, values, disabled, note, onChange }: {
  gameSet?: string; values: Record<string, string>; disabled: boolean; note?: string; onChange: (values: Record<string, string>) => void
}) {
  return gameSettingsOf(gameSet).map(s => (
    <label key={s.id} className="field">
      <span>{s.label}</span>
      <select value={values[s.id]} disabled={disabled} onChange={e => onChange({ ...values, [s.id]: e.target.value })}>
        {s.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {(note ?? s.help) && <small className="muted">{note ?? s.help}</small>}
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
