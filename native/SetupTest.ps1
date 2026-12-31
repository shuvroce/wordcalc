$ErrorActionPreference="Stop"
$build=Join-Path $PSScriptRoot '..\release\native-build'
$folder=Join-Path $env:LOCALAPPDATA 'WordCalcSetupTest'
$arp='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\WordCalcSetupTest'
$key='HKCU:\Software\WordCalcSetupTest'
function Test-RegistrationViews([bool]$installed) {
    $path='Software\Classes\CLSID\{75F18F45-B6DB-4D76-8281-78DB73D17CA8}'
    foreach ($view in 'Registry32','Registry64') {
        $root=[Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser',$view)
        try {
            $cls=$root.OpenSubKey($path)
            if ([bool]$cls -ne $installed) {throw "Unexpected registration in $view"}
            if ($installed) {
                $server=$cls.OpenSubKey('InprocServer32')
                if (([uri]$server.GetValue('CodeBase')).LocalPath -ne "$folder\WordCalc.dll") {throw "Incorrect DLL in $view"}
            }
        } finally {
            if ($server) { $server.Dispose() }
            if ($cls) { $cls.Dispose() }
            $root.Dispose()
        }
    }
}
Test-RegistrationViews $false
if ((Test-Path $folder) -or (Test-Path $arp) -or (Test-Path $key)) {throw 'Test location already in use'}
function Run-TestInstaller([string]$file) {
    $proc=Start-Process -FilePath $file -ArgumentList '/S' -WindowStyle Hidden -PassThru -Wait
    if ($proc.ExitCode) {throw "$file exited with $($proc.ExitCode)"}
}
$version=[Reflection.AssemblyName]::GetAssemblyName("$build\WordCalc.dll").Version.ToString(3)
$uninstaller=Join-Path $folder Uninstall.exe
$doc=Join-Path $folder untouched.txt
try {
    foreach ($pass in 'Install','Repair') {
        Run-TestInstaller "$build\SetupTest.exe"
        Test-RegistrationViews $true
        $entry=Get-ItemProperty $arp
        if ($entry.DisplayVersion -ne $version -or $entry.UninstallString -ne ('"'+$uninstaller+'"')) {throw 'Wrong app entry'}
        if ((Get-ItemProperty "$key\Word").LoadBehavior -ne 3) {throw 'Word registration missing'}
        if ((Get-FileHash "$folder\WordCalc.dll").Hash -ne (Get-FileHash "$build\WordCalc.dll").Hash) {throw 'Add-in mismatch'}
        if (Test-Path "$folder\TestShortcut.lnk") {throw 'Unexpected Start menu shortcut'}
        if ($entry.Publisher -cne 'Md. Akram Hossain') {throw 'Wrong publisher'}
        $signer=(Get-AuthenticodeSignature "$build\SetupTest.exe").SignerCertificate
        foreach ($binary in "$folder\WordCalc.exe","$folder\WordCalc.dll",$uninstaller,"$build\..\WordCalc-Setup-$version.exe") {
            if ($signer -and (Get-AuthenticodeSignature $binary).SignerCertificate.Thumbprint -ne $signer.Thumbprint) {
                throw "Unexpected or missing signature in $binary"
            }
            if ((Get-Item $binary).VersionInfo.CompanyName -cne $entry.Publisher) {throw "Wrong company in $binary"}
        }
        Write-Output "$pass passed"
        if ($pass -eq 'Install') {
            Set-Content "$folder\TestShortcut.lnk" 'Legacy shortcut'
            Set-Content $doc 'Keep'
            Remove-Item -LiteralPath "$folder\WordCalc.dll"
        }
    }
} finally {
    if (Test-Path $uninstaller) { Run-TestInstaller $uninstaller }
}
Test-RegistrationViews $false
if ((Test-Path $key) -or (Test-Path $arp) -or ((Get-Content $doc) -ne 'Keep')) {throw 'Uninstall check failed'}
Remove-Item -LiteralPath $doc
if (Get-ChildItem -Force $folder) {throw 'Uninstall left files'}
[System.IO.Directory]::Delete($folder)
Write-Output 'Uninstall and document preservation passed'
