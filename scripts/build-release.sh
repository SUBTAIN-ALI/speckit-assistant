#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PLATFORM="${1:-$(uname -s | tr '[:upper:]' '[:lower:]')}"
ARCH="${2:-$(uname -m)}"

# Normalize arch
case "$ARCH" in
  arm64|aarch64) ARCH="arm64" ;;
  x86_64|amd64)  ARCH="x64"  ;;
esac

case "$PLATFORM" in
  darwin*) PLATFORM="darwin" ;;
  linux*)  PLATFORM="linux"  ;;
  mingw*|msys*|cygwin*|win*) PLATFORM="win" ;;
esac

TAG="${SPECRABBIT_VERSION:-$(node -e "console.log(require('./packages/cli/package.json').version)")}"
ARTIFACT="specrabbit-${PLATFORM}-${ARCH}"
STAGE="$ROOT/.release-stage/$ARTIFACT"

echo "==> Building Spec Rabbit v${TAG} for ${PLATFORM}-${ARCH}"
echo

# 1. Build Next.js (standalone)
echo "==> next build"
pnpm next build

# 2. Build custom server
echo "==> tsc -p tsconfig.server.json"
npx tsc -p tsconfig.server.json

# 3. Extract the standalone config from the default server.js
#    The config is the JSON blob passed to __NEXT_PRIVATE_STANDALONE_CONFIG.
echo "==> Extracting standalone config"
node -e "
  const src = require('fs').readFileSync('.next/standalone/server.js', 'utf-8');
  const m = src.match(/const nextConfig = ({.+})\s*\n/);
  if (!m) { console.error('Could not extract config'); process.exit(1); }
  const config = JSON.parse(m[1]);
  require('fs').writeFileSync('dist/server/standalone-config.json', JSON.stringify(config));
  console.log('  standalone-config.json written');
"

# 4. Stage the release
rm -rf "$STAGE"
mkdir -p "$STAGE"

# Copy standalone output (node_modules, .next, package.json)
cp -R .next/standalone/node_modules "$STAGE/node_modules"
cp -R .next/standalone/.next "$STAGE/.next"
cp .next/standalone/package.json "$STAGE/package.json"

# Copy static assets into the .next dir (required for production)
cp -R .next/static "$STAGE/.next/static"

# Copy our production server (standalone entry point, NOT the dev-mode index.js)
cp dist/server/standalone.js "$STAGE/server.js"
cp dist/server/bridgeProxy.js "$STAGE/bridgeProxy.js"
cp dist/server/wsRelay.js "$STAGE/wsRelay.js"
cp dist/server/standalone-config.json "$STAGE/standalone-config.json"

# Copy bundled extensions from source (not from standalone - YAML/MD aren't bundled by Next.js)
if [ -d extensions ]; then
  cp -R extensions "$STAGE/extensions"
fi

# Copy scaffold (for native workspace init without Python)
if [ -d scaffold ]; then
  cp -R scaffold "$STAGE/scaffold"
fi

# Copy public dir if present
if [ -d public ]; then
  cp -R public "$STAGE/public"
fi

# 5. Create tarballs (platform-specific + generic)
echo "==> Creating tarballs"
TARBALL="$ROOT/.release-stage/${ARTIFACT}.tar.gz"
GENERIC_TARBALL="$ROOT/.release-stage/specrabbit-app.tar.gz"

cp -R "$STAGE" "$ROOT/.release-stage/specrabbit-app"

tar -czf "$TARBALL" -C "$ROOT/.release-stage" "$ARTIFACT"
tar -czf "$GENERIC_TARBALL" -C "$ROOT/.release-stage" "specrabbit-app"

rm -rf "$ROOT/.release-stage/specrabbit-app"

SIZE=$(du -sh "$TARBALL" | cut -f1)
echo
echo "==> Done: ${ARTIFACT}.tar.gz ($SIZE)"
echo "    ${TARBALL}"
echo "    ${GENERIC_TARBALL}"
echo
echo "To create a GitHub release:"
echo "  gh release create v${TAG} ${TARBALL} ${GENERIC_TARBALL} --title \"v${TAG}\" --notes \"Spec Rabbit v${TAG}\""
