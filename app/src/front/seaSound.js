// Music and sea sounds. Four parts of one tune run in step, and the scroll fades between them; the sea does the same.
// Nothing loads or plays until the visitor turns the sound on.
const LEAD = 0.25,
  clamp = x => Math.min(1, Math.max(0, x)),
  ramp = (a, b, x) => clamp((x - a) / (b - a)),
  hump = (a, b, c, d, x) => Math.min(ramp(a, b, x), 1 - ramp(c, d, x))
const LOOPS = {
  // file: [length in seconds, loudness, how much of it at scene clock T]
  m_surface: [60, 0.85, T => 1 - ramp(2, 3.1, T)],
  m_fall: [60, 0.9, T => hump(2.1, 3.2, 5.55, 5.9, T)],
  m_deep: [60, 1, T => hump(5.7, 6.6, 9, 9.8, T)],
  m_table: [60, 0.8, T => ramp(9.1, 9.9, T)],
  s_waves: [36, 1, T => 1 - ramp(2, 3, T)],
  s_roar: [32, 0.95, T => hump(1.2, 3, 5.6, 5.95, T)],
  s_under: [36, 0.9, T => ramp(5.6, 6.2, T)],
}
const ART_AT = `${import.meta.env.BASE_URL}landing/sea-dive/`

export function createSound() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)(),
    master = ctx.createGain(),
    muffle = ctx.createBiquadFilter(),
    squeeze = ctx.createDynamicsCompressor(),
    parts = {},
    shots = {},
    t0 = ctx.currentTime + 0.1
  let T = 0,
    on = false,
    called = -99
  muffle.type = 'lowpass'
  muffle.frequency.value = 20000
  muffle.Q.value = 0.4
  squeeze.threshold.value = -14
  squeeze.ratio.value = 3
  master.gain.value = 0
  muffle.connect(squeeze).connect(master).connect(ctx.destination)
  const load = async n => {
    const r = await fetch(`${ART_AT}${n}.mp3`)
    if (!r.ok) throw new Error(n + ' ' + r.status)
    return ctx.decodeAudioData(await r.arrayBuffer())
  }
  async function loop(n) {
    const [len, vol, at] = LOOPS[n],
      b = await load(n)
    if (ctx.state === 'closed') return
    const s = ctx.createBufferSource(),
      g = ctx.createGain()
    s.buffer = b
    s.loop = true
    s.loopStart = LEAD
    s.loopEnd = LEAD + len
    g.gain.value = 0
    s.connect(g).connect(muffle)
    const now = Math.max(ctx.currentTime + 0.03, t0)
    s.start(now, LEAD + ((now - t0) % len))
    parts[n] = { g, vol, at }
    mix(0.6)
  }
  function mix(k = 0.12) {
    for (const p of Object.values(parts)) p.g.gain.setTargetAtTime(p.vol * Math.sin((p.at(T) * Math.PI) / 2), ctx.currentTime, k)
  }
  function shot(n, vol) {
    if (!shots[n]) return
    const s = ctx.createBufferSource(),
      g = ctx.createGain()
    s.buffer = shots[n]
    g.gain.value = vol
    s.connect(g).connect(squeeze)
    s.start()
  }
  function hear() {
    if (ctx.state === 'closed') return
    const go = on && !document.hidden
    if (go) ctx.resume()
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setTargetAtTime(go ? 0.8 : 0, ctx.currentTime, go ? 0.4 : 0.08)
    if (!go)
      setTimeout(() => {
        if (ctx.state !== 'closed' && (!on || document.hidden)) ctx.suspend()
      }, 500)
  }
  document.addEventListener('visibilitychange', hear)
  const ready = async () => {
    const near = Object.keys(LOOPS).sort((a, b) => LOOPS[b][2](T) - LOOPS[a][2](T)),
      fine = p =>
        p.then(
          () => 1,
          e => (console.warn('A sound did not load:', e.message), 0),
        )
    let n = 0
    for (const f of near) n += await fine(loop(f))
    for (const f of ['s_splash', 's_call'])
      await fine(
        load(f).then(b => {
          shots[f] = b
        }),
      )
    return n
  }
  let started = null
  return {
    toggle() {
      on = !on
      hear()
      started ||= ready()
      return on
    },
    get on() {
      return on
    },
    stop() {
      on = false
      document.removeEventListener('visibilitychange', hear)
      ctx.close()
    },
    at(next) {
      // called every frame with the scene clock
      if (Math.abs(next - T) < 0.0005) return
      const was = T
      T = next
      if (!on) return
      mix()
      if (was < 5.74 && T >= 5.74) {
        shot('s_splash', 0.9)
        const f = muffle.frequency,
          c = ctx.currentTime
        f.cancelScheduledValues(c)
        f.setValueAtTime(700, c)
        f.exponentialRampToValueAtTime(20000, c + 3.5)
      }
      if (((was < 6.5 && T >= 6.5) || (was > 7.4 && T <= 7.4)) && ctx.currentTime - called > 14) {
        called = ctx.currentTime
        shot('s_call', 0.8)
      }
    },
  }
}
