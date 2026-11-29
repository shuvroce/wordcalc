# WordCalc 1.0.0

Inline variables and calculation fields for Microsoft Word.

Insert a named variable anywhere in a document, then insert calculations that use it.
Results refresh from the **Recalculate** button, and automatically while the WordCalc
pane is open.

---

## Requirements

- Word desktop for **Windows** or **macOS**, Microsoft 365 (or Word 2021+).
- WordApi 1.4 or newer. Any current Microsoft 365 build qualifies.
- An internet connection the first time the pane opens (the add-in itself is
  downloaded from the web and then cached by Office).

Word on the web is not supported.

---

## Install on Windows

1. Extract the zip somewhere permanent.
2. Right-click `install-windows.ps1` → **Run with PowerShell**.
   If Windows blocks the script, open PowerShell in the folder and run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-windows.ps1
   ```
3. Close Word completely, then reopen it.
4. Look for the **WordCalc** group on the **Home** tab.

No administrator rights are needed. The installer copies the manifest to
`%LOCALAPPDATA%\WordCalc\` and registers it for the current user only.

## Install on macOS

1. Extract the zip somewhere permanent.
2. Double-click `install-mac.command`.
   If macOS refuses to open it, right-click → **Open**, or run:
   ```bash
   chmod +x install-mac.command && ./install-mac.command
   ```
3. Quit Word completely (Command-Q), then reopen it.
4. Look for the **WordCalc** group on the **Home** tab.

---

## Using it

1. Click **WordCalc** on the Home tab to open the pane.
2. Put the cursor where a value belongs, then click **New** under Variables.
   Give it a name (`subtotal`) and a value.
3. Put the cursor where the result belongs, then click **New** under Calculations.
   Write a formula such as `subtotal * 1.2` and press Insert.
4. Edit the variable's value in the document or in the pane. Press **Recalculate**
   (or wait a moment) to refresh the results.

The **Recalculate** ribbon button works even when the pane is closed.

### Formulas

Standard arithmetic (`+ - * / ^ %`), comparisons (`= <> < > <= >=`), text join (`&`),
parentheses, and these functions:

```
SUM PRODUCT AVERAGE MIN MAX COUNT
ROUND ROUNDUP ROUNDDOWN INT MOD ABS SQRT POWER
IF AND OR NOT IFERROR
CONCAT LEFT RIGHT MID LEN UPPER LOWER TRIM TEXT
TODAY DATE YEAR MONTH DAY PI
```

Names are case-insensitive. Errors appear in the document as `#NAME?`, `#VALUE!`,
`#DIV/0!`, `#NUM!`, `#CYCLE!` or `#ERROR!`, and the **Problems** tab explains each one.

### Formatting

A calculation can show decimals, thousands separators, a prefix or suffix, a
percentage, or a date. Formatting affects only what is displayed — chained
calculations always use the underlying number.

---

## Good to know

- **The add-in has to be available to recalculate.** Results are ordinary text
  written into content controls, not live Word fields. If the add-in is removed,
  the last values remain in the document.
- **Formulas live in the document.** They are stored in a document setting, with
  the formula copied into the field's title as a fallback. Copying a field between
  documents keeps the formula; copying only the text does not.
- **Headers and footers are out of scope** in this version. Variables and
  calculations live in the document body, including tables.
- **Duplicate names** are reported rather than silently merged.
- Run **Repair document** from the pane menu if fields lose their formulas after
  copying, and **Flatten to plain text** before sending a document to someone who
  does not have the add-in.

---

## Update

Run the new installer over the old one and restart Word. Documents are unaffected.

## Uninstall

- **Windows:** run `uninstall-windows.ps1`.
- **macOS:** run `uninstall-mac.command`.

Existing fields stay in documents as plain text content controls.

---

## Troubleshooting

**The WordCalc group does not appear.**
Close every Word window (check Task Manager / Activity Monitor for a lingering
process), reopen Word, and look again. On Windows, verify the value exists under
`HKCU\SOFTWARE\Microsoft\Office\16.0\Wef\Developer`.

**The pane is blank or shows an error.**
Check the internet connection, then close and reopen the pane. Corporate proxies
that block `github.io` will prevent the add-in from loading.

**Values do not update as I type.**
Older Word builds do not raise content-control events; press **Recalculate** instead.
The footer of the pane says whether automatic updates are available.

**The pane says a field is missing.**
The content control was deleted from the document. Run **Repair document** to clear
the leftover formula data.
