#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if ! gh auth status &>/dev/null; then
  echo "Сначала войдите в GitHub:"
  gh auth login -h github.com -p https -w
fi

REPO_NAME="${1:-pdd-za-2-dnya}"

if ! git rev-parse --is-inside-work-tree &>/dev/null; then
  git init -b main
  git add -A
  git commit -m "ПДД тренажёр — 40 билетов"
fi

if ! git remote get-url origin &>/dev/null; then
  gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
else
  git push -u origin main
fi

OWNER=$(gh api user -q .login)
gh api -X POST "repos/$OWNER/$REPO_NAME/pages" \
  -f build_type=legacy \
  -f 'source[branch]=main' \
  -f 'source[path]=/' 2>/dev/null || true

echo ""
echo "Сайт (через 1–3 мин): https://$OWNER.github.io/$REPO_NAME/"