// graphify graph.json drawn with Hindsight's constellation (vendor/constellation.tsx, MIT, Vectorize AI),
// with graphify's own page tools in a sidebar: graph stats, search, node details with neighbours, community filter, theme.
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Constellation, heatColor, type HudStats } from './vendor/constellation'
import type { GraphData, GraphNode } from './vendor/graph-data'

type GNode = { id: string; label?: string; community?: number | null; community_name?: string; file_type?: string; source_file?: string; source_location?: string }
type GLink = { source: string; target: string; relation?: string; confidence?: string; weight?: number }
type Payload = { title: string; nodes: GNode[]; links: GLink[]; labels?: Record<string, string> }

// render.mjs writes nodes as [label, community, file, location, type] rows and links as flat (source, target, relation) index triples.
type Compact = { title: string; terms?: Partial<typeof DEFAULT_TERMS>; counts?: { nodes?: number }; hide?: string[]; sections?: [string, number[]][]; labels?: Record<string, string>; names: Record<string, string>; files: string[]; rels: string[]; types: string[]; nodes: [string, number | null, number, string, number][]; links: number[] }
// Page wording: graphify pages keep these; another source (a memory page) sends its own words in payload.terms.
// `stars` is the canvas footer's word for every drawn point; `counts.nodes` lets a page count only some of them in the tile
// (a memory page counts memories, not the entity stars beside them).
const DEFAULT_TERMS = { nodes: 'Nodes', links: 'Links', groups: 'Communities', search: 'Search nodes, files, communities', stars: 'nodes' }
const raw: Compact = JSON.parse(document.getElementById('graphify-data')!.textContent || '{}')
// Scrambled ids (an odd multiplier is a bijection mod 2^32) so the constellation's id-hash scatter stays random, not striped.
const idOf = (i: number) => (Math.imul(i, 2654435761) >>> 0).toString(36)
const payload: Payload = {
  title: raw.title,
  labels: raw.labels,
  nodes: raw.nodes.map(([label, community, file, loc, type], i) => ({
    id: idOf(i), label, community, community_name: community != null ? raw.names[community] : undefined,
    file_type: raw.types[type], source_file: raw.files[file], source_location: loc || undefined,
  })),
  links: Array.from({ length: raw.links.length / 3 }, (_, k) => ({ source: idOf(raw.links[3 * k]), target: idOf(raw.links[3 * k + 1]), relation: raw.rels[raw.links[3 * k + 2]] })),
}
const TERMS = { ...DEFAULT_TERMS, ...raw.terms }
const THEME_KEY = 'graphify-constellation-theme'

const nodeById = new Map(payload.nodes.map(n => [n.id, n]))
const communityKey = (n: GNode | undefined) => (n && n.community != null ? String(n.community) : null)
const communityName = new Map<string, string>()
for (const n of payload.nodes) {
  const k = communityKey(n)
  if (k != null && !communityName.has(k)) communityName.set(k, payload.labels?.[k] || n.community_name || 'Community ' + k)
}
const neighbours = new Map<string, { id: string; relation: string }[]>()
for (const l of payload.links) {
  for (const [a, b] of [[l.source, l.target], [l.target, l.source]]) {
    if (!neighbours.has(a)) neighbours.set(a, [])
    neighbours.get(a)!.push({ id: b, relation: l.relation || '' })
  }
}
const place = (n: GNode) => (n.source_file ? n.source_file + (n.source_location ? ':' + n.source_location : '') : '')

// Colours follow the canvas: a node's dot is heatColor(sqrt(links / most links)), as the constellation draws it;
// a community's dot is its links per node on the same curve, against the most linked community.
const degree = (id: string) => neighbours.get(id)?.length || 0
const maxDegree = Math.max(1, ...payload.nodes.map(n => degree(n.id)))
const nodeHeat = (id: string) => heatColor(Math.sqrt(degree(id) / maxDegree))
const communities = (() => {
  const acc = new Map<string, { count: number; links: number }>()
  for (const n of payload.nodes) {
    const k = communityKey(n)
    if (k == null) continue
    const a = acc.get(k) || { count: 0, links: 0 }
    a.count++; a.links += degree(n.id); acc.set(k, a)
  }
  const rows = [...acc.entries()].map(([key, a]) => ({ key, name: communityName.get(key)!, count: a.count, perNode: a.links / a.count }))
  const most = Math.max(1e-9, ...rows.map(r => r.perNode))
  const biggest = Math.max(1, ...rows.map(r => r.count))
  return rows.sort((a, b) => b.count - a.count).map(r => ({ ...r, color: heatColor(Math.sqrt(r.perNode / most)), share: r.count / biggest }))
})()
// payload.sections (a memory page) lists the groups under headers, in order: [header, [group index, ...]].
// A page without it keeps the one flat list.
const sections = raw.sections?.map(([name, ix]) => {
  const keys = new Set(ix.map(String))
  const groups = communities.filter(c => keys.has(c.key))
  return { name, groups, count: groups.reduce((a, c) => a + c.count, 0) }
})
const flip = (s: Set<string>, k: string) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n }
const fmt = (n: number) => n.toLocaleString('en-US')

const CSS = `
.gc { --fg:#e4e4e7; --muted:#a1a1aa; --faint:#71717a; --line:#27272a; --panel:#0c0c0e; --raise:#18181b; --hover:rgba(255,255,255,.045); --bg:#09090b; --accent:#3882dc;
  display:flex; font:12px/1.45 Inter,-apple-system,"Segoe UI",sans-serif; color:var(--fg); background:var(--bg); }
.gc.light { --fg:#18181b; --muted:#71717a; --faint:#a1a1aa; --line:#e4e4e7; --panel:#fafafa; --raise:#ffffff; --hover:rgba(0,0,0,.04); --bg:#ffffff; }
.gc-side { width:304px; flex-shrink:0; display:flex; flex-direction:column; background:var(--panel); border-right:1px solid var(--line); min-height:0; }
.gc-head { padding:16px 16px 14px; border-bottom:1px solid var(--line); }
.gc-top { display:flex; align-items:center; gap:8px; }
.gc-title { flex:1; min-width:0; font-size:15px; font-weight:600; letter-spacing:-.01em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.gc-btn { all:unset; cursor:pointer; padding:5px 10px; border-radius:6px; border:1px solid var(--line); background:var(--raise); color:var(--muted); font-size:11px; }
.gc-btn:hover { color:var(--fg); }
.gc-stats { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-top:12px; }
.gc-stat { background:var(--raise); border:1px solid var(--line); border-radius:8px; padding:7px 9px 6px; }
.gc-stat b { display:block; font:600 14px/1.2 "SF Mono",ui-monospace,Menlo,monospace; font-variant-numeric:tabular-nums; }
.gc-stat span { font-size:9px; letter-spacing:.09em; text-transform:uppercase; color:var(--faint); }
.gc-search { position:relative; margin-top:10px; }
.gc-search svg { position:absolute; left:10px; top:50%; transform:translateY(-50%); color:var(--faint); pointer-events:none; }
.gc-search input { width:100%; box-sizing:border-box; padding:8px 28px 8px 30px; border-radius:8px; border:1px solid var(--line); background:var(--bg); color:var(--fg); font:inherit; outline:none; }
.gc-search input::placeholder { color:var(--faint); }
.gc-search input:focus { border-color:var(--accent); box-shadow:0 0 0 3px rgba(56,130,220,.2); }
.gc-clear { all:unset; cursor:pointer; position:absolute; right:9px; top:50%; transform:translateY(-50%); color:var(--faint); font-size:14px; line-height:1; }
.gc-clear:hover { color:var(--fg); }
.gc-scroll { flex:1; min-height:0; overflow-y:auto; padding:4px 8px 18px; scrollbar-width:thin; scrollbar-color:var(--line) transparent; }
.gc-sec { display:flex; align-items:baseline; gap:6px; padding:14px 8px 6px; font-size:10px; font-weight:600; letter-spacing:.09em; text-transform:uppercase; color:var(--muted); }
.gc-sec .n { color:var(--faint); font-family:"SF Mono",ui-monospace,monospace; letter-spacing:0; }
.gc-sec .sp { flex:1; }
.gc-link { all:unset; cursor:pointer; font-size:10.5px; font-weight:500; letter-spacing:0; text-transform:none; color:var(--faint); }
.gc-link:hover { color:var(--fg); }
.gc-note { display:flex; align-items:center; gap:6px; padding:0 8px 6px; font-size:10.5px; color:var(--faint); }
.gc-grad { width:44px; height:4px; border-radius:2px; background:linear-gradient(90deg,${heatColor(0)},${heatColor(.5)},${heatColor(1)}); }
.gc-row { display:flex; align-items:center; gap:9px; padding:6px 8px; border-radius:6px; cursor:pointer; outline:none; }
.gc-row:hover { background:var(--hover); }
.gc-row:focus-visible { box-shadow:inset 0 0 0 1.5px var(--accent); }
.gc-dot { width:8px; height:8px; border-radius:50%; flex-shrink:0; background:currentColor; box-shadow:0 0 7px currentColor; box-sizing:border-box; }
.gc-row.off .gc-dot { background:transparent; box-shadow:none; border:1.5px solid currentColor; opacity:.55; }
.gc-row.off .gc-name { color:var(--faint); }
.gc-body { flex:1; min-width:0; }
.gc-name { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.gc-bar { display:block; height:2px; border-radius:2px; margin-top:4px; background:var(--line); overflow:hidden; }
.gc-bar i { display:block; height:100%; background:currentColor; opacity:.75; }
.gc-row.off .gc-bar i { opacity:.25; }
.gc-count { font:11px "SF Mono",ui-monospace,monospace; color:var(--muted); font-variant-numeric:tabular-nums; }
.gc-only { all:unset; display:none; cursor:pointer; font-size:10.5px; color:var(--muted); padding:1px 6px; border-radius:4px; border:1px solid var(--line); background:var(--raise); }
.gc-only:hover { color:var(--fg); }
.gc-row:hover .gc-only, .gc-row:focus-within .gc-only { display:inline-block; }
.gc-row:hover .gc-count, .gc-row:focus-within .gc-count { display:none; }
.gc-card { margin:4px 0 2px; padding:12px; border-radius:10px; border:1px solid var(--line); background:var(--raise); }
.gc-card-top { display:flex; align-items:center; gap:8px; }
.gc-kind { font-size:9.5px; letter-spacing:.09em; text-transform:uppercase; color:var(--faint); flex:1; }
.gc-card-title { display:flex; align-items:center; gap:8px; margin-top:6px; font-size:14px; font-weight:600; word-break:break-word; }
.gc-path { margin-top:5px; font:10.5px/1.4 "SF Mono",ui-monospace,monospace; color:var(--muted); word-break:break-all; }
.gc-comm { all:unset; cursor:pointer; display:inline-flex; align-items:center; gap:6px; margin-top:8px; font-size:11px; color:var(--muted); }
.gc-comm:hover { color:var(--fg); }
.gc-pill { flex-shrink:0; font:10px "SF Mono",ui-monospace,monospace; padding:1px 6px; border-radius:4px; border:1px solid var(--line); color:var(--faint); background:var(--panel); }
.gc-sub { display:block; margin-top:1px; font:10px "SF Mono",ui-monospace,monospace; color:var(--faint); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.gc-empty { padding:6px 8px; color:var(--faint); }
.gc-sect + .gc-sect { margin-top:10px; border-top:1px solid var(--line); }
.gc-sect .gc-row { margin-left:16px; }
.gc-group { display:flex; align-items:center; gap:6px; padding:16px 8px 6px; }
.gc-group .sp { flex:1; }
.gc-fold { all:unset; cursor:pointer; display:flex; align-items:baseline; gap:6px; font-size:14.5px; font-weight:650; letter-spacing:-.01em; color:var(--fg); border-radius:4px; }
.gc-fold:disabled { cursor:default; }
.gc-fold:focus-visible { box-shadow:0 0 0 1.5px var(--accent); }
.gc-fold .n { font:12px "SF Mono",ui-monospace,monospace; letter-spacing:0; color:var(--faint); }
.gc-chev { width:10px; font-size:11px; color:var(--faint); }
.gc-group.off .gc-fold { color:var(--faint); }
`

function useDark(): [boolean, () => void] {
  const [dark, setDark] = useState(() => (localStorage.getItem(THEME_KEY) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light')
  }, [dark])
  return [dark, () => setDark(d => !d)]
}

function useHeight(): number {
  const [h, setH] = useState(window.innerHeight)
  useEffect(() => { const on = () => setH(window.innerHeight); addEventListener('resize', on); return () => removeEventListener('resize', on) }, [])
  return h
}

const onActivate = (fn: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() } }

function App() {
  const [dark, flipTheme] = useDark()
  const height = useHeight()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  // payload.hide names groups that start hidden (a memory page hides its Retired group); the list can show them.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(communities.filter(c => raw.hide?.includes(c.name)).map(c => c.key)))

  const data: GraphData = useMemo(() => {
    const shown = payload.nodes.filter(n => !hidden.has(communityKey(n) ?? ''))
    const ids = new Set(shown.map(n => n.id))
    return {
      nodes: shown.map(n => ({
        id: n.id,
        label: n.label || n.id,
        group: communityKey(n) ?? undefined,
        metadata: { text: n.label || n.id, fact_type: n.file_type || 'node', context: place(n) || undefined, tags: communityKey(n) != null ? [communityName.get(communityKey(n)!)!] : [] },
      })),
      links: payload.links.filter(l => ids.has(l.source) && ids.has(l.target)).map(l => ({ source: l.source, target: l.target, type: l.relation, weight: l.weight })),
    }
  }, [hidden])

  const q = query.trim().toLowerCase()
  // Exact name first, then names that start with the query, then the rest, each in graph order (sort is stable).
  const rank = (n: GNode) => { const l = (n.label || n.id).toLowerCase(); return l === q ? 0 : l.startsWith(q) ? 1 : 2 }
  const matches = useMemo(() => (q ? payload.nodes.filter(n => (n.label || n.id).toLowerCase().includes(q) || (n.source_file || '').toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b)) : []), [q])
  const shownCommunities = useMemo(() => (q ? communities.filter(c => c.name.toLowerCase().includes(q)) : communities), [q])

  const [folded, setFolded] = useState<Set<string>>(() => new Set())
  const toggle = (k: string) => setHidden(prev => flip(prev, k))
  const fold = (name: string) => setFolded(prev => flip(prev, name))
  const showGroups = (keys: string[], show: boolean) => setHidden(prev => { const s = new Set(prev); for (const k of keys) show ? s.delete(k) : s.add(k); return s })
  const only = (k: string) => setHidden(new Set(communities.map(c => c.key).filter(x => x !== k)))

  const hudStatsFn = useCallback((s: HudStats) => s.nodes + ' ' + TERMS.stars + ' · ' + s.visible + ' visible · ' + s.labels + ' labels · ' + s.links + ' ' + TERMS.links.toLowerCase() + ' · zoom ' + s.zoom + 'x', [])
  const onNodeClick = useCallback((n: GraphNode) => setSelected(n.id), [])
  const sel = selected ? nodeById.get(selected) : undefined
  const selCommunity = sel ? communities.find(c => c.key === communityKey(sel)) : undefined
  const selNeighbours = sel ? neighbours.get(sel.id) || [] : []

  useEffect(() => { document.body.style.background = dark ? '#09090b' : '#ffffff' }, [dark])

  const row = (c: (typeof communities)[number]) => {
    const off = hidden.has(c.key)
    return (
      <div key={c.key} className={'gc-row' + (off ? ' off' : '')} role="switch" aria-checked={!off} tabIndex={0} style={{ color: c.color }}
        title={`${c.name}: ${fmt(c.count)} nodes, ${c.perNode.toFixed(1)} links per node`} onClick={() => toggle(c.key)} onKeyDown={onActivate(() => toggle(c.key))}>
        <span className="gc-dot" />
        <span className="gc-body" style={{ color: 'var(--fg)' }}>
          <span className="gc-name">{c.name}</span>
          <span className="gc-bar" style={{ color: c.color }}><i style={{ width: Math.max(3, c.share * 100) + '%' }} /></span>
        </span>
        <span className="gc-count">{fmt(c.count)}</span>
        <button className="gc-only" onClick={e => { e.stopPropagation(); only(c.key) }}>only</button>
      </div>
    )
  }

  return (
    <div className={'gc' + (dark ? '' : ' light')} style={{ height }}>
      <style>{CSS}</style>
      <aside className="gc-side">
        <div className="gc-head">
          <div className="gc-top">
            <div className="gc-title" title={payload.title}>{payload.title}</div>
            <button className="gc-btn" onClick={flipTheme}>{dark ? 'Light' : 'Dark'}</button>
          </div>
          <div className="gc-stats">
            <div className="gc-stat"><b>{fmt(raw.counts?.nodes ?? payload.nodes.length)}</b><span>{TERMS.nodes}</span></div>
            <div className="gc-stat"><b>{fmt(payload.links.length)}</b><span>{TERMS.links}</span></div>
            <div className="gc-stat"><b>{fmt(communities.length)}</b><span>{TERMS.groups}</span></div>
          </div>
          <div className="gc-search">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="7" cy="7" r="5" /><path d="m11 11 3.5 3.5" /></svg>
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={TERMS.search} aria-label="Search" />
            {query && <button className="gc-clear" aria-label="Clear search" onClick={() => setQuery('')}>×</button>}
          </div>
        </div>

        <div className="gc-scroll">
          {sel && (
            <>
              <div className="gc-sec">Selected</div>
              <div className="gc-card">
                <div className="gc-card-top">
                  <span className="gc-kind">{sel.file_type || 'node'} · {fmt(selNeighbours.length)} links</span>
                  <button className="gc-link" aria-label="Close" onClick={() => setSelected(null)}>Close</button>
                </div>
                <div className="gc-card-title"><span className="gc-dot" style={{ color: nodeHeat(sel.id) }} />{sel.label || sel.id}</div>
                {place(sel) && <div className="gc-path">{place(sel)}</div>}
                {selCommunity && (
                  <button className="gc-comm" title="Show only this community" onClick={() => only(selCommunity.key)}>
                    <span className="gc-dot" style={{ color: selCommunity.color, width: 6, height: 6 }} />{selCommunity.name}
                  </button>
                )}
              </div>
              {selNeighbours.length > 0 && <div className="gc-sec">Neighbours <span className="n">{fmt(selNeighbours.length)}</span></div>}
              {selNeighbours.slice(0, 60).map((nb, i) => (
                <div key={nb.id + i} className="gc-row" role="button" tabIndex={0} title={place(nodeById.get(nb.id) || { id: nb.id })} onClick={() => setSelected(nb.id)} onKeyDown={onActivate(() => setSelected(nb.id))}>
                  {nb.relation && <span className="gc-pill">{nb.relation}</span>}
                  <span className="gc-body"><span className="gc-name">{nodeById.get(nb.id)?.label || nb.id}</span></span>
                </div>
              ))}
              {selNeighbours.length > 60 && <div className="gc-empty">and {fmt(selNeighbours.length - 60)} more</div>}
            </>
          )}

          {q && (
            <>
              <div className="gc-sec">{TERMS.nodes} <span className="n">{fmt(matches.length)}</span></div>
              {matches.length === 0 && <div className="gc-empty">No node or file matches.</div>}
              {matches.slice(0, 12).map(n => (
                <div key={n.id} className="gc-row" role="button" tabIndex={0} onClick={() => setSelected(n.id)} onKeyDown={onActivate(() => setSelected(n.id))}>
                  <span className="gc-dot" style={{ color: nodeHeat(n.id) }} />
                  <span className="gc-body"><span className="gc-name">{n.label || n.id}</span>{place(n) && <span className="gc-sub">{place(n)}</span>}</span>
                </div>
              ))}
              {matches.length > 12 && <div className="gc-empty">and {fmt(matches.length - 12)} more: type more to narrow</div>}
            </>
          )}

          <div className="gc-sec">
            {TERMS.groups} <span className="n">{hidden.size ? fmt(communities.length - hidden.size) + '/' + fmt(communities.length) : fmt(communities.length)}</span>
            <span className="sp" />
            {hidden.size > 0 && <button className="gc-link" onClick={() => setHidden(new Set())}>Show all</button>}
            {hidden.size < communities.length && <button className="gc-link" onClick={() => setHidden(new Set(communities.map(c => c.key)))}>Hide all</button>}
          </div>
          <div className="gc-note"><span className="gc-grad" />dot: links per node · bar: size</div>
          {shownCommunities.length === 0 && <div className="gc-empty">Nothing here matches.</div>}
          {sections ? sections.map(s => {
            const list = q ? s.groups.filter(c => shownCommunities.includes(c)) : s.groups
            if (!list.length) return null
            // a section that is one group of its own name (Entities, Retired) is its header alone
            const solo = s.groups.length === 1 && s.groups[0].name === s.name
            const open = !solo && (!!q || !folded.has(s.name))
            const off = s.groups.every(c => hidden.has(c.key))
            return (
              <div key={s.name} className="gc-sect">
                <div className={'gc-group' + (off ? ' off' : '')}>
                  <button className="gc-fold" disabled={solo} aria-expanded={solo ? undefined : open} onClick={() => fold(s.name)}>
                    <span className="gc-chev">{solo ? '' : open ? '▾' : '▸'}</span>{s.name} <span className="n">{fmt(s.count)}</span>
                  </button>
                  <span className="sp" />
                  <button className="gc-link" onClick={() => showGroups(s.groups.map(c => c.key), off)}>{off ? 'Show' : 'Hide'}</button>
                </div>
                {open && list.map(row)}
              </div>
            )
          }) : shownCommunities.map(row)}
        </div>
      </aside>
      <main style={{ flex: 1, minWidth: 0 }}>
        {/* Hindsight's memory-view mode: no clusters, dots coloured by link count, motion on. */}
        <Constellation data={data} height={height} onNodeClick={onNodeClick} hudStatsFn={hudStatsFn} />
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
