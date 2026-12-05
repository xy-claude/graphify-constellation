# graphify-constellation

A Claude Code plugin that draws [graphify](https://github.com/Graphify-Labs/graphify)'s `graph.html` as a constellation star field, using the constellation view from [Hindsight](https://github.com/vectorize-io/hindsight)'s control plane.

![icon](.claude-plugin/icon.png)

graphify rewrites `graphify-out/graph.html` with its own view on every run. After any shell command in a Claude Code session that mentions `graphify`, this plugin's hook draws the page again as a star field: dots coloured by how many links they have, gently drifting, with search, node details, neighbours and a community filter in a sidebar. graphify's own page is kept beside it as `graph-graphify.html`.

The page is one self-contained file: the graph data and the viewer are inline, with no network requests, so it opens offline from `file://` and can be copied anywhere.

Not affiliated with graphify or Vectorize.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install graphify-constellation --marketplace xy-claude/graphify-constellation
```

From a shell:

```
claude plugin install graphify-constellation --marketplace xy-claude/graphify-constellation
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `xy-claude/graphify-constellation`, then Add plugin.

Needs Node 18 or newer and `jq` on the machine. Without either, the hook shows a message and leaves graphify's page as it is.

## Use

Nothing to do: run graphify in a Claude Code session as usual, and open `graphify-out/graph.html`.

- **Pause / Play** stops or starts the drift. Paused, the page uses no CPU; the choice is remembered for every graph page in that browser.
- Graphs over 5,000 nodes (graphify's own limit, `GRAPHIFY_VIZ_NODE_LIMIT`) keep graphify's community view.
- graphify runs outside Claude Code, or runs pointed at another folder, are not seen by the hook. Run `apply.sh` from the plugin's folder by hand (`claude plugin list` shows where it is): with `graphify-out` folders as arguments, or with none to fix every `graphify-out` under the current folder.

## How it works

| File | Job |
|---|---|
| `hooks/hooks.json` | PostToolUse hook on Bash, filtered with `if: Bash(*graphify*)` |
| `hook.sh` | Finds `graphify-out` in the session folder and project root, calls `apply.sh` |
| `apply.sh` | Keeps graphify's page as `graph-graphify.html`, renders ours; skips a page that is already ours and newer than `graph.json` and the viewer |
| `render.mjs` | Writes `graph.html`: a compact copy of `graph.json` (links as node-index triples) plus the viewer |
| `dist/constellation.js` | The built viewer (React and Hindsight's constellation, bundled, no CDN) |
| `measure.mjs` | Development check in a private headless Chrome (macOS path): CPU, blank-canvas, Pause/Play, Fullscreen |

Changes to Hindsight's component are marked `graphify-constellation` in `src/vendor/constellation.tsx`: it draws only while something moves (upstream redraws every frame), draws every link (upstream stops at 6,000), and repaints after its own canvas resize at mount.

## Build from source

```
npm install
npm run build
```

## Licence

MIT, see `LICENSE`. The bundle also carries Hindsight's constellation (MIT, Copyright (c) 2025 Vectorize AI, Inc.), React, React DOM and scheduler (MIT, Meta Platforms) and `@chenglou/pretext` (MIT, Pretext contributors): their full licence texts are in `THIRD_PARTY_NOTICES`.
