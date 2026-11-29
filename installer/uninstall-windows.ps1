#Requires -Version 5.1
<#
    Removes the WordCalc add-in registration for the current Windows user.
    Documents keep their content controls; only the add-in is unregistered.
#>

$ErrorActionPreference = "Stop"

$targetDirectory = Join-Path $env:LOCALAPPDATA "WordCalc"
$targetManifest = Join-Path $targetDirectory "manifest.xml"
$developerKey = "HKCU:\SOFTWARE\Microsoft\Office\16.0\Wef\Developer"

$addInId = $null
if (Test-Path -LiteralPath $targetManifest) {
    [xml]$document = Get-Content -LiteralPath $targetManifest -Raw
    $addInId = $document.OfficeApp.Id
}

if (-not $addInId) {
    $localManifest = Join-Path $PSScriptRoot "manifest.xml"
    if (Test-Path -LiteralPath $localManifest) {
        [xml]$document = Get-Content -LiteralPath $localManifest -Raw
        $addInId = $document.OfficeApp.Id
    }
}

if (-not $addInId) {
    # Last resort: the id shipped with version 1.0.0.
    $addInId = "3f1c8a4e-5b2d-4c9a-9e7f-2a6b1d0c8e45"
}

if (Test-Path -LiteralPath $developerKey) {
    Remove-ItemProperty -Path $developerKey -Name $addInId -ErrorAction SilentlyContinue
    New-ItemProperty -Path $developerKey -Name "RefreshAddins" -Value 1 -PropertyType DWord -Force | Out-Null
}

if (Test-Path -LiteralPath $targetDirectory) {
    Remove-Item -LiteralPath $targetDirectory -Recurse -Force
}

Write-Host ""
Write-Host "WordCalc removed." -ForegroundColor Green
Write-Host "Restart Word to finish."
