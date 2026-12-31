# WordCalc 1.16 for Windows

Save your work, close Word and run **WordCalc-Setup-1.16.5.exe**. If you
downloaded the ZIP, extract it first. Setup installs for your Windows account
and updates earlier native versions in place.

Open Microsoft Word and look for **WordCalc** on the **Home** tab.
WordCalc loads inside Word and has no Start menu shortcut.
Open **Settings** on the ribbon to access the **License** and **About** tabs.

Select text, table cells or the entire document to see Average, Count and
Sum for numeric WordCalc fields in the free space on Word’s status bar.
Open **Settings** or right-click the statistics to change what appears.
Minimum, Maximum and Subtraction are also available. Subtraction uses the
first number minus the others in document order. **Ctrl+Shift+/** toggles
the display. Preferences are saved for your Windows account. If the bar is
hidden or crowded, some or all statistics may be hidden.

In a calculation, place the cursor in the formula or select a placeholder.
Click a field in Word to insert its name immediately. Ctrl+click appends
another name with a comma. Drag across fields to insert several names in
document order. For example, dragging across Length and Width with the
placeholder selected in `SUM(□)` produces `SUM(Length, Width)`. Scroll
with the mouse wheel or move the dialog to reveal more of the document.

In the document, press **Ctrl+/** for Variable or **Alt+/** for Calculation. For ribbon shortcuts,
press **Alt**, then **H** on English Word, then follow the letters shown.
WordCalc requests **WV** for Variable, **WC** for Calculation, **WM** for
Manage Fields, **WU** for Recalculate, **WH** for Highlight, **WF** for
Flatten, **WR** for Repair and **WS** for Settings. Word may adjust these for conflicts.

Run setup again to repair the installation. To remove it, close Word and
go to **Settings → Apps → Installed apps → WordCalc → Uninstall**. You can
also run **Uninstall.exe** in the installation folder. Your documents and
displayed results remain intact. Calculations stop updating after removal.

The COM add-in runs inside Word with native Windows dialogs. It uses the .NET
Framework 4.8 and evaluates formulas directly in C#. It requires no WebView, server,
certificate, Office.js, macros or network connection. Binaries are unsigned and Word and Windows policies still apply.
Tested on 64-bit Windows with desktop Word 16. Installation is per user under
`%LOCALAPPDATA%\WordCalcNative`.

Select a number or text before opening **Variable** or **Calculation** to
fill in Value or Formula. Edit it if needed. **Insert** replaces the selected
text with the field. **Cancel** leaves the selection unchanged.

## Try it

1. Place the cursor in a paragraph. Click **Variable**, name it Units and enter 7.
2. Move outside the field, type a space and click **Calculation**. Enter
   `Units*6`, name it Subtotal and choose two decimal places. Check the live
   result and insert it.
3. Insert a second calculation with `Subtotal*1.2`. It uses the underlying value.
4. Change 7 to 9 and leave the variable. The first result becomes 54.
   **Recalculate** works even with the manager closed.

## Formula editor

New results show up to two decimal places by default. Trailing fractional zeros
are hidden. Choose General for more precision. Formatting leaves the underlying value unchanged.

Use `EXP(x)` to calculate e raised to the power x.

Use `IFS(Units >= 10, 20, Units >= 5, 10, TRUE, 0)` to return the first matching
value. A final `TRUE` pair supplies a default. Without a match, IFS returns `#N/A`.

Type in **Formula** to update the visual preview. Click a term to select it in the
formula, then type a replacement or choose a variable or named result.
Select text before clicking a template to wrap the selection. Tab advances
to the next empty box. The templates include fractions, powers, roots,
absolute values, parentheses, sums, integrals and derivatives.

Type comparisons, `&`, `TRUE` and `FALSE` directly. The editor includes all 48 functions grouped by
category with signatures and descriptions. Change decimals, grouping,
percentage, prefix or suffix to preview the displayed result in **Result** above
the formula. Existing date formats are preserved when editing old calculations.

## Manage Fields

Open **Home → WordCalc → Manage Fields**. This window stays open while you
work in Word. The lists refresh automatically. Press Esc or use the window
close button to dismiss it.

- **Variables** lists each name, value and type. Double-click a value and
  press Enter to update it. **Edit** also lets you rename a variable and
  update its references.
- **Calculations** lists names, formulas, results and formats.
- **Problems** explains calculation errors, missing names and cycles.

Select a row and use **Edit**, **Go to** or **Delete**. Delete asks before
removing the field and its text.

## Home ribbon

- **Highlight** stays on or off for each document, including new fields. It applies turquoise marks on variables and Gray 25% marks on
  results. Applying highlights can replace existing highlighting.
- **Flatten** converts calculations to ordinary text and can include variables.
  Check the results and save a copy first.
- **Repair** restores tags, recovers formulas and removes stale metadata.
- **Recalculate** updates the document. Pasted copies of `Units` are named
  `2__Units`, `3__Units` and so on. Use those names directly in formulas,
  for example `2__Units * 6`. Leave either name blank to generate a unique name such as `v_a3f91b` or `c_7e2d40`. Older unnamed fields are available for direct selection immediately. Recalculate to save their names.
  Existing names such as `Units__2` remain valid.

Dialogs open centered the first time and remember their positions for your Windows account. Insert and Edit share a position for each field type.

Variable and calculation names ignore case. For example, `Units` and `units` refer to the same value.

## Existing documents

Select a field to see its name on the bounding box. Unnamed calculations have
no title. In older documents, click **Recalculate** once and save to update
the field titles. **Highlight** still toggles the text
highlighting. Use WordCalc 1.7 or later for formulas with number-prefixed names.

Save as .docx. Fields belong in the document body, including tables. Native
formulas, names and formats use Word document variables. Content control tags
carry variable names and complete calculations, including names and number
formats. Recalculate and save older documents before copying. Copy the whole
field, including its bounding box. Paste with formatting and recalculate in
the destination. Referenced variables must also exist in the destination.

For documents from the Office.js edition, work on a copy. WordCalc attempts
to recover the previous wordcalc.v1 settings if Word exposes them in the
document XML. Where only a title survives, verify long expressions and
restore any missing names or formats. The old add-in registration is separate.
