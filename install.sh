#!/usr/bin/env bash
# Installe le plugin Magnitude dans Hermes.
#   ./install.sh                 → profil par défaut (~/.hermes)
#   ./install.sh --profile adrien → ~/.hermes/profiles/adrien
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
PROFILE=""
if [[ "${1:-}" == "--profile" && -n "${2:-}" ]]; then PROFILE="$2"; fi

BASE="${HERMES_HOME:-$HOME/.hermes}"
if [[ -n "$PROFILE" ]]; then BASE="$HOME/.hermes/profiles/$PROFILE"; fi
if [[ ! -d "$BASE" ]]; then echo "Dossier Hermes introuvable : $BASE" >&2; exit 1; fi

DEST="$BASE/plugins/hermes-magnitude"
mkdir -p "$BASE/plugins"
if [[ -d "$DEST" ]]; then
  mv "$DEST" "$DEST.bak-$(date +%Y%m%d-%H%M%S)"
fi
mkdir -p "$DEST"
cp -R "$SRC/plugin.yaml" "$SRC/__init__.py" "$SRC/magnitude_core.py" "$SRC/dashboard" "$SRC/desktop" "$SRC/README.md" "$DEST/"
echo "✓ Plugin copié dans $DEST"

if command -v hermes >/dev/null 2>&1; then
  HERMES_HOME="$BASE" hermes plugins enable hermes-magnitude && echo "✓ Plugin activé (moitié agent)" \
    || echo "! Active-le à la main : Réglages → Plugins, ou 'hermes plugins enable hermes-magnitude'"
else
  echo "! CLI hermes introuvable : active le plugin dans Réglages → Plugins."
fi

cat <<'EOF'

Étapes restantes :
  1. Hermes Desktop → Réglages → Plugins → Desktop plugins → activer « Magnitude »
  2. Redémarrer la passerelle : hermes gateway restart   (ou ⌘K → Reload desktop plugins)
  3. Ouvrir « Magnitude » dans la barre latérale
EOF
