// Runs one version of the whole app on this machine: a throwaway database, the API, made-up data, and the built app in
// front of them. Nothing here reaches the live site, AWS or Cognito.
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startDb, TABLE } from './db.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const TSX = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href
const STEADY = pathToFileURL(join(HERE, 'steady.mjs')).href
const ROOM = pathToFileURL(join(HERE, 'room.mjs')).href
const API = '/_api'
/** The address every version is seen at. The browser is told which port it really is (capture.mjs). */
const SITE = 'http://screens.localhost'

const given = new Set()
/** A free port below the ones the system hands out itself, so nothing takes it before its server starts. */
async function freePort() {
  for (;;) {
    const port = 20000 + Math.floor(Math.random() * 10000)
    if (given.has(port)) continue
    given.add(port)
    const free = await new Promise(ok => {
      const s = createServer().once('error', () => ok(false)).listen(port, '127.0.0.1', () => s.close(() => ok(true)))
    })
    if (free) return port
  }
}

/** Runs a command to its end and returns what it printed. Fails with that output. */
function run(args, options) {
  return new Promise((ok, no) => {
    const child = spawn(process.execPath, args, options)
    let out = '', err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('error', no)
    child.on('exit', code => (code === 0 ? ok(out) : no(new Error(`${args.at(0)} failed:\n${err || out}`))))
  })
}

/** Starts the version of the app in `root`. `work` is where its build goes. */
export async function startStack(root, work) {
  const appPort = await freePort()
  const apiPort = await freePort()
  const vite = await import(pathToFileURL(join(root, 'app/node_modules/vite/dist/node/index.js')).href)
  const app = join(root, 'app')
  const outDir = join(work, 'dist')
  const stops = []
  const stop = async () => { for (const s of stops.reverse()) await s() }

  try {
    const build = run([join(app, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'],
      { cwd: app, env: { ...process.env, VITE_API_URL: SITE + API, WORKERS_CI_COMMIT_SHA: 'screens' } })

    const db = await startDb(root)
    stops.push(() => db.stop())
    // Nothing from the real AWS set-up reaches the API: the address, the keys and the profile are all replaced.
    const env = {
      ...process.env, PORT: String(apiPort), TABLE_NAME: TABLE, AWS_ENDPOINT_URL_DYNAMODB: db.url, AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'none', AWS_SECRET_ACCESS_KEY: 'none', AWS_SESSION_TOKEN: '', AWS_PROFILE: '', PORTRAIT_BUCKET: '', SCREENS_TICK_MS: '1',
      SCREENS_GAME_LIMITS: pathToFileURL(join(root, 'data/game.json')).href,
    }
    const api = spawn(process.execPath, ['--import', STEADY, '--import', TSX, '--import', ROOM, join(root, 'api/src/dev.ts')], { cwd: HERE, env })
    stops.push(() => { api.kill() })
    let said = ''
    for (const s of [api.stdout, api.stderr]) s.on('data', d => { said += d })
    const url = `http://127.0.0.1:${apiPort}`
    for (let tries = 0; ; tries++) {
      if (await fetch(`${url}/health`).then(r => r.ok, () => false)) break
      if (api.exitCode !== null || tries > 100) throw new Error(`The API didn't start:\n${said}`)
      await new Promise(ok => setTimeout(ok, 100))
    }
    const ids = JSON.parse(await run(['--import', TSX, join(HERE, 'seed.mjs'), root, url], { cwd: HERE }))

    await build
    const server = await vite.preview({
      root: app, configFile: false, logLevel: 'error', build: { outDir },
      preview: { port: appPort, strictPort: true, host: '127.0.0.1', proxy: { [API]: { target: url, rewrite: p => p.slice(API.length) } } },
    })
    stops.push(() => server.close())
    return { site: SITE, api: SITE + API, portraits: `${url}/_portraits/`, port: appPort, ids, stop }
  } catch (err) {
    await stop()
    throw err
  }
}
