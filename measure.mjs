// node measure.mjs <page.html> <out-prefix> [expected group word, e.g. Topics]
// Opens the page in a private headless Chrome (own profile, own PID, hard timeout) and reports
// load time, CPU, heap and console errors, plus screenshots: at start (motion on), paused, and after a hover + zoom.
// Exits 1 when a check fails: the canvas still at start, CPU used while paused, blank canvas while paused or after
// fullscreen, no redraw on input, Play not animating, console errors.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [page, out, expectGroups] = process.argv.slice(2)
if (!page || !out) { console.error('usage: node measure.mjs <page.html> <out-prefix>'); process.exit(2) }
const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'measure-chrome-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1600,1000',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank',
], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const done = code => { try { chrome.kill('SIGTERM') } catch {} ; setTimeout(() => { rmSync(profile, { recursive: true, force: true }); process.exit(code) }, 500) }
setTimeout(() => { console.error('timeout after 90 s'); done(1) }, 90_000)

let port
for (let i = 0; i < 100 && !port; i++) {
  const f = join(profile, 'DevToolsActivePort')
  if (existsSync(f)) port = Number(readFileSync(f, 'utf8').split('\n')[0])
  else await sleep(100)
}
if (!port) { console.error('Chrome did not start'); done(1) }

const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise(r => ws.addEventListener('open', r, { once: true }))
let seq = 0
const waiting = new Map(), errors = []
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data)
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '))
})
const send = (method, params = {}) => new Promise((r, j) => {
  const id = ++seq
  waiting.set(id, m => (m.error ? j(new Error(method + ': ' + m.error.message)) : r(m.result)))
  ws.send(JSON.stringify({ id, method, params }))
})
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value
const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]))
const shot = async name => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}-${name}.png`, Buffer.from(data, 'base64')); return data }
const busy = async ms => { const a = await metrics(); await sleep(ms); const b = await metrics(); return Math.round(((b.TaskDuration - a.TaskDuration) / (ms / 1000)) * 1000) }

await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable')
const t0 = Date.now()
await send('Page.navigate', { url: pathToFileURL(resolve(page)).href })
for (let i = 0; i < 300; i++) { if (await evaluate("document.readyState === 'complete' && !!document.querySelector('canvas')")) break; await sleep(50) }
const loadMs = Date.now() - t0
// samples that differ from the background corner pixel: 0 means a blank canvas
const drawnExpr = `(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (Math.abs(d[i] - d[0]) + Math.abs(d[i+1] - d[1]) + Math.abs(d[i+2] - d[2]) > 30) n++; return n })()`
// a hash of every canvas pixel; two hashes a moment apart differ while the field drifts, at any graph size
const frameExpr = `(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619); return h >>> 0 })()`
const moves = async () => { const a = await evaluate(frameExpr); await sleep(800); return a !== (await evaluate(frameExpr)) }
const clickButton = label => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '${label}'); if (b) b.click(); return !!b })()`)
await sleep(3000)
const cpuAtStart = await busy(3000)
const movingAtStart = await moves()
await shot('start')
const stats = await evaluate("[...document.querySelectorAll('.gc-stat')].map(e => e.textContent).join(' · ')")
// the sidebar's markup as a hash: two builds that draw the same list give the same hash
const sidebar = createHash('sha256').update(await evaluate("document.querySelector('.gc-side').outerHTML")).digest('hex').slice(0, 16)
const sections = await evaluate("[...document.querySelectorAll('.gc-group')].map(e => e.textContent)")
const terms = await evaluate("({ header: [...document.querySelectorAll('.gc-sec')].map(e => e.textContent).pop() || '', search: document.querySelector('.gc-search input')?.placeholder || '' })")
const pauseFound = await clickButton('Pause'); await sleep(500)
const cpuPaused = await busy(5000)
const drawnPaused = await evaluate(drawnExpr)
const idle = await shot('paused')
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 950, y: 500 })
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 950, y: 500, deltaX: 0, deltaY: -400 })
await sleep(1500)
const after = await shot('after')
await sleep(2000)
const cpuPausedAfterInput = await busy(5000)
const fsIn = await clickButton('Fullscreen'); await sleep(600)
const drawnAfterFullscreen = await evaluate(drawnExpr)
const fsOut = await clickButton('Exit'); await sleep(600)
const drawnAfterExit = await evaluate(drawnExpr)
const playFound = await clickButton('Play'); await sleep(300)
const cpuWhilePlaying = await busy(2000)
const movingWhilePlaying = await moves()
const m = await metrics()
const checks = {
  motionOnAtStart: movingAtStart, pauseIdles: pauseFound && cpuPaused < 20 && cpuPausedAfterInput < 20,
  drawnWhilePaused: drawnPaused > 0, changedOnInput: idle !== after,
  fullscreenDrawn: fsIn && fsOut && drawnAfterFullscreen > 0 && drawnAfterExit > 0,
  playAnimates: playFound && movingWhilePlaying, noErrors: errors.length === 0,
  ...(expectGroups ? { termsShown: terms.header.startsWith(expectGroups) } : {}),
}
const failed = Object.keys(checks).filter(k => !checks[k])
console.log(JSON.stringify({
  page, bytes: readFileSync(page).length, loadMs, heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1), domNodes: m.Nodes,
  cpuMsPerSec: { atStart: cpuAtStart, paused: cpuPaused, pausedAfterInput: cpuPausedAfterInput, playing: cpuWhilePlaying },
  drawn: { paused: drawnPaused, afterFullscreen: drawnAfterFullscreen, afterExit: drawnAfterExit },
  stats, terms, sidebar, sections, errors, failed,
}, null, 2))
ws.close(); done(failed.length ? 1 : 0)
