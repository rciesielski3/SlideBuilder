#!/bin/bash
# Stop hook: 0 errors pass; 1-3 warn (non-blocking); more than 3 block and feed errors back.

INPUT=$(cat)
ERROR_THRESHOLD=3

if printf '%s' "$INPUT" | grep -q '"stop_hook_active"[[:space:]]*:[[:space:]]*true'; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0
[ -f tsconfig.json ] && [ -d node_modules/typescript ] || exit 0

CHANGED=$(git status --porcelain -uall 2>/dev/null | grep -E '\.tsx?$' || true)
[ -n "$CHANGED" ] || exit 0

warn() {
  local msg
  msg=$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' ')
  printf '{"systemMessage": "%s"}\n' "$msg"
}

OUTPUT=$( { pnpm exec tsc -p tsconfig.json --noEmit --pretty false; pnpm exec tsc -p tsconfig.core.json --noEmit --pretty false; } 2>&1)
TSC_EXIT=$?
ERRORS=$(printf '%s\n' "$OUTPUT" | grep -c 'error TS' || true)
ERRORS=${ERRORS:-0}

if [ "$ERRORS" -eq 0 ]; then
  if [ "$TSC_EXIT" -ne 0 ]; then
    warn "TSC CHECK WARNING: tsc exited with code $TSC_EXIT but reported no 'error TS' lines. Output: $(printf '%s\n' "$OUTPUT" | head -5)"
    exit 0
  fi
  echo "TSC CHECK PASSED - no TypeScript errors" >&2
  exit 0
fi

if [ "$ERRORS" -le "$ERROR_THRESHOLD" ]; then
  warn "TSC CHECK WARNING: $ERRORS TypeScript error(s) (not blocking): $(printf '%s\n' "$OUTPUT" | grep 'error TS')"
  exit 0
fi

{
  echo "TSC CHECK FAILED: $ERRORS TypeScript errors (limit $ERROR_THRESHOLD)."
  echo "First 15 errors:"
  printf '%s\n' "$OUTPUT" | grep 'error TS' | head -15
  echo "Fix the TypeScript errors before finishing. Start with the first ones; later errors are often a cascade."
} >&2
exit 2
