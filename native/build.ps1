param([switch]$SelfSign)
$ErrorActionPreference="Stop"
$csc="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
New-Item -ItemType Directory -Force release\native-build | Out-Null
if ($SelfSign) {
    $certs=@(Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Where-Object {
        $_.FriendlyName -eq 'WordCalc local signing' -and $_.Subject -eq 'CN=Md. Akram Hossain' -and
        $_.HasPrivateKey -and $_.NotBefore -le (Get-Date) -and $_.NotAfter -gt (Get-Date)
    })
    if ($certs.Count -ne 1) {throw 'Expected one valid WordCalc local signing certificate in CurrentUser\My.'}
    $signer=$certs[0]
    [IO.File]::WriteAllBytes((Join-Path $PWD 'release\WordCalc-Publisher.cer'),$signer.RawData)
}
function Set-WordCalcSignature([string]$Path) {
    $signature=Set-AuthenticodeSignature -LiteralPath $Path -Certificate $signer -HashAlgorithm SHA256 -IncludeChain Signer
    $check=Get-AuthenticodeSignature -LiteralPath $Path
    # Windows reports CERT_E_UNTRUSTEDROOT as UnknownError for a private signer.
    $untrustedRoot=[ComponentModel.Win32Exception]::new([int]0x800B0109).Message
    if ($check.SignerCertificate.Thumbprint -ne $signer.Thumbprint -or $check.SignatureType -ne 'Authenticode' -or
        ($check.Status -ne 'Valid' -and $check.StatusMessage -ne $untrustedRoot)) {
        throw "Signing failed for $Path. $($signature.StatusMessage)"
    }
    Write-Host "$Path signed by $($check.SignerCertificate.Subject) ($($check.Status))"
}
$options=@("/nologo","/codepage:65001","/nowarn:0649","/optimize+","/r:System.Numerics.dll","/r:System.Runtime.Serialization.dll","native\Engine.cs","native\Parser.cs","native\Catalog.cs","native\Evaluator.cs","native\NaturalMath.cs","native\Values.cs")
& $csc /out:release\native-build\Test.exe @options native\Test.cs native\FormulaTests.cs native\DocumentTests.cs
if ($LASTEXITCODE) {throw "Compile failed"}
& ./release\native-build\Test.exe
if ($LASTEXITCODE) {throw "Engine test failed"}

$word=(Get-ChildItem "$env:WINDIR\assembly\GAC_MSIL\Microsoft.Office.Interop.Word" -Recurse -Filter Microsoft.Office.Interop.Word.dll | Select-Object -First 1).FullName
$office=(Get-ChildItem "$env:WINDIR\assembly\GAC_MSIL\office" -Recurse -Filter Office.dll | Select-Object -First 1).FullName
$wpf=Join-Path (Split-Path $csc) WPF
$interop=@("/r:$wpf\UIAutomationClient.dll","/r:$wpf\UIAutomationTypes.dll","/r:$wpf\WindowsBase.dll","/link:$env:WINDIR\assembly\GAC\Extensibility\7.0.3300.0__b03f5f7f11d50a3a\extensibility.dll","/link:$word","/link:$office")
$build='release\native-build'
& $csc /nologo "/out:$build\Icon.exe" native\Icon.cs
if ($LASTEXITCODE) { throw "Icon compiler failed" }
& "$build\Icon.exe" "$build\WordCalc.ico" "$build\icon.png" "$build\wizard.bmp" "$build\ribbon.png"
if ($LASTEXITCODE) { throw "Icon generation failed" }
& $csc /target:library "/resource:$build\ribbon.png,WordCalc.Ribbon.png" /out:release\native-build\WordCalc.dll @interop @options native\Addin.cs native\DocumentShortcuts.cs native\DocumentData.cs native\Dialogs.cs native\ReferencePicker.cs native\SelectionSummary.cs native\StatusInfo.cs native\Manager.cs native\Equation.cs
if ($LASTEXITCODE) {throw "Add-in compile failed"}

& $csc /nologo /codepage:65001 /target:exe /main:WordCalc.WordTest /out:release\native-build\WordTest.exe @interop /r:release\native-build\WordCalc.dll native\Setup.cs native\WordTest.cs
if ($LASTEXITCODE) {throw "Word test compile failed"}

$version=[Reflection.AssemblyName]::GetAssemblyName((Resolve-Path release\native-build\WordCalc.dll)).Version.ToString(3)

$compiler="$build\nsis\Bin\makensis.exe"
if (!(Test-Path -LiteralPath $compiler)) {
    $compiler=(Get-Command makensis.exe -ErrorAction Stop).Source
}
if ($SelfSign) { Set-WordCalcSignature "$build\WordCalc.dll" }
foreach ($test in $false,$true) {
    $name=if ($test) { "WordCalcTest.exe" } else { "WordCalc.exe" }
    [string[]]$defines=if ($test) { @("/define:SETUP_TEST") } else { @() }
    & $csc /nologo /target:winexe /optimize+ "/win32icon:$build\WordCalc.ico" "/out:$build\$name" @defines native\Setup.cs
    if ($LASTEXITCODE) { throw "Launcher compile failed" }
    [string[]]$flags=if ($test) { @("/DSETUP_TEST") } else { @() }
    if ($SelfSign) {
        Set-WordCalcSignature "$build\$name"
        $id=if ($test) { 'WordCalcSetupTest' } else { 'WordCalcNative' }
        & $compiler /V2 "/DVERSION=$version" @flags /DMAKE_UNINSTALLER native\Setup.nsi
        if ($LASTEXITCODE) { throw 'Uninstaller compile failed' }
        $process=Start-Process -FilePath "$build\MakeUninstaller.exe" -WindowStyle Hidden -Wait -PassThru
        if ($process.ExitCode) { throw 'Uninstaller generation failed' }
        Set-WordCalcSignature "$build\$id-Uninstall.exe"
        $flags+='/DSIGNED_UNINSTALLER'
    }
    & $compiler /V2 "/DVERSION=$version" @flags native\Setup.nsi
    if ($LASTEXITCODE) { throw "Installer compile failed" }
    if ($SelfSign) {
        $output=if ($test) { "$build\SetupTest.exe" } else { "release\WordCalc-Setup-$version.exe" }
        Set-WordCalcSignature $output
    }
}
$setup="release\WordCalc-Setup-$version.exe"
Compress-Archive -LiteralPath $setup,"native\README.md" -DestinationPath "release\WordCalc-Native-Windows.zip" -Force
Copy-Item "release\WordCalc-Native-Windows.zip" "release\WordCalc-Native-Windows-$version.zip" -Force
