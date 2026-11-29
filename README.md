# WordCalc

Inline variables and calculation fields for Microsoft Word.

Put a named value anywhere in a document, then put formulas anywhere else that
use it. Think of a bibliography manager, but for numbers: fields live where you
place them, and one **Recalculate** action updates them all.

- Word desktop for **Windows** and **macOS** (Microsoft 365 / Word 2021+)
- An Office.js task-pane add-in — no macros, no VBA, no backend
- Formulas are Excel-style and evaluated by a hand-written parser (no `eval`)
- Document data never leaves the document

## Install

Download the latest `WordCalc-<version>.zip` from the repository's **Releases**
page (or build it with `npm run package`), extract it somewhere permanent, then:

- **Windows:** run `install-windows.ps1` (right-click → *Run with PowerShell*).
- **macOS:** run `install-mac.command` (right-click → *Open* the first time).

Close Word completely, reopen it, and look for the **WordCalc** group on the
**Home** tab. No administrator rights are needed. The zip's `README.md` has the
full steps and troubleshooting.

## How it works

Two kinds of content control live in the document body:

| Field | Tag | Editable | Contents |
| --- | --- | --- | --- |
| Variable | `wc1:v:<name>` | yes | the value, as typed |
| Calculation | `wc1:c` | no | the computed, formatted result |

The formula, its optional name and its display format are stored in a document
setting (`wordcalc.v1`), keyed by the content control id. The formula is also
copied into the control's title as `=<formula>`, so a field that loses its
metadata can be recovered — that is what **Repair document** does.

Recalculation is one pass: scan the body, build a dependency graph, detect
cycles, evaluate, write back only the fields whose text changed.

## Repository layout

```
src/engine/        lexer, parser, evaluator, functions, formatting, graph — no Office.js
src/word/          content-control scanning, storage, recalculation, repair, events
src/taskpane/      React + Fluent UI v9 task pane
src/commands/      ribbon command entry point (one-shot recalculation)
installer/         files copied into the installable zip
scripts/           manifest generation, icons, packaging, dev sideloading
manifest.template.xml
app.config.json    GitHub owner/repo used for the Pages URL
```

## Development

```bash
npm install
npm test            # engine, word layer and pane tests, no Word needed
npm run build       # type-check, bundle, write manifest.xml
npm run dev         # dev server on https://localhost:3000 + manifest.dev.xml
npm run sideload    # register the dev manifest with Word (Windows/macOS)
```

`npm run dev` must run on a machine that has Word, because Word loads the add-in
from `https://localhost:3000`. On a headless or non-Word machine, build and
install the package on the target instead.

The dev server uses a locally trusted certificate from
`office-addin-dev-certs`; the first run installs it.

The pane can also be previewed in an ordinary browser without Word:

```
https://localhost:3000/taskpane.html?demo=1
```

`?demo=1` loads an in-memory sample document. Nothing is written to a real file.
On Linux the dev server falls back to HTTP, where the same URL works at
`http://localhost:3000/taskpane.html?demo=1`.

## Packaging

```bash
npm run package
```

Produces `release/WordCalc-<version>.zip` containing the production manifest,
install/uninstall scripts for both platforms, and a README.

## Deployment

`.github/workflows/deploy.yml` runs tests, builds the bundle, publishes `dist/`
to GitHub Pages, and uploads the installer zip as a build artifact.

In the repository settings, set **Pages → Build and deployment → Source** to
**GitHub Actions**. The manifest points at
`https://<owner>.github.io/<repo>/`; change `app.config.json` if the repository
moves.

## Formula language

Arithmetic `+ - * / ^`, postfix `%`, text join `&`, comparisons
`= <> < > <= >=`, parentheses, and:

```
SUM PRODUCT AVERAGE MIN MAX COUNT
ROUND ROUNDUP ROUNDDOWN INT MOD ABS SQRT POWER
IF AND OR NOT IFERROR
CONCAT LEFT RIGHT MID LEN UPPER LOWER TRIM TEXT
TODAY DATE YEAR MONTH DAY PI
```

Errors are Excel-style: `#NAME?`, `#VALUE!`, `#DIV/0!`, `#NUM!`, `#CYCLE!`,
`#ERROR!`.

## Limitations

- The add-in must be available to recalculate. Results are text, not live Word
  fields, so the last values survive but do not update on their own.
- Automatic updates need WordApi 1.5 content-control events. Older builds fall
  back to the Recalculate button.
- Headers, footers and text boxes are out of scope for v1.
- No table ranges or cell references yet (`SUM([Amount])`); named variables only.
- Word on the web is not supported.

## Roadmap

- v1.1: table columns and ranges, so invoices and budgets can sum a column
- Named calculation references in a picker inside the formula editor
- Optional live preview of all fields while typing
