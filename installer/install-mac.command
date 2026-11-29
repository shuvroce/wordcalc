#!/bin/bash
# Installs the WordCalc add-in for the current macOS user.
#
# Word loads add-in manifests from a per-user folder inside its sandbox
# container. Copying the manifest there is all that is needed.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MANIFEST="$SCRIPT_DIR/manifest.xml"
WEF_DIR="$HOME/Library/Containers/com.microsoft.Word/Data/Documents/wef"

if [ ! -f "$MANIFEST" ]; then
  echo "manifest.xml was not found next to this script. Extract the whole zip first."
  exit 1
fi

if [ ! -d "$HOME/Library/Containers/com.microsoft.Word" ]; then
  echo "Word does not look installed for this user."
  echo "Open Word once, quit it, then run this installer again."
  exit 1
fi

mkdir -p "$WEF_DIR"
cp "$MANIFEST" "$WEF_DIR/WordCalc.xml"

# Files downloaded from the internet are quarantined; Word will not read them
# until the flag is cleared.
xattr -d com.apple.quarantine "$WEF_DIR/WordCalc.xml" 2>/dev/null || true

echo ""
echo "WordCalc installed."
echo "  Manifest: $WEF_DIR/WordCalc.xml"
echo ""
echo "Next steps:"
echo "  1. Quit Word completely (Command-Q)."
echo "  2. Open Word and look for the 'WordCalc' group on the Home tab."
echo "  3. Click WordCalc to open the pane."
echo ""
read -n 1 -s -r -p "Press any key to close this window."
echo ""
