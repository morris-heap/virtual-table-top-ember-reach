// The Claude hooks (.claude/settings.json, .claude/hooks/) fire on the tools they name, block what they should in the main
// checkout and in a worktree, and send warnings where Claude sees them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT, gameWords } from './guard.mjs'

const HOOK = join(ROOT, '.claude/hooks/guardrails.js')
const { hooks } = JSON.parse(readFileSync(join(ROOT, '.claude/settings.json'), 'utf8'))
const run = (payload, project = ROOT) => spawnSync(process.execPath, [HOOK], {
  input: JSON.stringify(payload), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: project },
})
const write = (file_path, content) => ({ hook_event_name: 'PreToolUse', tool_name: 'Write', cwd: ROOT, tool_input: { file_path, content } })
const word = gameWords().map((w) => w.word).find((w) => /^[a-z]{5,}$/i.test(w))

test('each matcher is a plain list of tool names, so it never matches every tool', () => {
  for (const group of Object.values(hooks).flat()) assert.match(group.matcher, /^[A-Za-z]+(\|[A-Za-z]+)*$/)
})

test('a game word in shared code is blocked, and other code is not', () => {
  assert.equal(run(write(join(ROOT, 'app/src/engine/zz.ts'), `export const ${word} = 1`)).status, 2)
  assert.equal(run(write(join(ROOT, 'app/src/engine/zz.ts'), 'export const x = 1')).status, 0)
})

test('it is blocked in a worktree too, where CLAUDE_PROJECT_DIR stays on the main checkout', () => {
  const main = mkdtempSync(join(tmpdir(), 'hooks-'))
  try {
    const wt = join(main, '.claude/worktrees/x')
    for (const dir of ['data', 'tools/gameset-guard']) cpSync(join(ROOT, dir), join(wt, dir), { recursive: true })
    mkdirSync(join(main, '.git'))
    writeFileSync(join(wt, '.git'), 'gitdir: elsewhere')
    assert.equal(run(write(join(wt, 'app/src/engine/zz.ts'), `export const ${word} = 1`), main).status, 2)
  } finally {
    rmSync(main, { recursive: true, force: true })
  }
})

test('a warning reaches Claude as additionalContext', () => {
  const r = run({
    hook_event_name: 'PostToolUse', tool_name: 'Edit', cwd: ROOT,
    tool_input: { file_path: join(ROOT, 'api/src/store.ts'), old_string: 'ConsistentRead: true', new_string: '' },
  })
  assert.equal(r.status, 0)
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /ConsistentRead/)
})
