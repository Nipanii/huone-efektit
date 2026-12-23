#!/bin/sh
# Kopioi koukut yhteiseen .git/hooks-kansioon: koskee kaikkia tämän repon työpuita. Ei korvaa muuta samannimistä koukkua.
cd "$(dirname "$0")/.." || exit 1
h="$(git rev-parse --git-common-dir)/hooks"
for k in pre-commit post-commit pre-push; do
  if [ -f "$h/$k" ] && ! cmp -s ".githooks/$k" "$h/$k"; then echo "ohitettu, $h/$k on jo olemassa ja eri"; continue; fi
  cp ".githooks/$k" "$h/$k" && chmod +x "$h/$k" && echo "asennettu $k"
done
