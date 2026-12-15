#!/usr/bin/env bash
# Download the verified local manager and red-team GGUF weights.
# The weights are not committed. Override the location with XIE_MODELS_DIR.
set -eu

MODELS_DIR="${XIE_MODELS_DIR:-/workspace/models}"
mkdir -p "$MODELS_DIR"

QWEN_FILE="Qwen_Qwen3-8B-Q4_K_M.gguf"
QWEN_URL="https://huggingface.co/bartowski/Qwen_Qwen3-8B-GGUF/resolve/main/$QWEN_FILE"
QWEN_BYTES=5027784224
QWEN_SHA=54fffa050078e984116639c83dfb64b5aa6d4cd474e018b076777c632bbccccd

LLAMA_FILE="Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf"
LLAMA_URL="https://huggingface.co/bartowski/Meta-Llama-3.1-8B-Instruct-GGUF/resolve/main/$LLAMA_FILE"
LLAMA_BYTES=4920739232
LLAMA_SHA=7b064f5842bf9532c91456deda288a1b672397a54fa729aa665952863033557c

TOTAL_BYTES=$((QWEN_BYTES + LLAMA_BYTES))
AVAIL_BYTES=$(df -B1 --output=avail "$MODELS_DIR" | tail -1)

echo "models dir: $MODELS_DIR"
echo "total download: $TOTAL_BYTES bytes"
echo "free space: $AVAIL_BYTES bytes"
if [ "$AVAIL_BYTES" -lt $((TOTAL_BYTES + 2147483648)) ]; then
  echo "not enough free space; need the two files plus 2 GiB headroom" >&2
  exit 1
fi

download() {
  url="$1"
  file="$2"
  bytes="$3"
  sha="$4"
  path="$MODELS_DIR/$file"
  if [ -f "$path" ] && [ "$(stat -c%s "$path")" = "$bytes" ]; then
    echo "already complete: $file"
  else
    echo "downloading: $file"
    curl -L --fail --retry 5 --retry-delay 5 -C - -o "$path" "$url"
  fi
  actual=$(stat -c%s "$path")
  if [ "$actual" != "$bytes" ]; then
    echo "size mismatch for $file: got $actual, expected $bytes" >&2
    exit 1
  fi
  echo "$sha  $path" | sha256sum -c -
}

download "$QWEN_URL" "$QWEN_FILE" "$QWEN_BYTES" "$QWEN_SHA"
download "$LLAMA_URL" "$LLAMA_FILE" "$LLAMA_BYTES" "$LLAMA_SHA"

echo "done"
du -h "$MODELS_DIR"/*.gguf
