// What every part of the sheet's editor is given, and a labelled control with its help (SheetEdit.tsx, EquipmentEdit.tsx).
import { useId, type ReactNode } from 'react'
import type { CharacterSheet } from '../engine/sheet.ts'
import type { SheetRules } from '../engine/sheetScreen.ts'
import type { Scope } from '../engine/sheetText.ts'
import Help from './Help.tsx'

export type Change = (next: CharacterSheet) => void
export interface Editing { sheet: CharacterSheet; change: Change; rules: SheetRules; scope: Scope; guided: boolean; error: string }

/** A labelled control with its help button beside the label. `id` is for a control a creation step leads to. */
export function F({ label, topic, at, className, id: fixed, children }: {
  label: string; topic?: string; at: Editing; className?: string; id?: string; children: (id: string) => ReactNode
}) {
  const generated = useId()
  const id = fixed ? `cs-${fixed}` : generated
  return (
    <div className={`cs-f${className ? ` ${className}` : ''}`}>
      <div className="cs-flabel"><label htmlFor={id}>{label}</label>{topic && <Help topic={topic} sheet={at.sheet} label={label} rules={at.rules} />}</div>
      {children(id)}
    </div>
  )
}
