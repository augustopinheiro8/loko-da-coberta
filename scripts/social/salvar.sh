#!/usr/bin/env bash
# Commita só data/posts.json. O robô do site pode ter enviado algo no meio: traz e tenta de novo.
set -euo pipefail
[ -f data/posts.json ] || exit 0
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add data/posts.json
git diff --cached --quiet && exit 0
git commit -m "Registro dos posts do Instagram"
for i in 1 2 3; do
  git pull --rebase && git push && exit 0
  sleep 10
done
echo "::error::não deu para salvar data/posts.json"
exit 1
