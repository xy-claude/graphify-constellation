// graphify graph.json drawn with Hindsight's constellation (vendor/constellation.tsx, MIT, Vectorize AI),
// with graphify's own page tools around it: search, node details with neighbours, community filter, theme.
import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Constellation, type HudStats } from './vendor/constellation'
import type { GraphData, GraphNode } from './vendor/graph-data'

type GNode = { id: string; label?: string; community?: number | null; community_name?: string; file_type?: string; source_file?: string; source_location?: string }
type GLink = { source: string; target: string; relation?: string; confidence?: string; weight?: number }
type Payload = { title: string; nodes: GNode[]; links: GLink[]; labels?: Record<string, string> }

// render.mjs writes nodes as [label, community, file, location, type] rows and links as flat (source, target, relation) index triples.
type Compact = { title: string; labels?: Record<string, string>; names: Record<string, string>; files: string[]; rels: string[]; types: string[]; nodes: [string, number | null, number, string, number][]; links: number[] }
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
const THEME_KEY = 'graphify-constellation-theme'

function hslHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0')
  return '#' + f(0) + f(8) + f(4)
}
function hashOf(s: string): number { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) }
const colorOf = (key: string) => hslHex(((Number.isFinite(Number(key)) ? Number(key) : hashOf(key)) * 137.508) % 360, 68, 58)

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

function App() {
  const [dark, flipTheme] = useDark()
  const height = useHeight()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())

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

  const counts = useMemo(() => {
    const c = new Map<string, number>()
    for (const n of payload.nodes) { const k = communityKey(n); if (k != null) c.set(k, (c.get(k) || 0) + 1) }
    return [...c.entries()].sort((a, b) => b[1] - a[1])
  }, [])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return payload.nodes.filter(n => (n.label || n.id).toLowerCase().includes(q) || (n.source_file || '').toLowerCase().includes(q)).slice(0, 40)
  }, [query])

  const hudStatsFn = useCallback((s: HudStats) => s.nodes + ' nodes · ' + s.visible + ' visible · ' + s.labels + ' labels · ' + s.links + ' links · zoom ' + s.zoom + 'x', [])
  const onNodeClick = useCallback((n: GraphNode) => setSelected(n.id), [])

  const fg = dark ? '#e4e4e7' : '#18181b', muted = dark ? '#a1a1aa' : '#71717a', line = dark ? '#27272a' : '#e4e4e7'
  const bg = dark ? '#09090b' : '#ffffff', panel = dark ? '#0f0f12' : '#fafafa'
  const btn: CSSProperties = { all: 'unset', cursor: 'pointer', display: 'block', width: '100%', padding: '3px 6px', borderRadius: 4, fontSize: 12, color: fg, boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
  const h: CSSProperties = { fontSize: 10, letterSpacing: '0.06em', textTransform: 'uppercase', color: muted, margin: '14px 0 6px', fontWeight: 600 }
  const sel = selected ? nodeById.get(selected) : undefined

  useEffect(() => { document.body.style.background = bg; document.body.style.color = fg }, [bg, fg])

  return (
    <div style={{ display: 'flex', height, fontFamily: 'Inter, -apple-system, "Segoe UI", sans-serif' }}>
      <aside style={{ width: 300, flexShrink: 0, borderRight: '1px solid ' + line, background: panel, padding: '14px 14px 20px', overflowY: 'auto', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: 14, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{payload.title}</div>
          <button style={{ ...btn, width: 'auto', border: '1px solid ' + line, padding: '3px 8px', color: muted }} onClick={flipTheme}>{dark ? 'Light' : 'Dark'}</button>
        </div>
        <div style={{ fontSize: 11, color: muted, marginTop: 4 }}>{payload.nodes.length} nodes · {payload.links.length} links · {communityName.size} communities</div>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search nodes or files" style={{ marginTop: 12, width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 6, border: '1px solid ' + line, background: bg, color: fg, fontSize: 12, outline: 'none' }} />
        {matches.length > 0 && <div style={{ marginTop: 6 }}>{matches.map(n => <button key={n.id} style={btn} title={place(n)} onClick={() => setSelected(n.id)}>{n.label || n.id}</button>)}</div>}
        {sel && (
          <div>
            <div style={h}>Selected</div>
            <div style={{ fontSize: 13, fontWeight: 600, wordBreak: 'break-word' }}>{sel.label || sel.id}</div>
            <div style={{ fontSize: 11, color: muted, marginTop: 4, wordBreak: 'break-all' }}>{sel.file_type || 'node'}{place(sel) ? ' · ' + place(sel) : ''}</div>
            {communityKey(sel) != null && <div style={{ fontSize: 11, marginTop: 4, color: colorOf(communityKey(sel)!) }}>{communityName.get(communityKey(sel)!)}</div>}
            <div style={h}>Neighbours ({neighbours.get(sel.id)?.length || 0})</div>
            {(neighbours.get(sel.id) || []).slice(0, 60).map((nb, i) => (
              <button key={nb.id + i} style={btn} title={place(nodeById.get(nb.id) || { id: nb.id })} onClick={() => setSelected(nb.id)}>
                <span style={{ color: muted }}>{nb.relation} </span>{nodeById.get(nb.id)?.label || nb.id}
              </button>
            ))}
          </div>
        )}
        <div style={{ ...h, display: 'flex', alignItems: 'center' }}>
          <span style={{ flex: 1 }}>Communities</span>
          <button style={{ ...btn, width: 'auto', color: muted, fontSize: 10 }} onClick={() => setHidden(hidden.size ? new Set() : new Set(counts.map(([k]) => k)))}>{hidden.size ? 'show all' : 'hide all'}</button>
        </div>
        {counts.map(([k, c]) => (
          <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '2px 0', cursor: 'pointer', opacity: hidden.has(k) ? 0.45 : 1 }}>
            <input type="checkbox" checked={!hidden.has(k)} onChange={() => setHidden(prev => { const s = new Set(prev); s.has(k) ? s.delete(k) : s.add(k); return s })} />
            <span style={{ width: 9, height: 9, borderRadius: 9, background: colorOf(k), flexShrink: 0 }} />
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{communityName.get(k)}</span>
            <span style={{ color: muted, fontSize: 11 }}>{c}</span>
          </label>
        ))}
      </aside>
      <main style={{ flex: 1, minWidth: 0, background: bg }}>
        {/* Hindsight's memory-view mode: no clusters, dots coloured by link count, motion on. */}
        <Constellation data={data} height={height} onNodeClick={onNodeClick} hudStatsFn={hudStatsFn} />
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
