// What the GM picks for a whole Game (VTTER-220): read from the GameSet, held to its options, and only ever the GM's.
import { afterEach, describe, expect, it } from 'vitest'
import { gameSettingsOf, parseSettings, readSettingsDefinition, registerGameSettings, settingNumbers, settingValues } from '../src/game-settings.ts'

const MADE_UP = {
  pace: { label: 'Pace', default: 'slow', options: { slow: 'Slow', fast: 'Fast' } },
  tone: { label: 'Tone', help: 'How it feels.', default: 'calm', options: { calm: 'Calm', grim: 'Grim' } },
}
let undo = () => {}
afterEach(() => undo())
const register = () => { undo = registerGameSettings('tidefall', MADE_UP) }

describe('a GameSet\'s settings', () => {
  it('come from any GameSet, and one that lists none has none', () => {
    register()
    expect(gameSettingsOf('tidefall').map(s => s.id)).toEqual(['pace', 'tone'])
    expect(gameSettingsOf('fissionbreak')).toEqual([])
    expect(settingValues({ solo: false, settings: { pace: 'fast' } }, 'fissionbreak')).toEqual({})
    expect(settingNumbers({ pace: 'fast' }, {}, 'tidefall')).toEqual([])
  })

  it.each([
    [{ pace: { ...MADE_UP.pace, default: 'gone' } }, /default/],
    [{ pace: { ...MADE_UP.pace, options: {} } }, /needs options/],
    [{ pace: { ...MADE_UP.pace, label: '' } }, /label/],
    [{ pace: { ...MADE_UP.pace, shows: { gone: [] } } }, /shows/],
    [{ pace: { ...MADE_UP.pace, extra: 1 } }, /unknown key/],
    [{ 'bad id': MADE_UP.pace }, /bad id/],
  ])('are refused when shared code could not use them: %j', (raw, why) => {
    expect(() => readSettingsDefinition(raw)).toThrow(why)
  })
})

describe('a Game\'s settings', () => {
  it('start at the defaults, and fall back to them for an option that is gone', () => {
    register()
    expect(settingValues({ solo: false }, 'tidefall')).toEqual({ pace: 'slow', tone: 'calm' })
    expect(settingValues({ solo: false, settings: { pace: 'gone', tone: 'grim' } }, 'tidefall')).toEqual({ pace: 'slow', tone: 'grim' })
  })

  it('are the defaults with no GM', () => {
    register()
    expect(settingValues({ solo: true, settings: { pace: 'fast' } }, 'tidefall')).toEqual({ pace: 'slow', tone: 'calm' })
    expect(parseSettings({ pace: 'fast' }, { solo: true }, 'tidefall')).toEqual({ pace: 'slow', tone: 'calm' })
  })

  it('keep what a save leaves out, and take only what the GameSet allows', () => {
    register()
    const now = { solo: false, settings: { pace: 'fast' } }
    expect(parseSettings(undefined, now, 'tidefall')).toEqual({ pace: 'fast', tone: 'calm' })
    expect(parseSettings({ tone: 'grim' }, now, 'tidefall')).toEqual({ pace: 'fast', tone: 'grim' })
    for (const bad of [{ pace: 'gone' }, { pace: 1 }, { other: 'slow' }, { toString: 'slow' }, 'fast', []]) {
      expect(() => parseSettings(bad, now, 'tidefall'), JSON.stringify(bad)).toThrow()
    }
  })
})
