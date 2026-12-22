#!/usr/bin/env node
/**
 * Repo guardrails: the few CLAUDE.md invariants that are decidable from text
 * alone, and where missing one is expensive or confusing to debug.
 *
 * Deliberately narrow. Anything needing dataflow or intent (does this response
 * leak `ownerId`? do the rule numbers agree across five files?) stays in the
 * /security-check and /close-work skills, where a model can actually reason about it. A hook that
 * cries wolf gets switched off, and the real warnings go with it.
 *
 * Wired to PreToolUse (can block) and PostToolUse (warns only). The GameSet guard (tools/gameset-guard, locked rule
 * 2026-12-18) runs before an Edit or Write and blocks one that adds a game word or a game's /data file to shared code;
 * It also blocks an edit that adds a key to a shared data file (data/*.json, outside data/gamesets/): new game data goes
 * in the GameSet folder (tools/gameset-guard/data-keys.mjs, VTTER-256). CI runs the same checks on the whole repo.
 * Exit 2 blocks the call and shows stderr to the model; exit 0 allows it. A warning goes out as JSON `additionalContext`,
 * because the model never sees the stderr of a hook that exits 0.
 * Anything unrecognized, malformed or unexpected exits 0.
 */

const fs = require('fs');
const path = require('path');

function readPayload() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    return null;
  }
}

const SECRET_PATH =
  /(^|[\\/])(\.env(\.[A-Za-z0-9_-]+)?|settings\.local\.json|credentials\.json)$/i;

/** PreToolUse on Bash: stop what is cheaper to prevent than to undo. */
function checkBash(cmd, cwd) {
  const errs = [];

  // The Vitest trap in CLAUDE.md: a lowercase drive letter makes every test
  // file that imports a local module fail with a misleading error.
  const isVitest = /\b(vitest|npm\s+(run\s+)?test|npm\s+t)\b/.test(cmd);
  if (isVitest && /^[a-z]:[\\/]/.test(cwd || '')) {
    const fixed = String(cwd).replace(/^[a-z]:/, (c) => c.toUpperCase());
    errs.push(
      'Vitest run from a lowercase drive letter. Every test file that imports a ' +
        'local module will fail with "Cannot read properties of undefined ' +
        "(reading 'config')\" — a misleading error with an unrelated cause.\n" +
        `  cwd: ${cwd}\n  Re-run from: ${fixed}`
    );
  }

  // CLAUDE.md: no AWS keys in .env, GitHub or code. Keep it that way.
  if (/\bgit\s+(add|commit)\b/.test(cmd)) {
    for (const token of cmd.match(/[^\s'"]+/g) || []) {
      if (SECRET_PATH.test(token)) {
        errs.push(`Refusing to stage or commit a secrets file: ${token}`);
      }
    }
  }

  // Deploying a stateful stack without reading a diff first.
  if (/\bcdk\s+deploy\b/.test(cmd) && /\bEmberreach(Data|Auth)\b/.test(cmd)) {
    errs.push(
      'Deploying a stateful stack. CLAUDE.md: always `cdk diff` first and stop if ' +
        'anything says "replace" on the table or the user pool.\n' +
        '  Run `npm run diff` in infra/ first.'
    );
  }

  return errs;
}

/**
 * PostToolUse on Edit/Write: warn where a textual change has outsized blast
 * radius. Warnings rather than blocks, because each of these edits is
 * occasionally the correct thing to do and the model needs the reasoning.
 */
function checkEdit(filePath, input) {
  const warns = [];
  if (!filePath) return warns;

  const rel = String(filePath).replace(/\\/g, '/');
  const before = typeof input.old_string === 'string' ? input.old_string : '';
  const after =
    typeof input.new_string === 'string'
      ? input.new_string
      : typeof input.content === 'string'
        ? input.content
        : '';

  // Renaming a CDK construct id replaces the resource behind it.
  const STATEFUL = [
    {
      file: 'infra/lib/data-stack.ts',
      id: 'Characters',
      what: 'replaces the DynamoDB table, destroying its contents'
    },
    {
      file: 'infra/lib/auth-stack.ts',
      id: 'Users',
      what: 'replaces the user pool, deleting every account'
    }
  ];
  for (const s of STATEFUL) {
    if (rel.endsWith(s.file) && before.includes(`'${s.id}'`) && !after.includes(`'${s.id}'`)) {
      warns.push(
        `Construct id '${s.id}' looks renamed or removed in ${s.file}.\n` +
          `  CLAUDE.md: this ${s.what}.\n` +
          '  Run `npm run diff` in infra/ and confirm before any deploy.'
      );
    }
  }

  // Renaming a gsi1 key replaces the one shared index (ADR 0008).
  if (rel.includes('infra/lib/') && /gsi1(pk|sk)/.test(before) && !/gsi1(pk|sk)/.test(after)) {
    warns.push(
      'A `gsi1pk`/`gsi1sk` key looks renamed. api/CLAUDE.md and ADR 0008: `gsi1` is the ' +
        "table's one general-purpose index, and renaming its keys replaces the index."
    );
  }

  // Single-item reads are strongly consistent on purpose.
  if (/\bapi\/src\//.test(rel) && /ConsistentRead/.test(before) && !/ConsistentRead/.test(after)) {
    warns.push(
      '`ConsistentRead` looks removed. api/CLAUDE.md: single-character reads are strongly ' +
        'consistent so a read right after a save or delete is fresh. Keep it.'
    );
  }

  if (SECRET_PATH.test(rel)) {
    warns.push(
      `Writing ${rel}. Keep it out of git: confirm \`git check-ignore -v\` covers it.`
    );
  }

  return warns;
}

/**
 * The checkout a file is in: the nearest folder above it with a `.git`. CLAUDE_PROJECT_DIR stays on the folder the
 * session started in after it enters a worktree, so a path measured from there would put every worktree file out of scope.
 */
function checkoutOf(abs) {
  for (let dir = path.dirname(abs); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/**
 * PreToolUse on Edit/Write: block a change that makes shared code name a game (locked rule 2026-12-18, VTTER-249).
 * Only what the edit adds counts: a word already in the replaced text, or listed for the file in allow.json, passes.
 */
async function checkGameSet(filePath, input, cwd) {
  if (!filePath) return [];
  const start = process.env.CLAUDE_PROJECT_DIR || cwd || process.cwd();
  const abs = path.resolve(cwd || start, String(filePath));
  const root = checkoutOf(abs) || start;
  const url = require('url').pathToFileURL(path.join(root, 'tools/gameset-guard/guard.mjs')).href;
  let g;
  try {
    g = await import(url);
  } catch {
    return [];
  }
  const rel = g.relPath(abs, root);
  if (rel === 'tools/gameset-guard/allow.json') {
    return [
      'tools/gameset-guard/allow.json only shrinks, and only through `node tools/gameset-guard/check.mjs --prune`.\n  ' + g.RULE
    ];
  }
  if (rel === 'tools/gameset-guard/data-keys.json') {
    return [
      'tools/gameset-guard/data-keys.json only shrinks, and only through `node tools/gameset-guard/check.mjs --prune`.'
    ];
  }
  const d = await importData(root);
  if (d && d.sharedData(rel)) return checkSharedData(d, rel, input, root);
  if (!g.inScope(rel)) return [];
  const pairs = Array.isArray(input.edits)
    ? input.edits.map((e) => [e.old_string || '', e.new_string || ''])
    : [[input.old_string || '', typeof input.new_string === 'string' ? input.new_string : input.content || '']];
  const allow = g.readAllow();
  const words = g.gameWords(root).map((w) => w.word);
  const files = g.gameSets(root).flatMap((s) => s.data);
  const ids = g.gameIds(root);
  const found = { words: new Set(), data: new Set() };
  for (const [before, after] of pairs) {
    const o = g.offences(rel, after, allow, words, files, ids, g.commonIn(root));
    const had = { words: [...g.wordsIn(before, words), ...g.idsIn(before, ids)], data: g.dataIn(before, files) };
    o.words.filter((w) => !had.words.includes(w)).forEach((w) => found.words.add(w));
    o.data.filter((f) => !had.data.includes(f)).forEach((f) => found.data.add(f));
  }
  if (!found.words.size && !found.data.size) return [];
  const what = [...[...found.words].map((w) => `"${w}"`), ...[...found.data].map((f) => `data/${f}`)].join(', ');
  return [`${rel} would name ${what}.\n  ${g.RULE}`];
}

async function importData(root) {
  const url = require('url').pathToFileURL(path.join(root, 'tools/gameset-guard/data-keys.mjs')).href;
  try {
    return await import(url);
  } catch {
    return null;
  }
}

/**
 * The file a Write, Edit or MultiEdit would leave behind, or null when it can't be worked out (the hook then lets the
 * edit through and CI checks it).
 */
function afterEdit(abs, input) {
  if (typeof input.content === 'string' && !Array.isArray(input.edits) && input.old_string === undefined) return input.content;
  let text;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
  const edits = Array.isArray(input.edits) ? input.edits : [input];
  for (const e of edits) {
    const from = e.old_string || '';
    const to = typeof e.new_string === 'string' ? e.new_string : '';
    if (!from || !text.includes(from)) return null;
    text = e.replace_all ? text.split(from).join(to) : text.replace(from, () => to);
  }
  return text;
}

/** Block an edit that adds a key to a shared data file. A key already there (in the file or data-keys.json) passes. */
function checkSharedData(d, rel, input, root) {
  const abs = path.resolve(root, rel);
  const after = afterEdit(abs, input);
  if (after === null) return [];
  const file = rel.slice('data/'.length);
  let before = [];
  try {
    before = d.addedKeys(file, fs.readFileSync(abs, 'utf8'), d.readDataKeys());
  } catch {
    // a new file: every key is new
  }
  const added = d.addedKeys(file, after, d.readDataKeys()).filter((k) => !before.includes(k));
  if (!added.length) return [];
  return [`${rel} would gain ${added.map((k) => `"${k}"`).join(', ')}.\n  ${d.DATA_RULE}`];
}

async function main() {
  const payload = readPayload();
  if (!payload) process.exit(0);

  const tool = payload.tool_name || payload.tool || '';
  const input = payload.tool_input || {};
  const event = payload.hook_event_name || '';
  const isPre = event === 'PreToolUse' || event === '';

  let blocking = [];
  let warnings = [];

  if (tool === 'Bash') {
    if (isPre) blocking = checkBash(String(input.command || ''), payload.cwd || process.cwd());
  } else if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') {
    if (isPre) blocking = await checkGameSet(input.file_path, input, payload.cwd);
    else warnings = checkEdit(input.file_path, input);
  }

  if (blocking.length) {
    console.error('[guardrail] ' + blocking.join('\n[guardrail] '));
    process.exit(2);
  }
  if (warnings.length) {
    const additionalContext = '[guardrail] ' + warnings.join('\n[guardrail] ');
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext } }));
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('[guardrail] skipped:', err && err.message);
  process.exit(0);
});
