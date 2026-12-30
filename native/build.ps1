$ErrorActionPreference="Stop"
$csc="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
New-Item -ItemType Directory -Force release\native-build | Out-Null
$options=@("/nologo","/codepage:65001","/nowarn:0649","/optimize+","/r:System.Numerics.dll","/r:System.Runtime.Serialization.dll","native\Engine.cs","native\Parser.cs","native\Catalog.cs","native\Evaluator.cs","native\NaturalMath.cs","native\Values.cs")
& $csc /out:release\native-build\Test.exe @options native\Test.cs native\FormulaTests.cs native\DocumentTests.cs
if ($LASTEXITCODE) {throw "Compile failed"}
& ./release\native-build\Test.exe
if ($LASTEXITCODE) {throw "Engine test failed"}

$word=(Get-ChildItem "$env:WINDIR\assembly\GAC_MSIL\Microsoft.Office.Interop.Word" -Recurse -Filter Microsoft.Office.Interop.Word.dll | Select-Object -First 1).FullName
$office=(Get-ChildItem "$env:WINDIR\assembly\GAC_MSIL\office" -Recurse -Filter Office.dll | Select-Object -First 1).FullName
$interop=@("/link:$env:WINDIR\assembly\GAC\Extensibility\7.0.3300.0__b03f5f7f11d50a3a\extensibility.dll","/link:$word","/link:$office")
& $csc /target:library /out:release\native-build\WordCalc.dll @interop @options native\Addin.cs native\DocumentShortcuts.cs native\DocumentData.cs native\Dialogs.cs native\ReferencePicker.cs native\SelectionSummary.cs native\Manager.cs native\Equation.cs
if ($LASTEXITCODE) {throw "Add-in compile failed"}

& $csc /nologo /codepage:65001 /target:exe /main:WordCalc.WordTest /out:release\native-build\WordTest.exe @interop /r:release\native-build\WordCalc.dll native\Setup.cs native\WordTest.cs
if ($LASTEXITCODE) {throw "Word test compile failed"}

$version=[Reflection.AssemblyName]::GetAssemblyName((Resolve-Path release\native-build\WordCalc.dll)).Version.ToString(3)
$build='release\native-build'
$compiler="$build\nsis\Bin\makensis.exe"
if (!(Test-Path -LiteralPath $compiler)) {
    $compiler=(Get-Command makensis.exe -ErrorAction Stop).Source
}
& $csc /nologo "/out:$build\Icon.exe" native\Icon.cs
if ($LASTEXITCODE) { throw "Icon compiler failed" }
& "$build\Icon.exe" "$build\WordCalc.ico" "$build\icon.png" "$build\wizard.bmp"
if ($LASTEXITCODE) { throw "Icon generation failed" }
foreach ($test in $false,$true) {
    $name=if ($test) { "WordCalcTest.exe" } else { "WordCalc.exe" }
    [string[]]$defines=if ($test) { @("/define:SETUP_TEST") } else { @() }
    & $csc /nologo /target:winexe /optimize+ "/win32icon:$build\WordCalc.ico" "/out:$build\$name" @defines native\Setup.cs
    if ($LASTEXITCODE) { throw "Launcher compile failed" }
    [string[]]$flags=if ($test) { @("/DSETUP_TEST") } else { @() }
    & $compiler /V2 "/DVERSION=$version" @flags native\Setup.nsi
    if ($LASTEXITCODE) { throw "Installer compile failed" }
}
$setup="release\WordCalc-Setup-$version.exe"
Compress-Archive -LiteralPath $setup,"native\README.md" -DestinationPath "release\WordCalc-Native-Windows.zip" -Force
Copy-Item "release\WordCalc-Native-Windows.zip" "release\WordCalc-Native-Windows-$version.zip" -Force
