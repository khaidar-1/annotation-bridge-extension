#!/usr/bin/env bash
# Bump version across extension files.
# Usage: ./scripts/bump-version.sh 0.3.0

set -euo pipefail

VERSION="${1:-}"
if [[ -z "$VERSION" ]]; then
  echo "Usage: $0 <version>"
  echo "Example: $0 0.3.0"
  exit 1
fi

if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Error: version must be semver (e.g. 0.3.0)"
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "Bumping version to $VERSION in:"

# 1. package.json
sed -i "s/\"version\": \"[^\"]*\"/\"version\": \"$VERSION\"/" "$ROOT/package.json"
echo "  - package.json"

# 2. manifest.json (Chrome)
sed -i "s/\"version\": \"[^\"]*\"/\"version\": \"$VERSION\"/" "$ROOT/manifest.json"
echo "  - manifest.json"

# 3. manifest.firefox.json
sed -i "s/\"version\": \"[^\"]*\"/\"version\": \"$VERSION\"/" "$ROOT/manifest.firefox.json"
echo "  - manifest.firefox.json"

echo ""
echo "Done. Verify with: git diff"
