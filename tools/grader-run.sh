#!/bin/sh
# Reproduces the grader's run of main.ts twice (read-only /bot copy of HEAD, empty /output each time) and compares the outputs.
# Usage: sh tools/grader-run.sh   (needs Docker and the pinned node22 image)
set -e
IMG=node@sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d
REPO=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
mkdir "$WORK/bot" "$WORK/out1" "$WORK/out2"
git -C "$REPO" archive HEAD | tar -xf - -C "$WORK/bot"
chmod -R a-w "$WORK/bot"
chmod 777 "$WORK/out1" "$WORK/out2"
for n in 1 2; do
  /usr/bin/time -p docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,size=256m -u 65534:65534 \
    --memory 1024m --memory-swap 1024m --cpus 1 --pids-limit 64 -e TZ=UTC -e PYTHONHASHSEED=0 -e LANG=C.UTF-8 -e MAKEFUN_BOT_DIR=/bot \
    -v "$WORK/bot":/bot:ro -v "$WORK/out$n":/output -e MAKEFUN_OUTPUT_DIR=/output --entrypoint node $IMG /bot/main.ts > "$WORK/stdout$n.txt" 2> "$WORK/time$n.txt"
  echo "run $n exit 0; $(grep real "$WORK/time$n.txt")"
done
diff -r "$WORK/out1" "$WORK/out2" && echo "outputs identical: $(find "$WORK/out1" -type f | wc -l) files, dossier sha256 $(shasum -a 256 "$WORK/out1/dossier.json" | cut -c1-16)"
diff "$WORK/stdout1.txt" "$WORK/stdout2.txt" && echo "stdout identical"
cat "$WORK/stdout1.txt"
find "$WORK/out1" -type f | head -30
chmod -R u+w "$WORK"; rm -rf "$WORK"
