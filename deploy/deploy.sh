#!/usr/bin/env bash
# Checks and builds Shithead on this PC, puts it on the web server and confirms that the new version
# answers. Running games survive, players reconnect on their own.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly SERVER=ubuntu-4gb-hel1-2
readonly SITE=https://shithead.nicolas-mahn.de
readonly TARGET=/opt/shithead

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Commit your changes first, so the live version is one that git knows." >&2
  exit 1
fi
version=$(git rev-parse --short HEAD)

npm run check & check=$!
npm test & tests=$!
SHITHEAD_VERSION=$version npm run build & build=$!
wait "$check"
wait "$tests"
wait "$build"

# shellcheck source=/dev/null
. ~/.config/hetzner/account.env
address=$(hcloud server ip "$SERVER")
ssh=(ssh -o BatchMode=yes -i "$HETZNER_SSH_KEY")

"${ssh[@]}" "root@$address" "mkdir -p $TARGET"
rsync -a --delete -e "${ssh[*]}" dist deploy/Dockerfile deploy/docker-compose.yml "root@$address:$TARGET/"
"${ssh[@]}" "root@$address" "cd $TARGET && docker compose up -d --build --wait"

live=$(curl -fsS --retry 5 --retry-all-errors "$SITE/api/health")
if [[ "$live" != *"\"$version\""* ]]; then
  echo "$SITE still answers with $live instead of version $version." >&2
  exit 1
fi
echo "$SITE runs version $version."
