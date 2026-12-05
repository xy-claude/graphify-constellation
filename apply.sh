#!/bin/bash
# apply.sh [graphify-out dir ...]   (no argument: every graphify-out under the current folder, 4 levels deep)
# Puts the constellation view in graph.html. graphify's own view is kept beside it as graph-graphify.html.
# Safe to run again: a graph.html that is already ours and newer than both graph.json and the bundle is left alone.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dirs=("$@")
if [ ${#dirs[@]} -eq 0 ]; then
  while IFS= read -r d; do dirs+=("$d"); done < <(find . -maxdepth 4 -type d -name graphify-out -not -path '*/node_modules/*')
fi
limit=${GRAPHIFY_VIZ_NODE_LIMIT:-5000} # graphify's own limit: above it, graphify draws communities, not nodes
mark='content="graphify-constellation'
for d in "${dirs[@]}"; do
  json="$d/graph.json" html="$d/graph.html"
  [ -f "$json" ] || { echo "no graph.json: $d"; continue; }
  if [ -f "$html" ] && grep -q "$mark" "$html" && [ "$html" -nt "$json" ] && [ "$html" -nt "$here/dist/constellation.js" ]; then echo "up to date: $html"; continue; fi
  n=$(jq '.nodes | length' "$json")
  if [ "$n" -gt "$limit" ]; then echo "kept graphify's view: $html ($n nodes, over $limit)"; continue; fi
  if [ -f "$html" ] && ! grep -q "$mark" "$html"; then mv "$html" "$d/graph-graphify.html"; fi
  node "$here/render.mjs" "$json" "$d/.graphify_labels.json" "$(basename "$(dirname "$d")")" "$html"
done
