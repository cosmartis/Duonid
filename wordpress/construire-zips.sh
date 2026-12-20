#!/bin/sh
# Fabrique les deux fichiers .zip à téléverser dans WordPress.
# Usage : sh wordpress/construire-zips.sh [dossier de sortie]
set -e
ICI=$(cd "$(dirname "$0")" && pwd)
SORTIE=${1:-"$ICI/dist"}
mkdir -p "$SORTIE"
cd "$ICI"
rm -f "$SORTIE/duonid-theme.zip" "$SORTIE/duonid-extension.zip"
zip -qr -X "$SORTIE/duonid-theme.zip" duonid -x '*.DS_Store'
zip -qr -X "$SORTIE/duonid-extension.zip" duonid-site -x '*.DS_Store'
echo "Créés : $SORTIE/duonid-theme.zip et $SORTIE/duonid-extension.zip"
