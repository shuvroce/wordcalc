# WordCalc Native

WordCalc is a Windows COM add-in for desktop Microsoft Word. It inserts named
variables and calculated results into documents. The Windows dialogs and
C# formula engine work offline.

For installation, editing, formatting, and compatibility with existing documents,
see the [user guide](native/README.md).

## Build

Use Windows with desktop Word, the Office interop assemblies, .NET Framework
4.8, PowerShell 7 and NSIS 3. Put makensis.exe on PATH
or unpack the [portable NSIS compiler](https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z)
under `release/native-build/nsis` with `Bin/makensis.exe` inside it.
Run the build from the project root.

```powershell
pwsh -NoProfile -File .\native\build.ps1
```

The build compiles the C# formula engine into WordCalc.dll, runs the engine tests,
and generates the multi-size icon, wizard artwork and offline installer
`release/WordCalc-Setup-1.16.5.exe`. A copy with the guide is packaged in
`release/WordCalc-Native-Windows.zip`.

## Test setup

Run `.\native\SetupTest.ps1` after building. It exercises silent installation,
repair and removal using a separate test executable, temporary registration
and folder under WordCalcSetupTest. It leaves the real installation alone.
Only distribute the versioned setup EXE or ZIP from the release folder.

## Optional local signing

Run `pwsh -NoProfile -File .\native\build.ps1 -SelfSign` on the signing PC.
This uses the current user's non-exportable code-signing certificate named
`WordCalc local signing` with subject `CN=Md. Akram Hossain`. It signs the
add-in, launcher, uninstaller and setup EXE with SHA-256. The default build
is unsigned and overwrites the same output files.

Only the public certificate is exported to `release/WordCalc-Publisher.cer`.
Verify its SHA-256 fingerprint independently before relying on it. Setup
does not change certificate trust. These offline signatures have no trusted
timestamp and do not establish public publisher identity or SmartScreen
reputation. Re-sign current builds before the certificate expires.

## Test in Word

Run `.\release\native-build\WordTest.exe` after building. The integration test
uses the built DLL and a disposable document in a separate Word instance.
It temporarily registers the add-in if no native registration exists. The
test also connects the current build to Word events in that instance so it can
check automatic updates when an older version is installed.

## Source layout

- `native/` contains the COM add-in, Windows dialogs, document integration,
  installer, build scripts and tests.
- The C# engine uses Parser.cs and NaturalMath.cs for input, Evaluator.cs and
  Catalog.cs for calculations, Values.cs for formatting, and Engine.cs for
  document dependencies, names and diagnostics.
- Test.cs, FormulaTests.cs and DocumentTests.cs run during every build.
