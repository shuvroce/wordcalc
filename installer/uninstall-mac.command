#!/bin/bash
# Removes the WordCalc add-in from the current macOS user's Word install.
# Documents keep their content controls; only the add-in is removed.

set -euo pipefail

WEF_FILE="$HOME/Library/Containers/com.microsoft.Word/Data/Documents/wef/WordCalc.xml"

if [ -f "$WEF_FILE" ]; then
  rm -f "$WEF_FILE"
  echo "WordCalc removed."
else
  echo "WordCalc was not installed for this user."
fi

echo "Restart Word to finish."
read -n 1 -s -r -p "Press any key to close this window."
echo ""
