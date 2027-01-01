// Compares fully drawn wallpaper frames with blended ones in Edge, without a graphics card.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { port: 1420 } })
await server.listen()
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage()
page.on('console', m => console.log('page:', m.text()))
page.on('pageerror', e => console.log('page error:', e.message))
await page.goto('http://localhost:1420/bench/scenes.html')
await page.waitForFunction('window.ready', null, { timeout: 60000 })
mkdirSync('out', { recursive: true })

const steps = (process.env.STEPS ?? '0.06,0.1,0.15,0.24').split(',').map(Number)
const lines = []
for (const name of await page.evaluate('names')) {
  const q = []
  for (const s of steps) { const r = await page.evaluate(([n, s]) => window.quality(n, s), [name, s]); q.push(r ? `${s}:${r.psnr}dB/${r.visible}%` : `${s}:no webgl`) }
  const step = await page.evaluate(n => window.stepOf(n), name)
  const c = await page.evaluate(([n, s]) => window.cost(n, s), [name, step])
  lines.push(`${name} | ${q.join(' ')} | cost at ${step}: full ${c.full} ms, blended ${c.blended} ms (${Math.round((c.blended / c.full) * 100)}%)`)
  console.log(lines.at(-1))
  const url = await page.evaluate(([n, s]) => window.picture(n, s), [name, step])
  writeFileSync(`out/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
}
console.log(`::notice title=scenes::${lines.join('%0A')}`)
await browser.close()
await server.close()
process.exit(0)
