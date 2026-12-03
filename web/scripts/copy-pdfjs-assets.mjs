// Copies the pdf.js worker and data files into public/pdfjs so the browser fetches them as plain static files.
// They are not bundled: the worker is loaded by URL, and bundling pdf.js already broke once on the server side (see next.config.ts).
// Runs from predev/prebuild; public/pdfjs is generated and git-ignored.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'node_modules', 'pdfjs-dist')
const target = path.join(root, 'public', 'pdfjs')

// The legacy worker must match the legacy build the viewer imports.
const entries = [
  ['legacy/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['cmaps', 'cmaps'],
  ['standard_fonts', 'standard_fonts'],
  ['wasm', 'wasm'],
]

for (const [from] of entries) {
  if (!existsSync(path.join(source, from))) {
    console.error(`copy-pdfjs-assets: missing ${path.join(source, from)} (is pdfjs-dist installed?)`)
    process.exit(1)
  }
}

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const [from, to] of entries) cpSync(path.join(source, from), path.join(target, to), { recursive: true })
console.log(`copy-pdfjs-assets: copied ${entries.length} entries to ${path.relative(root, target)}`)
