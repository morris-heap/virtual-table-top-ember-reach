// The circled "?" help on the character sheet (docs/mockups/character-sheet-edit.html). The GameSet writes it (`help` in
// data/gamesets/<id>/screen.json, VTTER-255), tailored to the character, with a link to the matching section of its rulebook.
import { scopeOf, type CharacterSheet } from './sheet.ts'
import { sheetRules, type SheetRules } from './sheetScreen.ts'
import { say } from './sheetText.ts'

export interface Help {
  title: string
  /** "For your ...", when the character has chosen enough to tailor the text. */
  forLine?: string
  paragraphs: string[]
  /** An optional line of math, shown in monospace. */
  math?: string
  /** The section of the rulebook to read, by its address there. */
  rule?: { label: string; anchor: string }
}

/** Help for one topic of the GameSet's. The screen only names topics that exist (sheetScreen.ts checks). */
export function helpFor(topic: string, sheet: CharacterSheet, rules: SheetRules = sheetRules()): Help {
  const { help } = rules
  const t = help.topics[topic]
  const scope = scopeOf(sheet, rules)
  const [label, anchor] = [say(t.rule?.label, scope), say(t.rule?.anchor, scope)]
  return {
    title: t.title,
    forLine: t.for ? say(help.for, scope) ?? undefined : undefined,
    paragraphs: t.paragraphs.map(p => say(p, scope)).filter((p): p is string => Boolean(p)),
    math: say(t.math, scope) ?? undefined,
    rule: label && anchor ? { label, anchor } : undefined,
  }
}
