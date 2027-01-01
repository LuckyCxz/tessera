// Collects the licence texts of everything shipped in the app into one file.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
const root = join(import.meta.dirname, '..')
const texts = dir => readdirSync(dir).filter(f => /^(licen[cs]e|copying|notice|unlicense|ofl)/i.test(f) && !/\.(rs|js|json)$/.test(f)).flatMap(f => { try { return [readFileSync(join(dir, f), 'utf8').trim()] } catch { return [] } })
const all = []
const meta = JSON.parse(execFileSync(process.env.CARGO || 'cargo', ['metadata', '--format-version', '1', '--filter-platform', 'x86_64-pc-windows-msvc', '--manifest-path', join(root, 'src-tauri/Cargo.toml')], { maxBuffer: 1e9 }))
for (const p of meta.packages) if (p.source) all.push({ name: p.name, version: p.version, license: p.license ?? 'see text', url: p.repository ?? `https://crates.io/crates/${p.name}`, texts: texts(dirname(p.manifest_path)) })
const seen = new Set()
const walk = name => {
  const dir = join(root, 'node_modules', name)
  if (seen.has(name) || !existsSync(join(dir, 'package.json'))) return
  seen.add(name)
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const r = p.repository
  all.push({ name, version: p.version, license: p.license ?? 'see text', url: p.homepage ?? (typeof r === 'string' ? r : r?.url) ?? '', texts: texts(dir) })
  Object.keys(p.dependencies ?? {}).forEach(walk)
}
Object.keys(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies).forEach(walk)
walk('lucide-react')
const groups = new Map()
for (const p of all) for (const t of p.texts) groups.set(t, [...(groups.get(t) ?? []), `${p.name} ${p.version}`])
const line = '='.repeat(72)
writeFileSync(join(root, 'THIRD-PARTY-NOTICES.txt'), `Tessera includes the open-source software and fonts below.\n\n${all.sort((a, b) => a.name.localeCompare(b.name)).map(p => `${p.name} ${p.version}  (${p.license})  ${p.url}`).join('\n')}\n\n${[...groups].map(([t, n]) => `${line}\n${n.join(', ')}\n${line}\n\n${t}\n`).join('\n')}`)
console.log(`${all.length} components, ${groups.size} licence texts, ${all.filter(p => !p.texts.length).length} without a bundled text`)
