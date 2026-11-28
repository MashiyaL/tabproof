#!/usr/bin/env bash
# Bring up everything the live-mode proof needs, run it, take it down again.
#
#   bash test/run-live.sh
#
# Chain: anvil on 8545, TabProof deployed with a three-second close grace so the
# candle can actually burn out inside a test. Page: two builds, one on the local
# chain with the contract, one on Fuji with no contract (the truth until the
# event), each served by `vite preview`.
#
# The screenshots and the transcript land in $OUT (default: a temporary dir).
# Everything the script starts, it stops; anvil that was already running is left
# alone, and web/src/lib/deployments.json is put back the way it was found.

set -euo pipefail

WEB="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(dirname "$WEB")"
OUT="${OUT:-/tmp/tabproof-live}"
RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
LOCAL_PORT="${LOCAL_PORT:-5199}"
FUJI_PORT="${FUJI_PORT:-5200}"
CLOSE_GRACE="${CLOSE_GRACE:-3}"

mkdir -p "$OUT/shots" "$OUT/dist-fuji"
echo "output: $OUT"

# --- anvil ------------------------------------------------------------------
anvil_pid=""
if curl -s -m 2 -X POST -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' "$RPC_URL" >/dev/null 2>&1; then
  echo "anvil: already running at $RPC_URL"
else
  echo "anvil: starting at $RPC_URL"
  anvil --port "$(echo "$RPC_URL" | sed 's/.*://')" --silent >"$OUT/anvil.log" 2>&1 &
  anvil_pid=$!
  for _ in $(seq 1 50); do
    sleep 0.2
    if curl -s -m 1 -X POST -H 'content-type: application/json' \
      --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' "$RPC_URL" >/dev/null 2>&1; then break; fi
  done
fi

server_pids=()
cleanup() {
  # Each preview runs as a bare node process (exec below), so this PID is the
  # server itself; killing it frees the port for the next run.
  for pid in "${server_pids[@]:-}"; do
    [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  done
  for port in "$LOCAL_PORT" "$FUJI_PORT"; do
    if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
      echo "warning: something still holds port $port after cleanup" >&2
    fi
  done
  [ -n "$anvil_pid" ] && kill "$anvil_pid" 2>/dev/null || true
  if [ -f "$OUT/deployments.json.bak" ]; then
    cp "$OUT/deployments.json.bak" "$WEB/src/lib/deployments.json"
    rm -f "$OUT/deployments.json.bak"
  fi
}
trap cleanup EXIT

# --- deploy -----------------------------------------------------------------
if [ -z "${CONTRACT_ADDRESS:-}" ] && [ -z "${SKIP_BUILD:-}" ]; then
  cp "$WEB/src/lib/deployments.json" "$OUT/deployments.json.bak"
  echo "deploy: local chain, grace ${CLOSE_GRACE}s"
  ( cd "$ROOT/offchain" && CLOSE_GRACE="$CLOSE_GRACE" npm run deploy:local >"$OUT/deploy.log" 2>&1 )
fi
if [ -z "${CONTRACT_ADDRESS:-}" ]; then
  CONTRACT_ADDRESS="$(node -e "process.stdout.write(JSON.parse(require('fs').readFileSync('$WEB/src/lib/deployments.json','utf8'))['31337'].address)")"
fi
echo "contract: $CONTRACT_ADDRESS"
export CONTRACT_ADDRESS

# --- build ------------------------------------------------------------------
# SKIP_BUILD=1 reuses the last pair of builds, which is what a test-author
# iterating on the page or the proof wants.
if [ -z "${SKIP_BUILD:-}" ]; then
  echo "build: local chain build"
  ( cd "$WEB" && VITE_CHAIN_ID=31337 VITE_CONTRACT_ADDRESS="$CONTRACT_ADDRESS" VITE_RPC_URL="$RPC_URL" \
    npx vite build --outDir dist >"$OUT/build-local.log" 2>&1 )
  echo "build: fuji build, no contract yet"
  ( cd "$WEB" && VITE_CHAIN_ID=43113 VITE_CONTRACT_ADDRESS= \
    npx vite build --outDir "$OUT/dist-fuji" >"$OUT/build-fuji.log" 2>&1 )
fi

# --- serve ------------------------------------------------------------------
# A port that something else already answers on would serve a build this run
# never made, and the proof would pass against stale files. Refuse instead.
for port in "$LOCAL_PORT" "$FUJI_PORT"; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "port $port is already in use; stop that server first or set LOCAL_PORT/FUJI_PORT" >&2
    exit 1
  fi
done
# exec, so the recorded PID is the node server itself and cleanup really frees
# the port (an npm or vite wrapper would leave its child behind).
( cd "$WEB" && exec node ./node_modules/vite/bin/vite.js preview --outDir dist --port "$LOCAL_PORT" --strictPort >"$OUT/preview-local.log" 2>&1 ) &
server_pids+=($!)
( cd "$WEB" && exec node ./node_modules/vite/bin/vite.js preview --outDir "$OUT/dist-fuji" --port "$FUJI_PORT" --strictPort >"$OUT/preview-fuji.log" 2>&1 ) &
server_pids+=($!)
for port in "$LOCAL_PORT" "$FUJI_PORT"; do
  for _ in $(seq 1 100); do
    sleep 0.2
    if curl -s -m 1 "http://127.0.0.1:$port/" >/dev/null 2>&1; then break; fi
  done
done
if ! curl -s -m 2 "http://127.0.0.1:$LOCAL_PORT/" >/dev/null || ! curl -s -m 2 "http://127.0.0.1:$FUJI_PORT/" >/dev/null; then
  echo "a preview server did not come up; is one of the ports already taken?" >&2
  exit 1
fi

# --- prove ------------------------------------------------------------------
BASE_URL="http://127.0.0.1:$LOCAL_PORT" \
BASE_URL_FUJI="http://127.0.0.1:$FUJI_PORT" \
RPC_URL="$RPC_URL" \
CONTRACT_ADDRESS="$CONTRACT_ADDRESS" \
SHOT_DIR="$OUT/shots" \
TRANSCRIPT="$OUT/transcript.txt" \
node "$WEB/test/live-mode.mjs"
