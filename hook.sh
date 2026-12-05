#!/bin/bash
# Claude Code PostToolUse hook (Bash), run by the plugin's hooks/hooks.json: after a command that mentions graphify, put the constellation view
# back in that project's graphify-out/graph.html (graphify rewrites it with its own view on every run).
# shortcut: looks only in the session folder and the project root, not a path passed to graphify; run apply.sh by hand for those.
input=$(cat)
case "$input" in *graphify*) ;; *) exit 0 ;; esac
for tool in node jq; do command -v "$tool" >/dev/null || { printf '{"systemMessage":"graphify-constellation: %s is not installed, so graph.html stays as graphify wrote it"}\n' "$tool"; exit 0; }; done
dirs=()
for base in "$(jq -r '.cwd // empty' <<<"$input")" "${CLAUDE_PROJECT_DIR:-}"; do
  d="$base/graphify-out"
  [ -n "$base" ] && [ -f "$d/graph.json" ] && [ "$d" != "${dirs[0]:-}" ] && dirs+=("$d")
done
[ ${#dirs[@]} -eq 0 ] && exit 0
"$(dirname "$0")/apply.sh" "${dirs[@]}" | grep -v '^up to date' || true
