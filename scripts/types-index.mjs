// Re-exports every type generated from Rust (run `npm run types`).
import { readdirSync, writeFileSync } from 'node:fs'
const dir = new URL('../src/types/generated/', import.meta.url)
const names = readdirSync(dir).filter(f => f.endsWith('.ts') && f !== 'index.ts').map(f => f.slice(0, -3)).sort()
writeFileSync(new URL('index.ts', dir), names.map(n => `export type { ${n} } from './${n}'`).join('\n') + '\n')
