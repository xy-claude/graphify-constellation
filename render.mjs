// node render.mjs <graph.json> <labels.json|-> <title> <out.html> [terms JSON, e.g. '{"groups":"Topics"}']
// Inlines a compact copy of graph.json: nodes as rows, links as node-index triples, repeated strings in tables.
// Inline, not fetched: graph.html is opened from file://, where fetch() of a sibling file is blocked.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const [graphPath, labelsPath, title, out, termsArg] = process.argv.slice(2)
const g = JSON.parse(readFileSync(graphPath, 'utf8'))
const labels = labelsPath !== '-' && existsSync(labelsPath) ? JSON.parse(readFileSync(labelsPath, 'utf8')) : {}

const table = () => { const list = [], at = new Map(); return { list, ix: v => { if (v == null) return -1; if (!at.has(v)) { at.set(v, list.length); list.push(v) } return at.get(v) } } }
const files = table(), rels = table(), types = table()
const names = {}
const index = new Map(g.nodes.map((n, i) => [n.id, i]))
const nodes = g.nodes.map(n => {
  if (n.community != null && n.community_name && !(n.community in names)) names[n.community] = n.community_name
  return [n.label ?? n.id, n.community ?? null, files.ix(n.source_file), n.source_location ?? '', types.ix(n.file_type)]
})
const links = []
let dropped = 0
for (const l of g.links || g.edges) {
  const s = index.get(l.source), t = index.get(l.target)
  if (s === undefined || t === undefined) { dropped++; continue }
  links.push(s, t, rels.ix(l.relation))
}
const payload = { v: 2, title, labels, names, files: files.list, rels: rels.list, types: types.list, nodes, links, ...(termsArg ? { terms: JSON.parse(termsArg) } : {}) }

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const json = JSON.stringify(payload).replace(/</g, '\\u003c')
const js = readFileSync(new URL('./dist/constellation.js', import.meta.url), 'utf8').replace(/<\/script/gi, '<\\/script')
writeFileSync(out, '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="graphify-constellation 0.2.0"><title>' + esc(title) + '</title><style>html,body{margin:0;height:100%;overflow:hidden}</style></head><body><div id="root"></div><script id="graphify-data" type="application/json">' + json + '</script><script>' + js + '</script></body></html>')
console.log('wrote', out, nodes.length, 'nodes', links.length / 3, 'links', dropped ? `(${dropped} links to unknown nodes dropped)` : '')
