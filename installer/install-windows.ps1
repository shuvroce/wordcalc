#Requires -Version 5.1
<#
    Installs the WordCalc add-in for the current Windows user.

    No administrator rights are needed: the manifest is copied into the user's
    local application data and registered under HKCU, which is the same place
    Office's own developer tools use.
#>

$ErrorActionPreference = "Stop"

$manifest = Join-Path $PSScriptRoot "manifest.xml"
if (-not (Test-Path -LiteralPath $manifest)) {
    Write-Error "manifest.xml was not found next to this script. Extract the whole zip first."
    exit 1
}

[xml]$document = Get-Content -LiteralPath $manifest -Raw
$addInId = $document.OfficeApp.Id
if ([string]::IsNullOrWhiteSpace($addInId)) {
    Write-Error "The manifest has no add-in Id."
    exit 1
}

$targetDirectory = Join-Path $env:LOCALAPPDATA "WordCalc"
New-Item -ItemType Directory -Force -Path $targetDirectory | Out-Null
$targetManifest = Join-Path $targetDirectory "manifest.xml"
Copy-Item -LiteralPath $manifest -Destination $targetManifest -Force

$developerKey = "HKCU:\SOFTWARE\Microsoft\Office\16.0\Wef\Developer"
if (-not (Test-Path -LiteralPath $developerKey)) {
    New-Item -Path $developerKey -Force | Out-Null
}

# One string value per add-in: the name is the manifest id, the data is the path.
New-ItemProperty -Path $developerKey -Name $addInId -Value $targetManifest -PropertyType String -Force | Out-Null
# Tells Office to rebuild its add-in cache on the next launch.
New-ItemProperty -Path $developerKey -Name "RefreshAddins" -Value 1 -PropertyType DWord -Force | Out-Null

Write-Host ""
Write-Host "WordCalc installed." -ForegroundColor Green
Write-Host "  Manifest: $targetManifest"
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Close Word completely (all windows)."
Write-Host "  2. Open Word and look for the 'WordCalc' group on the Home tab."
Write-Host "  3. Click WordCalc to open the pane."
Write-Host ""
Write-Host "To remove it later, run uninstall-windows.ps1."
