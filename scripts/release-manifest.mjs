// Writes release/latest.json and release/notes.md, and refuses mismatched versions.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
export function changelog(md) {
  return md.split(/^## /m).slice(1).map(s => {
    const [, version, date] = s.match(/^(\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)/) ?? []
    return version && { version, date, notes: [...s.matchAll(/^- (.+)$/gm)].map(m => m[1].trim()) }
  }).filter(Boolean)
}
if (process.argv[2]) {
  const version = process.argv[2].replace(/^v/, '')
  const found = { 'package.json': JSON.parse(read('package.json')).version, 'tauri.conf.json': JSON.parse(read('src-tauri/tauri.conf.json')).version, 'Cargo.toml': read('src-tauri/Cargo.toml').match(/^version = "(.+)"/m)[1] }
  for (const [f, v] of Object.entries(found)) if (v !== version) throw new Error(`${f} says ${v}, but this release is ${version}`)
  const changes = changelog(read('CHANGELOG.md'))
  const own = changes.find(c => c.version === version)
  if (!own?.notes.length) throw new Error(`CHANGELOG.md has no notes for ${version}`)
  const sig = new URL('../release/Tessera-Setup.exe.sig', import.meta.url)
  if (process.argv[3] !== '--check') {
    if (!existsSync(sig)) throw new Error('The installer is not signed')
    writeFileSync(new URL('../release/latest.json', import.meta.url), JSON.stringify({ version, signature: readFileSync(sig, 'utf8'), changes: changes.slice(0, 20) }, null, 1))
    writeFileSync(new URL('../release/notes.md', import.meta.url), own.notes.map(n => `- ${n}`).join('\n') + '\n\nDownload **Tessera-Setup.exe** below. Windows may warn about an unknown publisher, because the app is not code-signed.\n')
  }
  console.log(`${version}: ${own.notes.length} notes`)
}
