// A plain editor for rows the guided editor has no control for, such as spells the player wrote. The columns are the
// GameSet's (data/gamesets/<id>/sheet.json), so this names no game's fields.
import type { Column, SheetField } from '../../../api/src/sheet-definition.ts'
import { blankRow, type Row } from '../engine/sheet.ts'

/** "toHit" as "To Hit". */
const label = (id: string) => id.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())

/** Whether the API's error is about `path`, or something inside it. */
const isAbout = (path: string, error: string) => [' ', '.', '['].some(end => error.startsWith(path + end))

function Hint({ path, error }: { path: string; error: string }) {
  return isAbout(path, error) ? <span className="notice error" id={`error-${path}`} role="alert">{error}</span> : null
}

function Cell({ column, path, value, change, error }: {
  column: Column; path: string; value: string | number; change: (value: string | number) => void; error: string
}) {
  const invalid = isAbout(path, error)
  const aria = { 'aria-invalid': invalid, 'aria-describedby': invalid ? `error-${path}` : undefined }
  return <label className="field"><span>{label(column.id)}</span>
    {column.type === 'int'
      ? <input type="number" value={Number.isNaN(value) ? '' : value} onChange={e => change(e.target.valueAsNumber)} {...aria} />
      : <textarea rows={2} value={value} onChange={e => change(e.target.value)} {...aria} />}
    <Hint path={path} error={error} />
  </label>
}

export function RowsField({ field, rows, change, error }: { field: SheetField; rows: Row[]; change: (rows: Row[]) => void; error: string }) {
  const name = label(field.id)
  return <fieldset><legend>{name}</legend>
    {rows.map((row, i) => {
      const path = `${field.id}[${i}]`
      return <div key={i} className="panel">
        <fieldset><legend>{name} {i + 1}</legend><div className="grid">
          {field.columns.map(c => <Cell key={c.id} column={c} path={`${path}.${c.id}`} value={row[c.id]} error={error}
            change={value => change(rows.map((old, j) => (j === i ? { ...old, [c.id]: value } : old)))} />)}
        </div></fieldset>
        <button type="button" className="account-btn" onClick={() => change(rows.filter((_, j) => j !== i))}>Remove {name} {i + 1}</button>
      </div>
    })}
    <button type="button" className="account-btn" onClick={() => change([...rows, blankRow(field.columns)])}>Add {name}</button>
    <Hint path={field.id} error={error} />
  </fieldset>
}
