#!/bin/zsh
# Usage: tools/rig/build.sh <id> [<id> ...]   rig + export models/<id>.glb from ../../artifacts/models-raw/<id>.glb, render checks, verify in three.js
set -e
cd "${0:A:h}/../.."
BLENDER=${BLENDER:-/opt/homebrew/bin/blender}
RAW=${RAW:-../../artifacts/models-raw}
CHK=${CHK:-../../artifacts/rig-check}
mkdir -p models "$CHK"
for id in "$@"; do
  [ -f "$RAW/$id.glb" ] || { echo "missing $RAW/$id.glb, skipped"; continue; }
  "$BLENDER" -b --factory-startup -P tools/rig/rig_character.py -- --id $id --src "$RAW/$id.glb" --out models/$id.glb \
    --report "$CHK/${id}_report.json" 2>&1 | grep -E "^\[rig\]|Error|Traceback" | grep -v REPORT
  "$BLENDER" -b --factory-startup -P tools/rig/check_render.py -- --glb models/$id.glb --out "$CHK/$id" 2>&1 | grep -E "^\[check\] \{|Error|Traceback"
done
node tools/rig/verify_three.mjs $(for id in "$@"; do [ -f models/$id.glb ] && echo models/$id.glb; done)
